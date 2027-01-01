// GÉNÉRÉ par traduction/traduire.cjs à partir de rythme/js/rt-xml.js : ne pas modifier à la main.
/* ==========================================================================
   Rhythm Trainer — rt-xml.js  (1/8 : lecture des fichiers)
   Lit un fichier MusicXML (.musicxml, .xml) ou MusicXML compressé (.mxl) et
   rend un « modèle brut » fidèle au fichier : parties → mesures → éléments.
   Aucun calcul de temps ici (voir rt-modele.js).
   Pas de DOMParser, pas de dépendance : le même code tourne dans la page
   (ouverte en file://) et dans node (tests).
   ========================================================================== */
(function (root) {
  "use strict";
  var RT = root.RT = root.RT || {};

  // ------------------------------------------------------------------
  // 1. Petit analyseur XML  →  nœud = { n: nom, a: attributs|null, e: [enfants], t: texte }
  // ------------------------------------------------------------------
  var ENTITES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

  function decode(s) {
    if (s.indexOf("&") < 0) return s;
    return s.replace(/&(#[xX][0-9a-fA-F]+|#[0-9]+|[a-zA-Z]+);/g, function (m, c) {
      if (c.charAt(0) === "#") {
        var hex = c.charAt(1) === "x" || c.charAt(1) === "X";
        var code = hex ? parseInt(c.slice(2), 16) : parseInt(c.slice(1), 10);
        try { return String.fromCodePoint(code); } catch (e) { return m; }
      }
      return Object.prototype.hasOwnProperty.call(ENTITES, c) ? ENTITES[c] : m;
    });
  }

  var RE_ATTR = /([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  var RE_NONBLANC = /\S/;

  function analyse(texte) {
    var i = 0, n = texte.length, racine = null, pile = [], cour = null;
    if (texte.charCodeAt(0) === 0xFEFF) i = 1;
    while (i < n) {
      var lt = texte.indexOf("<", i);
      if (lt < 0) break;
      if (cour && lt > i) {
        var brut = texte.slice(i, lt);
        if (RE_NONBLANC.test(brut)) cour.t += decode(brut);
      }
      var c1 = texte.charCodeAt(lt + 1), f;
      if (c1 === 63) {                                   // <? … ?>
        f = texte.indexOf("?>", lt + 2); i = f < 0 ? n : f + 2; continue;
      }
      if (c1 === 33) {                                   // <! …
        if (texte.startsWith("<!--", lt)) { f = texte.indexOf("-->", lt + 4); i = f < 0 ? n : f + 3; continue; }
        if (texte.startsWith("<![CDATA[", lt)) {
          f = texte.indexOf("]]>", lt + 9); if (f < 0) f = n;
          if (cour) cour.t += texte.slice(lt + 9, f);
          i = f + 3; continue;
        }
        // <!DOCTYPE …> avec, parfois, un sous-ensemble interne entre crochets
        f = texte.indexOf(">", lt + 2);
        var croch = texte.indexOf("[", lt + 2);
        if (croch >= 0 && f >= 0 && croch < f) { var fc = texte.indexOf("]", croch); f = texte.indexOf(">", fc < 0 ? croch : fc); }
        i = f < 0 ? n : f + 1; continue;
      }
      if (c1 === 47) {                                   // </nom>
        f = texte.indexOf(">", lt + 2); if (f < 0) f = n;
        var nomF = texte.slice(lt + 2, f).trim();
        if (cour) {
          if (cour.n === nomF) cour = pile.pop() || null;
          else {                                         // balise mal fermée : on remonte jusqu'à la bonne, si elle existe
            var k = pile.length - 1;
            while (k >= 0 && pile[k].n !== nomF) k--;
            if (k >= 0) { pile.length = k + 1; cour = pile.pop(); cour = pile.pop() || null; }
          }
        }
        i = f + 1; continue;
      }
      // balise ouvrante : on cherche le « > » qui n'est pas dans une valeur entre guillemets
      var j = lt + 1, q = 0, c;
      for (; j < n; j++) {
        c = texte.charCodeAt(j);
        if (q) { if (c === q) q = 0; }
        else if (c === 34 || c === 39) q = c;
        else if (c === 62) break;
      }
      var auto = texte.charCodeAt(j - 1) === 47;
      var corps = texte.slice(lt + 1, auto ? j - 1 : j);
      var esp = corps.search(/\s/);
      var noeud = { n: esp < 0 ? corps : corps.slice(0, esp), a: null, e: [], t: "" };
      if (esp >= 0) {
        var m, reste = corps.slice(esp);
        RE_ATTR.lastIndex = 0;
        while ((m = RE_ATTR.exec(reste))) { (noeud.a || (noeud.a = {}))[m[1]] = decode(m[2] !== undefined ? m[2] : m[3]); }
      }
      if (cour) cour.e.push(noeud); else if (!racine) racine = noeud;
      if (!auto) { if (cour) pile.push(cour); cour = noeud; }
      i = j + 1;
    }
    if (!racine) throw new Error("File illeggibile: non è XML.");
    return racine;
  }

  // accès rapides
  function enf(x, nom) { if (!x) return null; for (var i = 0; i < x.e.length; i++) if (x.e[i].n === nom) return x.e[i]; return null; }
  function enfs(x, nom) { var r = []; if (!x) return r; for (var i = 0; i < x.e.length; i++) if (x.e[i].n === nom) r.push(x.e[i]); return r; }
  function txt(x, nom) { var c = nom ? enf(x, nom) : x; return c ? c.t.trim() : ""; }
  function nb(x, nom) {
    var s = txt(x, nom); if (s === "") return null;
    var v = parseFloat(s.replace(",", ".")); return isFinite(v) ? v : null;
  }
  function attr(x, nom) { return x && x.a && x.a[nom] != null ? x.a[nom] : null; }

  function echappe(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
  /** réécrit un nœud en XML (sert à recopier un bout de notation dans la vue « rythme seul ») */
  function ecrit(x) {
    var s = "<" + x.n, k;
    if (x.a) for (k in x.a) if (Object.prototype.hasOwnProperty.call(x.a, k)) s += " " + k + '="' + echappe(x.a[k]) + '"';
    var t = x.t.trim();
    if (!x.e.length && !t) return s + "/>";
    s += ">" + echappe(t);
    for (var i = 0; i < x.e.length; i++) s += ecrit(x.e[i]);
    return s + "</" + x.n + ">";
  }

  // ------------------------------------------------------------------
  // 2. MusicXML  →  modèle brut
  // ------------------------------------------------------------------
  /** valeur d'une figure en noires */
  var UNITES = { maxima: 32, "long": 16, breve: 8, whole: 4, half: 2, quarter: 1, eighth: 0.5, "16th": 0.25, "32nd": 0.125,
                 "64th": 0.0625, "128th": 0.03125, "256th": 0.015625, "512th": 0.0078125, "1024th": 0.00390625 };

  function litNote(c) {
    var o = { t: "note", duree: nb(c, "duration"), accord: !!enf(c, "chord"), grace: !!enf(c, "grace"), cue: !!enf(c, "cue"),
              silence: false, silenceMesure: false, voix: txt(c, "voice") || null, portee: nb(c, "staff") || null,
              type: txt(c, "type") || null, points: enfs(c, "dot").length, hauteur: null, sansHauteur: null,
              lieDebut: false, lieFin: false, tm: null, invisible: attr(c, "print-object") === "no", src: c };
    var r = enf(c, "rest");
    if (r) { o.silence = true; o.silenceMesure = attr(r, "measure") === "yes"; }
    var p = enf(c, "pitch");
    if (p) o.hauteur = { step: txt(p, "step").toUpperCase(), alter: nb(p, "alter") || 0, octave: nb(p, "octave") };
    var u = enf(c, "unpitched");
    if (u) o.sansHauteur = { step: (txt(u, "display-step") || "").toUpperCase() || null, octave: nb(u, "display-octave") };
    if (!r && !p && !u) o.silence = !!enf(c, "rest");
    var liens = enfs(c, "tie"), not = enf(c, "notations"), i, ty;
    if (not) liens = liens.concat(enfs(not, "tied"));
    for (i = 0; i < liens.length; i++) {
      ty = attr(liens[i], "type");
      if (ty === "start" || ty === "continue") o.lieDebut = true;
      if (ty === "stop" || ty === "continue") o.lieFin = true;
    }
    var tm = enf(c, "time-modification");
    if (tm) { var ac = nb(tm, "actual-notes"), no = nb(tm, "normal-notes"); if (ac > 0 && no > 0) o.tm = { reel: ac, normal: no }; }
    return o;
  }

  function litChiffrage(tm) {
    if (enf(tm, "senza-misura")) return { senza: true, paires: [], symbole: null };
    var b = enfs(tm, "beats").map(function (x) { return x.t.trim(); }), d = enfs(tm, "beat-type").map(function (x) { return x.t.trim(); });
    var paires = [];
    for (var i = 0; i < Math.min(b.length, d.length); i++) {
      var den = parseInt(d[i], 10), termes = b[i].split("+").map(function (s) { return parseInt(s, 10); });
      if (!(den > 0) || termes.some(function (v) { return !(v > 0); })) continue;
      paires.push({ termes: termes, den: den });
    }
    if (!paires.length) return null;
    return { senza: false, paires: paires, symbole: attr(tm, "symbol") };
  }

  function litAttributs(c) {
    var o = { t: "attr" }, v;
    v = nb(c, "divisions"); if (v > 0) o.divisions = v;
    var tm = enf(c, "time"); if (tm) { v = litChiffrage(tm); if (v) o.chiffrage = v; }
    var k = enf(c, "key"); if (k) o.armure = { quintes: nb(k, "fifths") || 0, mode: txt(k, "mode") || null };
    v = nb(c, "staves"); if (v > 0) o.portees = v;
    var cl = enfs(c, "clef");
    if (cl.length) o.clefs = cl.map(function (x) { return { numero: parseInt(attr(x, "number") || "1", 10), signe: txt(x, "sign"), ligne: nb(x, "line"), octave: nb(x, "clef-octave-change") || 0 }; });
    var tr = enf(c, "transpose");
    if (tr) o.transpose = { chromatique: nb(tr, "chromatic") || 0, diatonique: nb(tr, "diatonic") || 0, octave: nb(tr, "octave-change") || 0 };
    var sd = enf(c, "staff-details"); if (sd && nb(sd, "staff-lines") != null) o.lignes = nb(sd, "staff-lines");
    return o;
  }

  /** tempo d'une <direction> ou d'un <sound> : toujours ramené en noires par minute */
  function litTempo(c, brut) {
    var snd = c.n === "sound" ? c : enf(c, "sound"), bpm = snd ? parseFloat(attr(snd, "tempo")) : NaN, o = null;
    if (snd && brut) {
      ["dacapo", "segno", "dalsegno", "coda", "tocoda", "fine"].forEach(function (k) { if (attr(snd, k) != null) brut.renvois = true; });
    }
    var mots = [], unite = null, pointe = 0, parMin = null;
    if (c.n === "direction") {
      enfs(c, "direction-type").forEach(function (dt) {
        enfs(dt, "words").forEach(function (w) { if (w.t.trim()) mots.push(w.t.trim()); });
        var met = enf(dt, "metronome");
        if (met && unite === null) {
          var u = txt(met, "beat-unit"), pm = (txt(met, "per-minute").replace(",", ".").match(/\d+(?:\.\d+)?/) || [])[0];
          if (UNITES[u] && pm) {
            unite = u; parMin = parseFloat(pm); pointe = 0;
            for (var i = 0; i < met.e.length; i++) { if (met.e[i].n === "beat-unit-dot") pointe++; if (met.e[i].n === "per-minute") break; }
          }
        }
      });
    }
    if (!(bpm > 0) && unite) bpm = parMin * UNITES[unite] * (2 - Math.pow(0.5, pointe));
    // <offset> ne déplace que le DESSIN du signe, sauf s'il porte sound="yes" (règle de MusicXML)
    var off = c.n === "direction" ? enf(c, "offset") : null, dec = off && attr(off, "sound") === "yes" ? (nb(c, "offset") || 0) : 0;
    if (bpm > 0) o = { t: "tempo", bpm: bpm, decalage: dec, unite: unite, pointe: pointe, parMinute: parMin, mots: mots.join(" ") };
    else if (mots.length) o = { t: "mots", mots: mots.join(" ") };
    return o;
  }

  function litMesure(m, brut) {
    var mes = { numero: attr(m, "number") || "", implicite: attr(m, "implicit") === "yes", items: [] }, c, o;
    for (var i = 0; i < m.e.length; i++) {
      c = m.e[i];
      switch (c.n) {
        case "note": mes.items.push(litNote(c)); break;
        case "attributes": mes.items.push(litAttributs(c)); break;
        case "backup": mes.items.push({ t: "backup", duree: nb(c, "duration") || 0 }); break;
        case "forward": mes.items.push({ t: "forward", duree: nb(c, "duration") || 0, voix: txt(c, "voice") || null, portee: nb(c, "staff") }); break;
        case "direction": case "sound": o = litTempo(c, brut); if (o) mes.items.push(o); break;
        case "barline":
          o = { t: "barre", lieu: attr(c, "location") || "right", style: txt(c, "bar-style") || null, reprise: attr(enf(c, "repeat"), "direction"), volte: null };
          var en = enf(c, "ending"); if (en) o.volte = { numero: attr(en, "number"), type: attr(en, "type") };
          if (o.reprise || o.volte) brut.reprises = true;
          mes.items.push(o); break;
        default: break;                                  // harmony, print, figured-bass… : sans effet sur le rythme
      }
    }
    return mes;
  }

  /** score-timewise (rare) → même structure que score-partwise */
  function versPartwise(doc) {
    var parts = {}, ordre = [], autres = [];
    doc.e.forEach(function (c) {
      if (c.n !== "measure") { autres.push(c); return; }
      c.e.forEach(function (p) {
        if (p.n !== "part") return;
        var id = attr(p, "id") || "";
        if (!parts[id]) { parts[id] = { n: "part", a: { id: id }, e: [], t: "" }; ordre.push(id); }
        parts[id].e.push({ n: "measure", a: c.a, e: p.e, t: "" });
      });
    });
    return { n: "score-partwise", a: doc.a, e: autres.concat(ordre.map(function (id) { return parts[id]; })), t: "" };
  }

  /**
   * Texte MusicXML → modèle brut :
   * { titre, compositeur, divers:{…}, reprises, renvois,
   *   parties:[{ id, nom, percussion, mesures:[{ numero, implicite, items:[…] }] }] }
   * items : {t:'note',…} {t:'attr',…} {t:'backup'|'forward', duree} {t:'tempo', bpm,…} {t:'barre',…}
   * (voix et portee d'une note valent null quand le fichier ne les écrit pas : rt-modele.js choisit alors)
   */
  function litPartition(texte) {
    var doc = analyse(texte);
    if (doc.n === "score-timewise") doc = versPartwise(doc);
    if (doc.n !== "score-partwise") throw new Error("Questo file non è uno spartito MusicXML (elemento principale: <" + doc.n + ">).");
    var brut = { titre: "", compositeur: "", divers: {}, reprises: false, renvois: false, parties: [] };
    var work = enf(doc, "work");
    brut.titre = (work && txt(work, "work-title")) || txt(doc, "movement-title") || "";
    var ident = enf(doc, "identification");
    if (ident) {
      enfs(ident, "creator").forEach(function (cr) { if (!brut.compositeur && (attr(cr, "type") === "composer" || !attr(cr, "type"))) brut.compositeur = cr.t.trim(); });
      var misc = enf(ident, "miscellaneous");
      enfs(misc, "miscellaneous-field").forEach(function (f) { var k = attr(f, "name"); if (k) brut.divers[k] = f.t.trim(); });
    }
    if (!brut.titre) {
      var credits = enfs(doc, "credit");
      for (var i = 0; i < credits.length && !brut.titre; i++) {
        if (txt(credits[i], "credit-type") === "title" || i === 0) brut.titre = txt(credits[i], "credit-words");
      }
    }
    var noms = {}, pl = enf(doc, "part-list");
    enfs(pl, "score-part").forEach(function (sp) {
      var percu = false;
      enfs(sp, "midi-instrument").forEach(function (mi) { if (nb(mi, "midi-channel") === 10 || enf(mi, "midi-unpitched")) percu = true; });
      noms[attr(sp, "id") || ""] = { nom: txt(sp, "part-name"), instrument: txt(enf(sp, "score-instrument"), "instrument-name"), percussion: percu };
    });
    enfs(doc, "part").forEach(function (p, k) {
      var id = attr(p, "id") || "", inf = noms[id] || {};
      var nom = inf.nom && inf.nom !== "MusicXML Part" ? inf.nom : (inf.instrument || "");
      brut.parties.push({ id: id, nom: nom || ("Parte " + (k + 1)), percussion: !!inf.percussion,
                          mesures: enfs(p, "measure").map(function (m) { return litMesure(m, brut); }) });
    });
    if (!brut.parties.length) throw new Error("Questo spartito non contiene nessuna parte.");
    return brut;
  }

  /**
   * Texte MusicXML → MusicXML ne contenant QUE la partie n° ip (0 = la première), au format « partwise ».
   * Sert à l'affichage : on ne dessine que l'instrument travaillé (plus lisible, et bien plus rapide sur une
   * grande partition). Le texte rendu commence toujours par la déclaration <?xml … ?>.
   */
  /** valeurs de note qui peuvent porter une ligature (croche et plus court) */
  var LIGATURABLES = { eighth: 1, "16th": 1, "32nd": 1, "64th": 1, "128th": 1, "256th": 1, "512th": 1, "1024th": 1 };
  function partieSeule(texte, ip) {
    var doc = analyse(texte);
    if (doc.n === "score-timewise") doc = versPartwise(doc);
    if (doc.n !== "score-partwise") throw new Error("Questo file non è uno spartito MusicXML (elemento principale: <" + doc.n + ">).");
    var parts = enfs(doc, "part");
    if (!parts.length) throw new Error("Questo spartito non contiene nessuna parte.");
    var garde = parts[Math.min(Math.max(0, ip | 0), parts.length - 1)], idLu = attr(garde, "id") || "", id = idLu || "P1";
    // Deux écritures que l'outil de dessin refuse, corrigées ici sans toucher au rythme :
    //  - ligatures posées sur des noires ou des valeurs plus longues (trémolos entre deux notes) : retirées ;
    //  - petites notes d'ornement sans valeur écrite : dessinées comme des croches.
    garde.e.forEach(function (mes) {
      if (mes.n !== "measure") return;
      mes.e.forEach(function (nt) {
        if (nt.n !== "note") return;
        if (enf(nt, "beam") && !LIGATURABLES[txt(enf(nt, "type"))]) nt.e = nt.e.filter(function (c) { return c.n !== "beam"; });
        if (enf(nt, "grace") && !enf(nt, "type")) {
          var apres = -1;
          nt.e.forEach(function (c, i) { if (c.n === "voice" || c.n === "pitch" || c.n === "unpitched" || c.n === "rest" || c.n === "tie" || c.n === "instrument") apres = i; });
          nt.e = nt.e.slice(0, apres + 1).concat([{ n: "type", a: null, e: [], t: "eighth" }], nt.e.slice(apres + 1));
        }
      });
    });
    var partie = { n: "part", a: { id: id }, e: garde.e, t: "" }, sp = null;
    enfs(enf(doc, "part-list"), "score-part").forEach(function (x) { if (!sp && (attr(x, "id") || "") === idLu) sp = x; });
    sp = sp ? { n: "score-part", a: { id: id }, e: sp.e, t: "" }
            : { n: "score-part", a: { id: id }, e: [{ n: "part-name", a: null, e: [], t: "" }], t: "" };
    var liste = { n: "part-list", a: null, e: [sp], t: "" }, e = [], pose = false;
    doc.e.forEach(function (c) {
      if (c.n === "part-list") { if (!pose) { e.push(liste); pose = true; } }
      else if (c.n === "part") { if (c === garde) { if (!pose) { e.push(liste); pose = true; } e.push(partie); } }
      else e.push(c);
    });
    return '<?xml version="1.0" encoding="UTF-8"?>\n' + ecrit({ n: "score-partwise", a: doc.a, e: e, t: "" });
  }

  // ------------------------------------------------------------------
  // 3. Fichiers : texte (UTF-8 / UTF-16) et .mxl (archive zip)
  // ------------------------------------------------------------------
  function u16(b, o) { return b[o] | (b[o + 1] << 8); }
  function u32(b, o) { return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0; }

  function estZip(b) { return b.length > 4 && b[0] === 0x50 && b[1] === 0x4B && b[2] === 0x03 && b[3] === 0x04; }

  function decodeTexte(b) {
    var enc = "utf-8";
    if (b.length >= 2 && b[0] === 0xFF && b[1] === 0xFE) enc = "utf-16le";
    else if (b.length >= 2 && b[0] === 0xFE && b[1] === 0xFF) enc = "utf-16be";
    else if (b.length >= 4 && b[0] === 0x3C && b[1] === 0 && b[2] !== 0) enc = "utf-16le";
    else if (b.length >= 4 && b[0] === 0 && b[1] === 0x3C) enc = "utf-16be";
    return new TextDecoder(enc).decode(b);
  }

  /** liste des fichiers d'une archive zip : [{ nom, methode (0 = tel quel, 8 = deflate), donnees }] */
  function litZip(b) {
    var fin = -1, i;
    for (i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) if (u32(b, i) === 0x06054b50) { fin = i; break; }
    if (fin < 0) throw new Error("Archivio .mxl danneggiato (fine dell'archivio non trovata).");
    var nbE = u16(b, fin + 10), o = u32(b, fin + 16), sortie = [], dec = new TextDecoder("utf-8");
    for (i = 0; i < nbE && o + 46 <= b.length; i++) {
      if (u32(b, o) !== 0x02014b50) break;
      var methode = u16(b, o + 10), taille = u32(b, o + 20), ln = u16(b, o + 28), lx = u16(b, o + 30), lc = u16(b, o + 32), loc = u32(b, o + 42);
      var nom = dec.decode(b.subarray(o + 46, o + 46 + ln));
      var deb = loc + 30 + u16(b, loc + 26) + u16(b, loc + 28);
      sortie.push({ nom: nom, methode: methode, donnees: b.subarray(deb, deb + taille) });
      o += 46 + ln + lx + lc;
    }
    return sortie;
  }

  function choisitDansZip(entrees, cheminConteneur) {
    var e = null;
    if (cheminConteneur) e = entrees.filter(function (x) { return x.nom === cheminConteneur; })[0];
    if (!e) e = entrees.filter(function (x) { return !/^META-INF\//i.test(x.nom) && /\.(musicxml|xml)$/i.test(x.nom); })[0];
    if (!e) throw new Error("Nessuno spartito trovato in questo archivio .mxl.");
    return e;
  }
  function cheminDuConteneur(texte) {
    try {
      var doc = analyse(texte), rfs = enf(doc, "rootfiles"), rf = enfs(rfs, "rootfile");
      for (var i = 0; i < rf.length; i++) { var p = attr(rf[i], "full-path"); if (p) return p; }
    } catch (e) { /* conteneur absent ou abîmé : on cherchera le premier .xml */ }
    return null;
  }

  /**
   * Octets d'un fichier → texte MusicXML, de façon synchrone.
   * inflate : fonction (Uint8Array « deflate brut ») → Uint8Array   (node : zlib.inflateRawSync)
   */
  function xmlDepuisOctetsSync(b, inflate) {
    if (!estZip(b)) return decodeTexte(b);
    var entrees = litZip(b);
    function lit(e) {
      if (e.methode === 0) return e.donnees;
      if (e.methode === 8) return inflate(e.donnees);
      throw new Error("Compressione del file .mxl non supportata.");
    }
    var cont = entrees.filter(function (x) { return x.nom === "META-INF/container.xml"; })[0];
    var chemin = cont ? cheminDuConteneur(decodeTexte(lit(cont))) : null;
    return decodeTexte(lit(choisitDansZip(entrees, chemin)));
  }

  /** décompression « deflate brut » par le navigateur (Chrome, Edge, Firefox, Safari récents) */
  function inflateNavigateur(b) {
    if (typeof DecompressionStream === "undefined") {
      return Promise.reject(new Error("Questo browser non sa aprire i file .mxl: salva lo spartito in formato .musicxml."));
    }
    var flux = new Blob([b]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
    return new Response(flux).arrayBuffer().then(function (ab) { return new Uint8Array(ab); });
  }

  /** Octets d'un fichier (.musicxml, .xml ou .mxl) → Promise<texte MusicXML> */
  function xmlDepuisOctets(b, inflate) {
    try {
      if (!estZip(b)) return Promise.resolve(decodeTexte(b));
      var entrees = litZip(b), gonfle = inflate || inflateNavigateur;
      var lit = function (e) {
        if (e.methode === 0) return Promise.resolve(e.donnees);
        if (e.methode === 8) return Promise.resolve(gonfle(e.donnees));
        return Promise.reject(new Error("Compressione del file .mxl non supportata."));
      };
      var cont = entrees.filter(function (x) { return x.nom === "META-INF/container.xml"; })[0];
      return (cont ? lit(cont).then(function (d) { return cheminDuConteneur(decodeTexte(d)); }) : Promise.resolve(null))
        .then(function (chemin) { return lit(choisitDansZip(entrees, chemin)); })
        .then(decodeTexte);
    } catch (e) { return Promise.reject(e); }
  }

  RT.xml = {
    analyse: analyse, ecrit: ecrit, echappe: echappe, enf: enf, enfs: enfs, txt: txt, nb: nb, attr: attr,
    UNITES: UNITES, LIGATURABLES: LIGATURABLES, litPartition: litPartition, partieSeule: partieSeule,
    estZip: estZip, litZip: litZip, decodeTexte: decodeTexte,
    xmlDepuisOctets: xmlDepuisOctets, xmlDepuisOctetsSync: xmlDepuisOctetsSync
  };
  if (typeof module !== "undefined" && module.exports) module.exports = RT.xml;
})(typeof window !== "undefined" ? window : globalThis);
