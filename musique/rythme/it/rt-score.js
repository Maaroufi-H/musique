// GÉNÉRÉ par traduction/traduire.cjs à partir de rythme/js/rt-score.js : ne pas modifier à la main.
/* ==========================================================================
   Rhythm Trainer — rt-score.js  (5/8 : jugement et résultats)
   Fonctions PURES : aucune horloge, aucun écran. On leur donne des temps, elles
   rendent des jugements. Tous les temps sont des positions « nominales » en
   secondes (au tempo écrit) ; `facteur` (vitesse choisie / vitesse écrite) sert
   à exprimer les écarts en VRAIES millisecondes.

   Pour chaque frappe : heure prévue, heure réelle, écart en ms, précision en %,
   en avance / en retard. Pour chaque note : jouée ou oubliée. En plus : frappes
   en trop, hauteur (nom de la note), durée tenue. Hauteur, durée et rythme sont
   jugés SÉPARÉMENT.
   ========================================================================== */
(function (root) {
  "use strict";
  var RT = root.RT = root.RT || {};

  /** tolérances en millisecondes */
  var NIVEAUX = {
    facile: { cle: "facile", nom: "Facile", parfait: 60, bon: 120, fenetre: 200 },
    normal: { cle: "normal", nom: "Normale", parfait: 40, bon: 85, fenetre: 150 },
    strict: { cle: "strict", nom: "Severa", parfait: 25, bon: 55, fenetre: 110 }
  };

  /** seuils d'une note : réduits d'office quand la note voisine est très proche (jamais deux fenêtres qui se recouvrent) */
  function seuils(niveau, ecartVoisinMs) {
    var f = Math.min(niveau.fenetre, 0.5 * ecartVoisinMs);
    var b = Math.min(niveau.bon, f);
    var p = Math.min(niveau.parfait, b * niveau.parfait / niveau.bon);
    return { parfait: p, bon: b, fenetre: f };
  }
  /** précision d'une frappe : 100 % pile dessus, 90 % au bord de « Parfait », 60 % au bord de « Bien », 0 % au bord de la fenêtre */
  function precision(ecartMs, s) {
    var e = Math.abs(ecartMs);
    if (e <= s.parfait) return s.parfait > 0 ? 100 - 10 * e / s.parfait : 100;
    if (e <= s.bon) return 90 - 30 * (e - s.parfait) / (s.bon - s.parfait);
    if (e <= s.fenetre) return s.fenetre > s.bon ? 60 - 60 * (e - s.bon) / (s.fenetre - s.bon) : 60;
    return 0;
  }
  function classe(ecartMs, s) { var e = Math.abs(ecartMs); return e <= s.parfait ? "parfait" : e <= s.bon ? "bon" : "rate"; }
  function sens(ecartMs, s) { return Math.abs(ecartMs) <= s.parfait ? "juste" : ecartMs < 0 ? "avance" : "retard"; }

  /**
   * Hauteur : note attendue { nom 0..6, alter, pc 0..11 } ; frappe { nom 0..6 | null, pc 0..11 | null }.
   * → "juste" | "alteration" (bon nom, ♯/♭ oublié ou en trop) | "fausse" | null (non jugée)
   */
  function jugeHauteur(note, frappe, exiger) {
    if (!note || note.pc == null || !frappe || (frappe.pc == null && frappe.nom == null)) return null;
    if (frappe.pc != null && frappe.pc === note.pc) return "juste";
    if (frappe.nom != null && frappe.nom === note.nom) return exiger ? "alteration" : "juste";
    return "fausse";
  }

  /** Durée tenue contre durée écrite (ms réelles). Les notes de moins de 250 ms ne sont pas jugées. */
  function jugeDuree(tenueMs, attenduMs, avantSilence) {
    if (!(attenduMs >= 250)) return null;
    var tolCourt = Math.max(0.35 * attenduMs, 120), tolLong = Math.max(0.30 * attenduMs, 150);
    if (tenueMs < attenduMs - tolCourt) return "courte";
    if (avantSilence && tenueMs > attenduMs + tolLong) return "longue";
    return "juste";
  }

  // ------------------------------------------------------------------
  // Le juge : reçoit les frappes au fil de l'eau
  // ------------------------------------------------------------------
  /**
   * cfg : { notes : [{ i, s, ds, mesure, nom, alter, pc, etiquette }]  (triées par s),
   *         silences : [{ s, ds, mesure }], niveau, facteur, mode (1 | 2), exigerAlterations, jugerDurees,
   *         mesureDe(s) → index de mesure }
   */
  function juge(cfg) {
    var notes = cfg.notes, N = notes.length, niveau = cfg.niveau || NIVEAUX.normal, facteur = cfg.facteur > 0 ? cfg.facteur : 1;
    var mode = cfg.mode === 2 ? 2 : 1;
    var res = notes.map(function (n) {
      return { i: n.i, mesure: n.mesure, etat: "attente", sFrappe: null, ecartMs: null, classe: null, sens: null, precision: 0,
               seuils: null, hauteur: null, joue: null, tenueMs: null, attenduMs: null, duree: null, large: false };
    });
    var enTrop = [], frappes = {}, idSuivant = 1, base = 0, plancher = -Infinity;

    function ms(ds) { return ds / facteur * 1000; }
    function voisinMs(k) {
      var a = k > 0 ? notes[k].s - notes[k - 1].s : Infinity, b = k < N - 1 ? notes[k + 1].s - notes[k].s : Infinity;
      return ms(Math.min(a, b));
    }
    function seuilsDe(k) { return seuils(niveau, voisinMs(k)); }
    /**
     * ZONE LARGE d'une note (ms), d'un côté : une frappe hors de la fenêtre, mais nettement plus près de cette note que de toute autre,
     * est SA frappe, ratée (« trop tôt », « trop tard »). Avant le 30/12/2026 elle comptait deux fois : « frappe en trop » ET « note
     * oubliée », et le point rouge allait entre deux notes : une seule erreur de l'élève en faisait deux, puis tout paraissait décalé.
     * Jamais plus loin que la moitié du chemin vers la note voisine de ce côté.
     */
    var GRAND = Math.max(2.2 * niveau.fenetre, 300);
    function largeDe(k, avant) {
      var g = avant ? (k > 0 ? notes[k].s - notes[k - 1].s : Infinity) : (k < N - 1 ? notes[k + 1].s - notes[k].s : Infinity);
      return Math.min(0.5 * ms(g), GRAND);
    }
    function avantSilence(k) { return k === N - 1 || notes[k + 1].s - (notes[k].s + notes[k].ds) > 1e-6; }
    function silenceA(s) {
      var S = cfg.silences || [];
      for (var j = 0; j < S.length; j++) if (s >= S[j].s - 1e-9 && s < S[j].s + S[j].ds) return j;
      return -1;
    }

    function fermeFrappe(id, s) {
      var f = frappes[id];
      if (!f || f.relachee) return null;
      f.relachee = true;
      if (f.k < 0) return null;
      var r = res[f.k], n = notes[f.k];
      r.tenueMs = ms(s - f.s); r.attenduMs = ms(n.ds);
      r.duree = cfg.jugerDurees ? jugeDuree(r.tenueMs, r.attenduMs, avantSilence(f.k)) : null;
      return { type: "duree", i: n.i, k: f.k, tenueMs: r.tenueMs, attenduMs: r.attenduMs, duree: r.duree };
    }

    /** frappe : { s, nom, pc, etiquette } → jugement */
    function frappe(h) {
      var id = idSuivant++, k, meilleur = -1, dMin = Infinity, d, se, large = -1, dLarge = Infinity, remplace = null;
      // une nouvelle frappe termine la note encore tenue (jeu lié, touches différentes)
      Object.keys(frappes).forEach(function (c) { if (!frappes[c].relachee && frappes[c].k >= 0) fermeFrappe(c, h.s); });
      // La frappe porte l'heure où elle a été FAITE. Si la page était occupée, elle nous arrive plus tard, parfois après que la note a
      // été déclarée oubliée : on regarde donc aussi en arrière, et une note « oubliée » trop vite redevient jouée.
      var k0 = base;
      while (k0 > 0 && notes[k0 - 1].s >= plancher && ms(h.s - notes[k0 - 1].s) <= GRAND) k0--;
      for (k = k0; k < N; k++) {
        d = ms(h.s - notes[k].s);                           // > 0 : en retard ; < 0 : en avance
        if (d < -GRAND - 1) break;
        if (res[k].etat === "jouee" && !res[k].large) continue;      // (une note prise par une frappe lointaine peut encore recevoir SA vraie frappe)
        se = seuilsDe(k);
        if (Math.abs(d) <= se.fenetre) { if (Math.abs(d) < dMin) { dMin = Math.abs(d); meilleur = k; } }
        else if (res[k].etat !== "jouee" && Math.abs(d) <= largeDe(k, d < 0) && Math.abs(d) < dLarge) { dLarge = Math.abs(d); large = k; }
      }
      if (meilleur < 0 && large >= 0) {                     // hors de toute fenêtre, mais c'est clairement la frappe de cette note : ratée, une seule erreur
        var nl = notes[large], rl = res[large];
        d = ms(h.s - nl.s);
        rl.etat = "jouee"; rl.sFrappe = h.s; rl.ecartMs = d; rl.seuils = seuilsDe(large); rl.large = true;
        rl.classe = "rate"; rl.sens = d < 0 ? "avance" : "retard"; rl.precision = 0;
        if (mode === 2) { rl.hauteur = jugeHauteur(nl, h, cfg.exigerAlterations !== false); rl.joue = h.etiquette || null; }
        frappes[id] = { k: large, s: h.s, relachee: false };
        return { type: "note", id: id, i: nl.i, k: large, ecartMs: d, classe: "rate", sens: rl.sens, precision: 0, large: true,
                 hauteur: rl.hauteur, attendu: nl.etiquette || null, joue: rl.joue };
      }
      if (meilleur >= 0 && res[meilleur].etat === "jouee") {          // la vraie frappe arrive après une frappe lointaine : celle-là devient une frappe en trop
        var vieux = res[meilleur];
        remplace = { s: vieux.sFrappe, mesure: cfg.mesureDe ? cfg.mesureDe(vieux.sFrappe) : null, silence: silenceA(vieux.sFrappe), joue: vieux.joue || null };
        enTrop.push(remplace);
        Object.keys(frappes).forEach(function (c) { if (frappes[c].k === meilleur) frappes[c].k = -1; });
        vieux.large = false; vieux.tenueMs = null; vieux.attenduMs = null; vieux.duree = null;
      }
      if (meilleur < 0) {
        var x = { s: h.s, mesure: cfg.mesureDe ? cfg.mesureDe(h.s) : null, silence: silenceA(h.s), joue: h.etiquette || null };
        enTrop.push(x); frappes[id] = { k: -1, s: h.s, relachee: false };
        return { type: "trop", id: id, mesure: x.mesure, silence: x.silence };
      }
      var n = notes[meilleur], r = res[meilleur];
      se = seuilsDe(meilleur); d = ms(h.s - n.s);
      r.etat = "jouee"; r.sFrappe = h.s; r.ecartMs = d; r.seuils = se; r.large = false;
      r.classe = classe(d, se); r.sens = sens(d, se); r.precision = precision(d, se);
      if (mode === 2) { r.hauteur = jugeHauteur(n, h, cfg.exigerAlterations !== false); r.joue = h.etiquette || null; }
      frappes[id] = { k: meilleur, s: h.s, relachee: false };
      return { type: "note", id: id, i: n.i, k: meilleur, ecartMs: d, classe: r.classe, sens: r.sens, precision: r.precision,
               hauteur: r.hauteur, attendu: n.etiquette || null, joue: r.joue, remplace: remplace };
    }

    /** relâchement de la touche de la frappe `id` */
    function relache(id, s) { return fermeFrappe(id, s); }

    /** le temps passe : rend les notes qui viennent d'être manquées (fenêtre dépassée sans frappe) */
    function avance(s) {
      var perdues = [];
      while (base < N) {
        if (ms(s - notes[base].s) <= seuilsDe(base).fenetre) break;
        if (res[base].etat === "attente") { res[base].etat = "oubliee"; perdues.push({ i: notes[base].i, k: base }); }
        base++;
      }
      return perdues;
    }

    function termine(s) {
      var perdues = avance(Infinity);
      Object.keys(frappes).forEach(function (c) { if (!frappes[c].relachee) fermeFrappe(c, s); });
      return perdues;
    }
    function regleFacteur(f) { if (f > 0) facteur = f; }

    /**
     * Reprise après une pause : on rejoue à partir de la position S (début d'une mesure).
     * Tout ce qui a été jugé à partir de S est effacé ; ce qui précède est gardé.
     */
    function reculeA(S) {
      var k, lim = S - 1e-9;
      plancher = lim;                                       // ce qui précède la reprise ne peut plus changer
      Object.keys(frappes).forEach(function (c) {
        if (frappes[c].s >= lim) delete frappes[c];
        else if (!frappes[c].relachee) fermeFrappe(c, S);
      });
      for (k = 0; k < N; k++) {
        var r = res[k];
        if (notes[k].s >= lim) {
          r.etat = "attente"; r.sFrappe = null; r.ecartMs = null; r.classe = null; r.sens = null; r.precision = 0;
          r.seuils = null; r.hauteur = null; r.joue = null; r.tenueMs = null; r.attenduMs = null; r.duree = null; r.large = false;
        } else if (notes[k].s + notes[k].ds > S + 1e-9) { r.duree = null; }      // note coupée par la pause : durée non jugée
      }
      for (k = enTrop.length - 1; k >= 0; k--) if (enTrop[k].s >= lim) enTrop.splice(k, 1);
      base = 0; while (base < N && notes[base].s < lim) base++;
      for (k = 0; k < base; k++) if (res[k].etat === "attente") res[k].etat = "oubliee";
    }

    function resultats() {
      return { notes: res, enTrop: enTrop, synthese: synthese({ notes: notes, res: res, enTrop: enTrop, silences: cfg.silences || [], mode: mode, jugerDurees: !!cfg.jugerDurees }) };
    }
    return { frappe: frappe, relache: relache, avance: avance, termine: termine, regleFacteur: regleFacteur, reculeA: reculeA,
             resultats: resultats, seuilsDe: seuilsDe, etatDe: function (k) { return res[k]; } };
  }

  // ------------------------------------------------------------------
  // Synthèse finale
  // ------------------------------------------------------------------
  function arrondi(x) { return Math.round(x * 10) / 10; }

  function synthese(d) {
    var notes = d.notes, res = d.res, enTrop = d.enTrop, N = notes.length, mode = d.mode;
    var o = { mode: mode, notes: N, parfaits: 0, bons: 0, rates: 0, oubliees: 0, enTrop: enTrop.length, avance: 0, retard: 0,
              notesJustes: 0, notesFausses: 0, alterationsOubliees: 0, dureesJugees: 0, dureesFausses: 0, courtes: 0, longues: 0,
              ecartMoyenMs: 0, ecartAbsMoyenMs: 0 };
    var somme = 0, sEc = 0, sAbs = 0, nEc = 0, parMesure = {};
    function mes(m) { return parMesure[m] || (parMesure[m] = { mesure: m, notes: 0, total: 0, erreurs: 0, enTrop: 0 }); }
    res.forEach(function (r) {
      var v = 0, M = mes(r.mesure), faute = false;
      M.notes++;
      if (r.etat === "jouee") {
        o[r.classe === "parfait" ? "parfaits" : r.classe === "bon" ? "bons" : "rates"]++;
        if (r.sens === "avance") o.avance++; else if (r.sens === "retard") o.retard++;
        somme += r.precision;
        if (!r.large) { sEc += r.ecartMs; sAbs += Math.abs(r.ecartMs); nEc++; }      // une frappe lointaine ne fausse pas l'écart moyen
        v = r.precision; if (r.classe === "rate") faute = true;
        if (mode === 2) {
          if (r.hauteur === "juste") o.notesJustes++;
          else if (r.hauteur === "alteration") { o.alterationsOubliees++; v *= 0.75; faute = true; }
          else if (r.hauteur === "fausse") { o.notesFausses++; v *= 0.5; faute = true; }
        }
        if (r.duree) {
          o.dureesJugees++;
          if (r.duree === "courte") { o.courtes++; o.dureesFausses++; v *= 0.85; faute = true; }
          else if (r.duree === "longue") { o.longues++; o.dureesFausses++; v *= 0.85; faute = true; }
        }
      } else { o.oubliees++; faute = true; }
      M.total += v; if (faute) M.erreurs++;
    });
    enTrop.forEach(function (x) { if (x.mesure != null) { var M = mes(x.mesure); M.enTrop++; M.erreurs++; } });

    o.precisionRythme = N + o.enTrop > 0 ? arrondi(somme / (N + o.enTrop)) : 0;
    o.ecartMoyenMs = nEc ? arrondi(sEc / nEc) : 0;
    o.ecartAbsMoyenMs = nEc ? arrondi(sAbs / nEc) : 0;
    // « notes reconnues » : sur les notes qui ONT un nom (une note sans hauteur dans la partition n'est pas demandée)
    var nommees = 0; notes.forEach(function (n) { if (n.pc != null) nommees++; });
    o.notesNommees = nommees;
    o.pctNotes = mode === 2 && nommees ? arrondi(100 * o.notesJustes / nommees) : null;
    o.pctDurees = o.dureesJugees ? arrondi(100 * (1 - o.dureesFausses / o.dureesJugees)) : null;

    // silences : respecté = aucune frappe dedans, et la note d'avant n'a pas débordé
    var S = d.silences, respectes = 0;
    S.forEach(function (sil, j) {
      var ok = !enTrop.some(function (x) { return x.silence === j; });
      for (var k = 0; ok && k < N; k++) if (Math.abs(notes[k].s + notes[k].ds - sil.s) < 1e-6 && res[k].duree === "longue") ok = false;
      if (ok) respectes++;
    });
    o.silences = S.length; o.silencesRespectes = respectes;

    // score global
    var dur = o.pctDurees;
    if (mode === 2 && o.pctNotes != null) o.score = dur == null ? 0.6 * o.precisionRythme + 0.4 * o.pctNotes : 0.5 * o.precisionRythme + 0.35 * o.pctNotes + 0.15 * dur;
    else o.score = dur == null ? o.precisionRythme : 0.85 * o.precisionRythme + 0.15 * dur;
    o.score = Math.round(o.score);
    o.etoiles = o.score >= 92 ? 3 : o.score >= 80 ? 2 : o.score >= 60 ? 1 : 0;

    // mesures : score de chacune, puis les plus difficiles
    o.mesures = Object.keys(parMesure).map(function (k) {
      var M = parMesure[k], n = M.notes + M.enTrop;
      return { mesure: M.mesure, notes: M.notes, enTrop: M.enTrop, erreurs: M.erreurs, score: n ? Math.round(M.total / n) : 100 };
    }).sort(function (a, b) { return a.mesure - b.mesure; });
    o.difficiles = o.mesures.filter(function (M) { return M.score < 75 && (M.notes > 0 || M.enTrop > 0); })
      .sort(function (a, b) { return a.score - b.score || a.mesure - b.mesure; }).slice(0, 6);
    return o;
  }

  // ------------------------------------------------------------------
  // Phrases du retour immédiat (français simple)
  // ------------------------------------------------------------------
  function msTxt(e) { var v = Math.round(e); return (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v) + " ms"; }

  function phraseRythme(r) {
    if (r.classe === "parfait") return "Perfetto";
    if (r.classe === "bon") return r.sens === "avance" ? "Bene, un po' in anticipo" : r.sens === "retard" ? "Bene, un po' in ritardo" : "Bene";
    return r.sens === "avance" ? "Troppo presto" : "Troppo tardi";
  }
  /** r : résultat de juge.frappe() → { texte, ton : 'ok' | 'moyen' | 'mauvais' } */
  function phrase(r) {
    if (!r) return { texte: "", ton: "" };
    if (r.type === "trop") return { texte: r.liee ? "Nota legata: continua, non si ribatte" : r.silence >= 0 ? "Battito in più (durante una pausa)" : "Battito in più", ton: "mauvais" };
    if (r.type === "oubli") return { texte: "Nota saltata", ton: "mauvais" };
    if (r.type === "duree") {
      if (r.duree === "courte") return { texte: "Durata: troppo corta", ton: "moyen" };
      if (r.duree === "longue") return { texte: "Durata: troppo lunga", ton: "moyen" };
      return { texte: "", ton: "" };
    }
    var t = phraseRythme(r) + " (" + msTxt(r.ecartMs) + ")", ton = r.classe === "parfait" ? "ok" : r.classe === "bon" ? "moyen" : "mauvais";
    if (r.hauteur === "juste") t = (r.attendu || "") + " ✓ · " + t;
    else if (r.hauteur === "alteration") { t = "Alterazione dimenticata: atteso " + r.attendu + (r.joue ? ", suonato " + r.joue : "") + " · " + t; ton = "mauvais"; }
    else if (r.hauteur === "fausse") { t = "Nota sbagliata: atteso " + r.attendu + (r.joue ? ", suonato " + r.joue : "") + " · " + t; ton = "mauvais"; }
    return { texte: t, ton: ton };
  }

  /** les trois jugements d'une note, séparés : Hauteur / Durée / Rythme (pour le détail au clic) */
  function detail(r, mode) {
    var L = [];
    if (r.etat !== "jouee") return ["Nota saltata: nessun battito in questo punto."];
    if (mode === 2) L.push("Altezza: " + (r.hauteur === "juste" ? "corretta" : r.hauteur === "alteration" ? "nome giusto, ma ♯/♭ sbagliato" : r.hauteur === "fausse" ? "sbagliata" + (r.joue ? " (suonato " + r.joue + ")" : "") : "non giudicata"));
    if (r.duree) L.push("Durata: " + (r.duree === "juste" ? "corretta" : r.duree === "courte" ? "troppo corta" : "troppo lunga") +
                        " (tenuta " + Math.round(r.tenueMs) + " ms, scritta " + Math.round(r.attenduMs) + " ms)");
    L.push("Ritmo: " + (r.sens === "juste" ? "giusto" : r.sens === "avance" ? "in anticipo" : "in ritardo") + " (" + msTxt(r.ecartMs) + ", precisione " + Math.round(r.precision) + " %)");
    return L;
  }

  // ------------------------------------------------------------------
  // Calibrage de la latence : l'élève frappe en même temps que des clics
  // ------------------------------------------------------------------
  /**
   * SUIVI DU DÉCALAGE pendant le jeu. Le retard d'un appareil (son, écran, casque) existe DÈS LE DÉBUT et ne change pas ; un élève qui se
   * trompe, lui, prend du retard pendant quelques notes puis se rattrape. Donc : on apprend au départ (5 frappes régulières suffisent),
   * puis la valeur est FIGÉE (dix frappes, ou dès le départ si l'appareil a été réglé). Figée, elle ne bouge que si 12 frappes de suite,
   * sans aucune erreur entre elles, tombent toutes au même endroit, à plus de 50 ms : casque branché en cours de route.
   * Avant (29/12/2026), huit notes en retard suffisaient à la déplacer, et les notes JUSTES d'après devenaient rouges.
   * ajoute(ecartMs) : écart BRUT avec la note la plus proche ; erreur() : note oubliée ou frappe en trop ; valeur() : décalage à enlever (ms).
   */
  function suiviDecalage(dejaRegle) {
    var l = [], tous = [], b = 0, fige = !!dejaRegle, MAX = 160, DEBUT = 10, SUITE = 12, TOL = 45;
    function borneB(x) { return Math.max(-MAX, Math.min(MAX, x)); }
    return {
      ajoute: function (e) {
        tous.push(e); l.push(e); if (l.length > (fige ? SUITE : 9)) l.shift();
        var m = mediane(l), ec = l.map(function (x) { return Math.abs(x - m); }).sort(function (x, y) { return x - y; });
        if (fige) {
          if (l.length === SUITE && ec[SUITE - 1] <= TOL && Math.abs(borneB(m) - b) > 50) { b = borneB(m); l = []; }
          return b;
        }
        if (l.length >= 5 && ec[Math.floor(0.75 * (l.length - 1))] <= TOL && Math.abs(m - b) > 12) b = borneB(b + 0.6 * (m - b));
        if (tous.length >= DEBUT) { if (b && ec[Math.floor(0.75 * (l.length - 1))] <= TOL) b = borneB(m); fige = true; l = []; }
        return b;
      },
      erreur: function () { if (fige) l = []; },
      valeur: function () { return b; }, nombre: function () { return tous.length; },
      /** la valeur mérite-t-elle d'être gardée pour les prochaines fois ? Presque toutes les frappes de l'essai doivent être d'accord. */
      fiable: function () { return tous.length >= 12 && tous.filter(function (e) { return Math.abs(e - b) <= TOL; }).length >= 0.75 * tous.length; }
    };
  }

  function mediane(v) {
    if (!v.length) return 0;
    var t = v.slice().sort(function (a, b) { return a - b; }), m = t.length >> 1;
    return t.length % 2 ? t[m] : (t[m - 1] + t[m]) / 2;
  }
  /**
   * frappes, clics : heures en secondes (même horloge). Pour chaque clic, la frappe la plus proche (à moins de
   * `portee` s, 0,3 par défaut), chaque frappe ne servant qu'une fois.
   * → { n, medianeMs (> 0 : l'élève frappe APRÈS le clic), dispersionMs (écart médian autour de la médiane), ecarts }
   */
  function calibrage(frappes, clics, portee) {
    var P = portee == null ? 0.3 : portee, prises = {}, ecarts = [];
    clics.forEach(function (c) {
      var meilleur = -1, d = Infinity;
      frappes.forEach(function (f, i) { if (!prises[i] && Math.abs(f - c) < d) { d = Math.abs(f - c); meilleur = i; } });
      if (meilleur >= 0 && d <= P) { prises[meilleur] = 1; ecarts.push((frappes[meilleur] - c) * 1000); }
    });
    var med = mediane(ecarts);
    return { n: ecarts.length, medianeMs: Math.round(med), dispersionMs: Math.round(mediane(ecarts.map(function (e) { return Math.abs(e - med); }))), ecarts: ecarts };
  }

  RT.score = { suiviDecalage: suiviDecalage, NIVEAUX: NIVEAUX, mediane: mediane, calibrage: calibrage, seuils: seuils, precision: precision, classe: classe, sens: sens, jugeHauteur: jugeHauteur,
               jugeDuree: jugeDuree, juge: juge, synthese: synthese, phrase: phrase, detail: detail, msTxt: msTxt };
  if (typeof module !== "undefined" && module.exports) module.exports = RT.score;
})(typeof window !== "undefined" ? window : globalThis);
