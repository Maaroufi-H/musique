// GÉNÉRÉ par traduction/traduire.cjs à partir de rythme/js/rt-modele.js : ne pas modifier à la main.
/* ==========================================================================
   Rhythm Trainer — rt-modele.js  (2/8 : modèle musical)
   Modèle brut (rt-xml.js) → exercice : mesures, battements, tempos et
   ÉVÉNEMENTS (attaques et durées en fractions exactes de noire).
   C'est ici qu'une partition quelconque est « transformée en rythme », par
   calcul : choix de la partie et de la voix, accords = une attaque, notes
   liées = une attaque, appoggiatures ignorées, silences = les trous.
   Aucune dépendance au navigateur.
   ========================================================================== */
(function (root) {
  "use strict";
  var RT = root.RT = root.RT || {};
  if (!RT.xml && typeof require !== "undefined") require("./rt-xml.js");
  var X = RT.xml;

  // ------------------------------------------------------------------
  // 1. Fractions exactes  { n, d }
  // ------------------------------------------------------------------
  function pgcd(a, b) { a = Math.abs(a); b = Math.abs(b); while (b) { var t = a % b; a = b; b = t; } return a || 1; }
  function ppcm(a, b) { return a / pgcd(a, b) * b; }
  function F(n, d) {
    if (d === undefined) d = 1;
    if (!Number.isInteger(n) || !Number.isInteger(d)) return F.deNombre(n / d);
    if (d < 0) { n = -n; d = -d; }
    var g = pgcd(n, d);
    return { n: n / g, d: d / g };
  }
  /** nombre décimal → fraction la plus simple (fractions continues) */
  F.deNombre = function (x) {
    if (!isFinite(x)) return { n: 0, d: 1 };
    if (Number.isInteger(x)) return { n: x, d: 1 };
    var signe = x < 0 ? -1 : 1, v = Math.abs(x), h0 = 0, h1 = 1, k0 = 1, k1 = 0, r = v, a, h, k;
    for (var i = 0; i < 40; i++) {
      a = Math.floor(r); h = a * h1 + h0; k = a * k1 + k0; h0 = h1; h1 = h; k0 = k1; k1 = k;
      if (Math.abs(v - h / k) < 1e-10 || k > 1e7 || r - a < 1e-12) break;
      r = 1 / (r - a);
    }
    return { n: signe * h1, d: k1 };
  };
  F.ZERO = { n: 0, d: 1 };
  F.plus = function (a, b) { return F(a.n * b.d + b.n * a.d, a.d * b.d); };
  F.moins = function (a, b) { return F(a.n * b.d - b.n * a.d, a.d * b.d); };
  F.fois = function (a, b) { return F(a.n * b.n, a.d * b.d); };
  F.div = function (a, b) { return F(a.n * b.d, a.d * b.n); };
  F.cmp = function (a, b) { var v = a.n * b.d - b.n * a.d; return v < 0 ? -1 : v > 0 ? 1 : 0; };
  F.egal = function (a, b) { return a.n === b.n && a.d === b.d; };
  F.val = function (a) { return a.n / a.d; };
  F.txt = function (a) { return a.d === 1 ? String(a.n) : a.n + "/" + a.d; };
  F.min = function (a, b) { return F.cmp(a, b) <= 0 ? a : b; };
  F.max = function (a, b) { return F.cmp(a, b) >= 0 ? a : b; };

  // ------------------------------------------------------------------
  // 2. Hauteurs et noms de notes
  // ------------------------------------------------------------------
  var NOMS = ["DO", "RE", "MI", "FA", "SOL", "LA", "SI"];
  var LETTRES = "CDEFGAB", DEMI = [0, 2, 4, 5, 7, 9, 11];

  function etiquette(nom, alter) {
    if (nom == null) return "";
    var a = Math.round(alter || 0);
    return NOMS[nom] + (a > 0 ? "♯♯♯".slice(0, a) : a < 0 ? "♭♭♭".slice(0, -a) : "");
  }
  function hauteurDe(n) {
    if (n.hauteur) {
      var nom = LETTRES.indexOf(n.hauteur.step), alt = n.hauteur.alter || 0, oct = n.hauteur.octave == null ? 4 : n.hauteur.octave;
      if (nom < 0) return { cle: "x", nom: null, alter: 0, octave: null, midi: null, pc: null };
      var midi = (oct + 1) * 12 + DEMI[nom] + alt, mr = Math.round(midi);
      return { cle: "m" + mr, nom: nom, alter: Math.round(alt), octave: oct, midi: midi, pc: ((mr % 12) + 12) % 12 };
    }
    if (n.sansHauteur) return { cle: "u" + (n.sansHauteur.step || "") + (n.sansHauteur.octave == null ? "" : n.sansHauteur.octave), nom: null, alter: 0, octave: null, midi: null, pc: null };
    return { cle: "x", nom: null, alter: 0, octave: null, midi: null, pc: null };
  }

  // ------------------------------------------------------------------
  // 3. Chiffrage, battue, durées
  // ------------------------------------------------------------------
  var CHIFFRAGE_DEFAUT = { senza: false, texte: "4/4", num: 4, den: 4, composite: false, nominale: F(4), defaut: true, paires: [{ termes: [4], den: 4 }] };

  function chiffrageDe(c) {
    if (c.senza) return { senza: true, texte: "libero", num: 4, den: 4, composite: false, nominale: null, paires: [] };
    var total = F(0), textes = [], den = c.paires[0].den, meme = true, somme = 0;
    c.paires.forEach(function (p) {
      var s = p.termes.reduce(function (a, b) { return a + b; }, 0);
      total = F.plus(total, F(s, p.den)); textes.push(p.termes.join("+") + "/" + p.den);
      if (p.den !== den) meme = false; if (p.den > den) den = p.den; somme += s;
    });
    var composite = c.paires.length > 1 || c.paires[0].termes.length > 1;
    var num = meme ? somme : Math.round(F.val(total) * den);
    return { senza: false, texte: textes.join(" + "), num: num, den: den, composite: composite, nominale: F.fois(total, F(4)), paires: c.paires };
  }

  /** longueur d'un battement, en noires : x/4 → noire ; 6/8 9/8 12/8 → noire pointée ; x/2 → blanche */
  function battueDe(c) {
    if (c.senza) return F(1);
    if (c.composite) return F(4, c.den);
    if (c.den >= 8 && c.num >= 6 && c.num % 3 === 0) return F(12, c.den);
    return F(4, c.den);
  }
  /** vitesse proposée quand la partition n'en donne pas (en battements par minute) */
  function battementsParDefaut(battue) { var v = F.val(battue); return v >= 1.5 ? 60 : v <= 0.5 ? 120 : 80; }

  function dureeDe(it, div) {
    if (it.duree != null) return F(it.duree, div);
    if (it.type && X.UNITES[it.type]) {                      // pas de <duration> : on la calcule avec la figure
      var d = F.deNombre(X.UNITES[it.type]);
      if (it.points) d = F.fois(d, F(Math.pow(2, it.points + 1) - 1, Math.pow(2, it.points)));
      if (it.tm) d = F.fois(d, F(it.tm.normal, it.tm.reel));
      return d;
    }
    return F.ZERO;
  }

  // ------------------------------------------------------------------
  // 4. Une partie : mesures, notes placées, tempos
  // ------------------------------------------------------------------
  function lisPartie(brut, ip) {
    var partie = brut.parties[ip];
    var div = 1, chif = CHIFFRAGE_DEFAUT, debut = F.ZERO, ordre = 0;
    var mesures = [], notes = [], tempos = [], graces = 0, cues = 0, cachees = 0, transpose = 0, nbPortees = 1, mots = [];
    var voixAccord = "1", porteeAccord = 1, porteeDeVoix = {};

    partie.mesures.forEach(function (m, k) {
      var pos = F.ZERO, max = F.ZERO, maxNotes = F.ZERO, dernier = F.ZERO, chifMes = chif, entame = false;
      m.items.forEach(function (it) {
        var d, p, voix, portee;
        switch (it.t) {
          case "attr":
            if (it.divisions) div = it.divisions;
            if (it.chiffrage) { chif = chiffrageDe(it.chiffrage); if (!entame) chifMes = chif; }
            if (it.transpose) transpose = it.transpose.chromatique + 12 * it.transpose.octave;
            if (it.portees) nbPortees = Math.max(nbPortees, it.portees);
            break;
          case "note":
            if (it.grace) { graces++; break; }
            d = dureeDe(it, div);
            // voix et portée non écrites : une note d'accord suit la première note de l'accord ; sinon voix 1,
            // et la portée où cette voix a été vue en dernier
            voix = it.voix || (it.accord ? voixAccord : "1");
            portee = it.portee || (it.accord ? porteeAccord : (porteeDeVoix[voix] || 1));
            if (it.portee) porteeDeVoix[voix] = it.portee;
            if (it.accord) p = dernier; else { p = pos; pos = F.plus(pos, d); dernier = p; voixAccord = voix; porteeAccord = portee; }
            if (F.cmp(pos, max) > 0) max = pos;
            if (F.cmp(pos, maxNotes) > 0) maxNotes = pos;
            entame = true;
            if (it.cue) { cues++; break; }
            if (it.invisible && !it.silence) { cachees++; break; }   // note non imprimée (réalisation d'un trille pour l'écoute…) : on ne frappe que ce qu'on voit
            if (portee > nbPortees) nbPortees = portee;
            if (d.n <= 0) break;                             // note sans durée : rien à frapper
            notes.push({ m: k, pos: p, deb: F.plus(debut, p), dur: d, silence: it.silence, voix: voix, portee: portee,
                         lieDebut: it.lieDebut, lieFin: it.lieFin, accord: it.accord, it: it, ordre: ordre++ });
            break;
          case "backup":
            pos = F.moins(pos, F(it.duree, div)); if (pos.n < 0) pos = F.ZERO; break;
          case "forward":
            pos = F.plus(pos, F(it.duree, div)); if (F.cmp(pos, max) > 0) max = pos; entame = true; break;
          case "tempo":
            p = F.plus(debut, F.plus(pos, F(it.decalage || 0, div))); if (p.n < 0) p = F.ZERO;
            tempos.push({ deb: p, bpm: Math.min(600, Math.max(10, it.bpm)), unite: it.unite, pointe: it.pointe, parMinute: it.parMinute, mots: it.mots, m: k });
            if (it.mots) mots.push({ m: k, mots: it.mots });
            break;
          case "mots": mots.push({ m: k, mots: it.mots }); break;
          default: break;
        }
      });
      var nominale = chifMes.nominale;
      var duree = max.n > 0 ? max : (nominale || F(4));
      if (nominale && F.cmp(duree, nominale) > 0) {
        // mesure qui déborde d'un rien (erreur d'arrondi du fichier) : on garde la longueur du chiffrage.
        // Un vrai débordement (plus d'une croche, ou un multiple de 1/16 ou de 1/12 de noire) est gardé tel quel.
        var exces = F.moins(duree, nominale);
        if (F.cmp(exces, F(1, 2)) <= 0 && (exces.n * 16) % exces.d !== 0 && (exces.n * 12) % exces.d !== 0) duree = nominale;
      }
      mesures.push({ index: k, numero: m.numero, implicite: m.implicite, debut: debut, duree: duree, nominale: nominale || duree,
                     chiffrage: chifMes, battue: battueDe(chifMes), decalage: F.ZERO, levee: false, finNotes: maxNotes });
      debut = F.plus(debut, duree);
    });

    // dernière mesure complétée par un <forward> alors que les notes s'arrêtent juste où il faut pour compléter la levée
    // du début (levée + dernière mesure = une mesure entière) : la partition s'arrête avec les notes
    if (mesures.length > 1) {
      var prem = mesures[0], dern = mesures[mesures.length - 1];
      if (F.cmp(prem.duree, prem.nominale) < 0 && dern.finNotes.n > 0 && F.cmp(dern.finNotes, dern.duree) < 0 &&
          F.egal(F.plus(prem.duree, dern.finNotes), dern.nominale)) {
        debut = F.plus(dern.debut, dern.finNotes); dern.duree = dern.finNotes;
      }
    }

    // levée (anacrouse) et mesures coupées en deux : où commence la mesure dans la mesure « théorique »
    mesures.forEach(function (mes, k) {
      if (F.cmp(mes.duree, mes.nominale) >= 0) return;
      if (k === 0) { if (mesures.length > 1) { mes.levee = true; mes.decalage = F.moins(mes.nominale, mes.duree); } return; }
      if (!mes.implicite) return;
      var prec = mesures[k - 1];
      if (F.cmp(prec.duree, prec.nominale) < 0 && F.egal(F.plus(F.plus(prec.decalage, prec.duree), mes.duree), mes.nominale)) mes.decalage = F.plus(prec.decalage, prec.duree);
      else mes.decalage = F.moins(mes.nominale, mes.duree);
    });

    tempos.sort(function (a, b) { return F.cmp(a.deb, b.deb); });
    return { nom: partie.nom, percussion: partie.percussion, mesures: mesures, notes: notes, tempos: tempos, mots: mots,
             total: debut, graces: graces, cues: cues, cachees: cachees, transpose: transpose, portees: nbPortees };
  }

  /** lecture d'une partie, gardée en mémoire avec le modèle brut (on y revient à chaque changement de voix) */
  function lis(brut, ip) {
    if (!brut._lues) Object.defineProperty(brut, "_lues", { value: [], enumerable: false });
    return brut._lues[ip] || (brut._lues[ip] = lisPartie(brut, ip));
  }

  function listeVoix(P) {
    var parId = {}, ids = [];
    P.notes.forEach(function (n) {
      if (n.silence) return;
      var v = parId[n.voix]; if (!v) { v = parId[n.voix] = { id: n.voix, attaques: 0, portees: [] }; ids.push(n.voix); }
      if (!n.accord) v.attaques++;
      if (v.portees.indexOf(n.portee) < 0) v.portees.push(n.portee);
    });
    ids.sort(function (a, b) { var x = parseFloat(a), y = parseFloat(b); return (isNaN(x) || isNaN(y)) ? (a < b ? -1 : a > b ? 1 : 0) : x - y; });
    return ids.map(function (id) { parId[id].portees.sort(); return parId[id]; });
  }

  /** résumé pour les listes déroulantes : parties, voix, portées */
  function resume(brut) {
    return brut.parties.map(function (p, k) {
      var P = lis(brut, k);
      return { index: k, nom: P.nom, percussion: P.percussion, mesures: P.mesures.length, portees: P.portees, voix: listeVoix(P) };
    });
  }

  // ------------------------------------------------------------------
  // 5. Notes retenues → attaques (accords et liaisons fusionnés)
  // ------------------------------------------------------------------
  /**
   * Liaisons, note par note : la note qui suit sans trou, à la même hauteur, une note liée « vers la suivante »
   * n'est PAS une nouvelle attaque. Marque n.suite, n.lieVers, n.tete (début de la chaîne) et tete.finTotale
   * (fin de la chaîne).
   */
  function resoudLiaisons(notes) {
    var ouverts = {};
    notes.forEach(function (n) {
      n.h = n.h || hauteurDe(n.it);
      n.fin = F.plus(n.deb, n.dur); n.suite = false; n.lieVers = false; n.tete = n; n.finTotale = n.fin;
      var liste = ouverts[n.h.cle] || [], k, garde = [];
      for (k = 0; k < liste.length; k++) if (F.cmp(liste[k].fin, n.deb) >= 0) garde.push(liste[k]);   // les liaisons restées sans suite sont oubliées
      liste = garde;
      // la note qui suit sans trou, à la même hauteur, une note « liée vers la suivante » est sa suite, même si le
      // fichier a oublié d'écrire la fin de la liaison (cas réel : madrigaux de Monteverdi du corpus music21)
      var choix = -1;
      for (k = 0; k < liste.length; k++) {
        if (!F.egal(liste[k].fin, n.deb)) continue;
        if (choix < 0 || (liste[k].voix === n.voix && liste[choix].voix !== n.voix)) choix = k;
      }
      if (choix >= 0) {
        var o = liste[choix]; liste.splice(choix, 1);
        n.suite = true; o.lieVers = true; n.tete = o.tete; n.tete.finTotale = n.fin;
      }
      if (n.lieDebut) liste.push(n);
      ouverts[n.h.cle] = liste;
    });
  }

  /** notes retenues (une ou plusieurs voix) → suite d'attaques, une seule par instant */
  function attaques(notes) {
    var tri = notes.filter(function (n) { return !n.silence; }).sort(function (a, b) { return F.cmp(a.deb, b.deb) || a.ordre - b.ordre; });
    resoudLiaisons(tri);
    var parDebut = {}, liste = [];
    tri.forEach(function (n) {
      if (n.suite) return;
      var c = F.txt(n.deb), g = parDebut[c];
      if (!g) { g = parDebut[c] = { deb: n.deb, m: n.m, fin: n.deb, notes: [], suites: [] }; liste.push(g); }
      g.notes.push(n);
    });
    tri.forEach(function (n) { if (n.suite) parDebut[F.txt(n.tete.deb)].suites.push(n); });
    liste.sort(function (a, b) { return F.cmp(a.deb, b.deb); });
    // Durée d'une attaque = le temps pendant lequel « ça sonne » sans interruption à partir d'elle (notes frappées,
    // notes encore tenues d'une autre voix, suites de liaisons), sans jamais dépasser l'attaque suivante.
    // Un silence est donc un moment où RIEN ne sonne dans la sélection.
    var j = 0, sonne = F.ZERO;
    liste.forEach(function (g, i) {
      while (j < tri.length && F.cmp(tri[j].deb, g.deb) <= 0) { sonne = F.max(sonne, tri[j].fin); j++; }
      var borne = i + 1 < liste.length ? liste[i + 1].deb : null, fin = sonne, jj = j;
      while (jj < tri.length && F.cmp(tri[jj].deb, fin) <= 0 && (!borne || F.cmp(tri[jj].deb, borne) < 0)) { fin = F.max(fin, tri[jj].fin); jj++; }
      g.fin = borne ? F.min(fin, borne) : fin;
      g.dur = F.moins(g.fin, g.deb);
      g.hauteurs = g.notes.map(function (n) { return n.h; });
      g.sources = g.notes.concat(g.suites);
    });
    return liste;
  }

  // ------------------------------------------------------------------
  // 6. Carte des tempos : noires ↔ secondes « nominales » (au tempo écrit)
  // ------------------------------------------------------------------
  function carteTempos(tempos, defaut) {
    var seg = [];
    seg.push({ q: 0, s: 0, bpm: tempos.length ? tempos[0].bpm : defaut });
    tempos.forEach(function (t) {
      var d = seg[seg.length - 1];
      if (t.q <= d.q + 1e-9) { d.bpm = t.bpm; return; }
      seg.push({ q: t.q, s: d.s + (t.q - d.q) * 60 / d.bpm, bpm: t.bpm });
    });
    function rang(v, cle) { var k = seg.length - 1; while (k > 0 && seg[k][cle] > v + 1e-12) k--; return seg[k]; }
    return {
      segments: seg,
      sDe: function (q) { var g = rang(q, "q"); return g.s + (q - g.q) * 60 / g.bpm; },
      qDe: function (s) { var g = rang(s, "s"); return g.q + (s - g.s) * g.bpm / 60; },
      bpmA: function (q) { return rang(q, "q").bpm; }
    };
  }

  // ------------------------------------------------------------------
  // 7. Construction de l'exercice
  // ------------------------------------------------------------------
  /**
   * brut : modèle de rt-xml.js
   * options : { partie: 0, selection: {type:'voix', id:'1'} | {type:'portee', n:1} | {type:'tout'} }
   */
  function construit(brut, options) {
    options = options || {};
    var ip = Math.min(Math.max(0, options.partie | 0), brut.parties.length - 1);
    var P = lis(brut, ip), voix = listeVoix(P);
    var sel = options.selection || null;
    if (sel && sel.type === "voix" && !voix.some(function (v) { return v.id === String(sel.id); })) sel = null;
    if (sel && sel.type === "portee" && !(sel.n >= 1 && sel.n <= P.portees)) sel = null;
    if (!sel) sel = voix.length ? { type: "voix", id: voix[0].id } : { type: "tout" };
    if (sel.type === "voix") sel = { type: "voix", id: String(sel.id) };

    // 7.1 notes retenues puis attaques
    var voixVues = {}, retenues = [];
    P.notes.forEach(function (n) {
      n.suite = false; n.lieVers = false;
      if (sel.type === "voix" && n.voix !== sel.id) return;
      if (sel.type === "portee" && n.portee !== sel.n) return;
      if (!n.silence) voixVues[n.voix] = 1;
      retenues.push(n);
    });
    var plusieurs = Object.keys(voixVues).length > 1;
    var evs = attaques(retenues);

    // 7.2 tempos et battue. Le tempo vaut pour toute la partition mais n'est souvent écrit que dans la première
    // partie : on complète donc avec les indications des autres parties (même mesure, même place dans la mesure).
    var tempos = P.tempos.slice(), vus = {};
    tempos.forEach(function (t) { vus[F.txt(t.deb)] = 1; });
    brut.parties.forEach(function (autre, j) {
      if (j === ip) return;
      var Pj = lis(brut, j);
      Pj.tempos.forEach(function (t) {
        var mj = Pj.mesures[t.m], mi = P.mesures[t.m];
        if (!mj || !mi) return;
        var deb = F.plus(mi.debut, F.moins(t.deb, mj.debut)), c = F.txt(deb);
        if (vus[c]) return;
        vus[c] = 1;
        tempos.push({ deb: deb, bpm: t.bpm, unite: t.unite, pointe: t.pointe, parMinute: t.parMinute, mots: t.mots, m: t.m });
      });
    });
    tempos.sort(function (a, b) { return F.cmp(a.deb, b.deb); });
    var m0 = P.mesures[0], battue0 = m0 ? m0.battue : F(1);
    var defautNoires = battementsParDefaut(battue0) * F.val(battue0);
    var carte = carteTempos(tempos.map(function (t) { return { q: F.val(t.deb), bpm: t.bpm }; }), defautNoires);

    // 7.3 mesures et battements
    var mesures = P.mesures.map(function (m) {
      var q = F.val(m.debut), dq = F.val(m.duree), b = F.val(m.battue), dec = F.val(m.decalage), temps = [];
      for (var k = 0; k < 400; k++) {
        var x = k * b - dec;
        if (x >= dq - 1e-9) break;
        if (x >= -1e-9) temps.push({ q: q + Math.max(0, x), n: k + 1, fort: k === 0 });
      }
      return { index: m.index, numero: m.numero, implicite: m.implicite, levee: m.levee, debut: m.debut, duree: m.duree,
               q: q, dq: dq, s: carte.sDe(q), chiffrage: m.chiffrage.texte, senza: m.chiffrage.senza, battue: b,
               decalage: dec, nominale: F.val(m.nominale), temps: temps };
    });
    function mesureDe(q) {                                    // index de la mesure qui contient la position q (en noires)
      var a = 0, b = mesures.length - 1;
      while (a < b) { var c = (a + b + 1) >> 1; if (mesures[c].q <= q + 1e-9) a = c; else b = c - 1; }
      return a;
    }

    // 7.4 événements
    var evenements = evs.filter(function (e) { return e.dur.n > 0; }).map(function (e, i) {
      var q = F.val(e.deb), dq = F.val(e.dur), haut = null;
      e.hauteurs.forEach(function (h) { if (h.midi != null && (!haut || h.midi > haut.midi)) haut = h; });
      var s = carte.sDe(q);
      return { i: i, debut: e.deb, duree: e.dur, q: q, dq: dq, s: s, ds: carte.sDe(q + dq) - s, mesure: mesureDe(q),
               nom: haut ? haut.nom : null, alter: haut ? haut.alter : 0, pc: haut ? haut.pc : null, midi: haut ? Math.round(haut.midi) : null,
               octave: haut ? haut.octave : null, etiquette: haut ? etiquette(haut.nom, haut.alter) : "",
               accord: e.hauteurs.length > 1, midis: e.hauteurs.map(function (h) { return h.midi == null ? null : Math.round(h.midi); }),
               sources: e.sources.map(function (n) { return { m: n.m, pos: F.val(n.pos), voix: n.voix, portee: n.portee, suite: !!n.suite }; }) };
    });

    // 7.5 silences = les trous entre les notes (du début à la fin de la partition)
    var total = F.val(P.total), silences = [], curseur = 0;
    function trou(a, b) {
      if (b - a <= 1e-9) return;
      var s = carte.sDe(a);
      silences.push({ i: silences.length, q: a, dq: b - a, s: s, ds: carte.sDe(b) - s, mesure: mesureDe(a) });
    }
    evenements.forEach(function (e) { trou(curseur, e.q); curseur = Math.max(curseur, e.q + e.dq); });
    trou(curseur, total);

    // 7.6 altérations présentes (pour les boutons du mode solfège) et hauteurs
    var alts = {}, distinctes = {};
    evenements.forEach(function (e) {
      if (e.midi == null) return;
      distinctes[e.midi] = 1;
      if (e.alter) alts[e.nom + "|" + e.alter] = { nom: e.nom, alter: e.alter, pc: e.pc, etiquette: e.etiquette };
    });
    var alterations = Object.keys(alts).map(function (k) { return alts[k]; }).sort(function (a, b) { return a.pc - b.pc || a.nom - b.nom; });

    var avert = [];
    if (brut.reprises || brut.renvois) avert.push("Questo spartito ha dei ritornelli: non vengono ripetuti, ogni battuta è letta una sola volta.");
    if (P.graces) avert.push(P.graces + " abbellimento/i ignorato/i.");
    if (P.cachees) avert.push(P.cachees + " nota/e nascosta/e (non stampate sullo spartito) ignorata/e.");
    if (plusieurs) avert.push("Più voci insieme: un solo battito per attacco (ritmo risultante).");
    if (!evenements.length) avert.push("Nessuna nota da battere in questa selezione.");

    var bpm0 = carte.bpmA(0);
    return {
      titre: brut.titre, compositeur: brut.compositeur, divers: brut.divers,
      partie: ip, nomPartie: P.nom, selection: sel, plusieursVoix: plusieurs, voix: voix, portees: P.portees,
      mesures: mesures, evenements: evenements, silences: silences, carte: carte, tempos: tempos,
      total: total, sTotal: carte.sDe(total),
      battueDepart: F.val(battue0), bpmDepart: bpm0 / F.val(battue0), tempoEcrit: tempos.length > 0,
      chiffrageDepart: m0 ? m0.chiffrage.texte : "4/4",
      aHauteurs: Object.keys(distinctes).length > 1, alterations: alterations, transpose: P.transpose,
      avertissements: avert, stats: { graces: P.graces, cues: P.cues, cachees: P.cachees },
      mesureDe: mesureDe, _P: P
    };
  }

  /** battements du décompte avant la mesure d'index a : une mesure entière (+ le début de la mesure si levée) */
  function decompte(ex, a) {
    var m = ex.mesures[a] || ex.mesures[0], b = m.battue, N = m.senza ? 4 * b : m.nominale, sortie = [];
    var barre = m.q - m.decalage, n = Math.max(1, Math.round(N / b)), k, bpm = ex.carte.bpmA(m.q), s0 = ex.carte.sDe(m.q);
    function ajoute(q, num) { if (q < m.q - 1e-9) sortie.push({ q: q, s: s0 - (m.q - q) * 60 / bpm, n: num, fort: num === 1, decompte: true }); }
    for (k = 0; k < n; k++) ajoute(barre - N + k * b, k + 1);
    for (k = 0; k < n; k++) ajoute(barre + k * b, k + 1);
    return sortie;
  }

  /** tous les battements de l'exercice entre deux mesures (incluses) */
  function battements(ex, a, b) {
    var sortie = [];
    for (var k = a; k <= b && k < ex.mesures.length; k++) {
      ex.mesures[k].temps.forEach(function (t) { sortie.push({ q: t.q, s: ex.carte.sDe(t.q), n: t.n, fort: t.fort, mesure: k }); });
    }
    return sortie;
  }

  // ------------------------------------------------------------------
  // 8. Vue « rythme seul sur une ligne » : un MusicXML dérivé du modèle
  //    (même notation que la voix choisie, toutes les notes sur la même ligne)
  // ------------------------------------------------------------------
  function xmlRythme(ex) {
    if (ex.plusieursVoix || ex.selection.type !== "voix") return null;
    var P = ex._P, id = ex.selection.id, e = X.echappe, parMesure = {};

    var s = ['<?xml version="1.0" encoding="UTF-8"?>',
      '<score-partwise version="3.1"><work><work-title>' + e(ex.titre || "Ritmo") + '</work-title></work>',
      '<part-list><score-part id="P1"><part-name>Rythme</part-name></score-part></part-list><part id="P1">'];
    // Une note écrite n'est « liée à la précédente » que si aucune attaque ne tombe à cet instant
    // (un accord dont une seule note est liée reste une attaque).
    var attaquesA = {}, ecrites0 = [];
    ex.evenements.forEach(function (ev) { attaquesA[F.txt(ev.debut)] = 1; });
    var dejaLa = {};
    P.notes.forEach(function (n) {
      if (n.voix !== id) return;
      var c = (n.silence ? "s" : "n") + F.txt(n.deb);
      n.vEcrite = !dejaLa[c]; dejaLa[c] = 1;                  // une seule tête par instant : la première note de la voix
      if (n.vEcrite && !n.silence) ecrites0.push(n);
    });
    ecrites0.sort(function (a, b) { return F.cmp(a.deb, b.deb) || a.ordre - b.ordre; });
    ecrites0.forEach(function (n, i) {
      n.vSuite = !attaquesA[F.txt(n.deb)] && i > 0 && F.egal(F.plus(ecrites0[i - 1].deb, ecrites0[i - 1].dur), n.deb);
      n.vVers = false; if (n.vSuite) ecrites0[i - 1].vVers = true;
    });
    P.notes.forEach(function (n) { if (n.voix === id && n.vEcrite) (parMesure[n.m] = parMesure[n.m] || []).push(n); });
    var divPrec = 0, chifPrec = null, DG = 1, impossible = false;
    P.mesures.forEach(function (m) { DG = ppcm(DG, m.duree.d); });
    P.notes.forEach(function (n) { if (n.voix === id && DG <= 1e6) DG = ppcm(ppcm(DG, n.pos.d), n.dur.d); });
    P.mesures.forEach(function (m, k) {
      var liste = (parMesure[k] || []).slice().sort(function (a, b) { return F.cmp(a.pos, b.pos) || a.ordre - b.ordre; });
      var D = DG;
      if (D > 1e6) { D = m.duree.d; liste.forEach(function (n) { D = ppcm(ppcm(D, n.pos.d), n.dur.d); }); }
      var x = '<measure number="' + e(m.numero || String(k + 1)) + '"' + (m.implicite ? ' implicit="yes"' : "") + ">", attrs = "";
      if (D !== divPrec) { attrs += "<divisions>" + D + "</divisions>"; divPrec = D; }
      if (k === 0) attrs += "<key><fifths>0</fifths></key>";
      if (m.chiffrage.texte !== chifPrec) {
        chifPrec = m.chiffrage.texte;
        if (m.chiffrage.senza) attrs += "<time><senza-misura/></time>";
        else attrs += "<time>" + m.chiffrage.paires.map(function (p) { return "<beats>" + p.termes.join("+") + "</beats><beat-type>" + p.den + "</beat-type>"; }).join("") + "</time>";
      }
      if (k === 0) attrs += "<clef><sign>G</sign><line>2</line></clef>";
      if (attrs) x += "<attributes>" + attrs + "</attributes>";
      (ex.tempos || P.tempos).forEach(function (t) {
        if (t.m !== k) return;
        var u = t.unite || "quarter", pm = t.unite ? t.parMinute : Math.round(t.bpm);
        x += '<direction placement="above"><direction-type><metronome><beat-unit>' + u + "</beat-unit>" + (t.unite && t.pointe ? "<beat-unit-dot/>" : "") +
             "<per-minute>" + pm + '</per-minute></metronome></direction-type><sound tempo="' + (Math.round(t.bpm * 100) / 100) + '"/></direction>';
      });
      var pos = F.ZERO, ecrites = 0;
      liste.forEach(function (n) {
        var c = F.cmp(n.pos, pos);
        if (c < 0) { impossible = true; return; }            // deux notes se chevauchent dans la voix : pas de vue sur une ligne
        if (c > 0) x += "<forward><duration>" + Math.round(F.val(F.moins(n.pos, pos)) * D) + "</duration></forward>";
        var src = n.it.src, d = Math.round(F.val(n.dur) * D), tm = X.enf(src, "time-modification"), nots = "";
        x += "<note>" + (n.silence ? (n.it.silenceMesure ? '<rest measure="yes"/>' : "<rest/>") : "<pitch><step>B</step><octave>4</octave></pitch>");
        x += "<duration>" + d + "</duration>";
        if (!n.silence && n.vSuite) x += '<tie type="stop"/>';
        if (!n.silence && n.vVers) x += '<tie type="start"/>';
        x += "<voice>1</voice>";
        if (n.it.type) x += "<type>" + n.it.type + "</type>";
        for (var i = 0; i < n.it.points; i++) x += "<dot/>";
        if (tm) x += X.ecrit(tm);
        if (!n.silence) {
          x += "<stem>up</stem>";
          if (X.LIGATURABLES[n.it.type]) X.enfs(src, "beam").forEach(function (b) { x += X.ecrit(b); });      // (pas de ligature sur une noire ou plus : trémolos)
          if (n.vSuite) nots += '<tied type="stop"/>';
          if (n.vVers) nots += '<tied type="start"/>';
        }
        X.enfs(X.enf(src, "notations"), "tuplet").forEach(function (t) { nots += X.ecrit(t); });
        if (nots) x += "<notations>" + nots + "</notations>";
        x += "</note>";
        pos = F.plus(n.pos, n.dur); ecrites++;
      });
      if (!ecrites) x += '<note><rest measure="yes"/><duration>' + Math.round(F.val(m.duree) * D) + "</duration><voice>1</voice></note>";
      else if (F.cmp(pos, m.duree) < 0) x += "<forward><duration>" + Math.round(F.val(F.moins(m.duree, pos)) * D) + "</duration></forward>";
      if (k === P.mesures.length - 1) x += '<barline location="right"><bar-style>light-heavy</bar-style></barline>';
      s.push(x + "</measure>");
    });
    s.push("</part></score-partwise>");
    return impossible ? null : s.join("\n");
  }

  RT.modele = {
    F: F, NOMS: NOMS, etiquette: etiquette, hauteurDe: hauteurDe, chiffrageDe: chiffrageDe, battueDe: battueDe,
    lisPartie: lisPartie, listeVoix: listeVoix, resume: resume, construit: construit, carteTempos: carteTempos,
    decompte: decompte, battements: battements, xmlRythme: xmlRythme
  };
  if (typeof module !== "undefined" && module.exports) module.exports = RT.modele;
})(typeof window !== "undefined" ? window : globalThis);
