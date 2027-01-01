// GÉNÉRÉ par traduction/traduire.cjs à partir de rythme/js/rt-suivi.js : ne pas modifier à la main.
/* ==========================================================================
   Rhythm Trainer — rt-suivi.js  (9/9 : suivi des résultats, conseil, théorie)
   Chaque essai terminé devient une petite fiche (date, exercice, score, vitesse,
   écarts…). Les fiches sont gardées sur l'appareil (localStorage) et, quand la
   page est servie avec une petite base en ligne (Cloudflare : balise
   <meta name="rt-api">), envoyées aussi là-bas sous un code tiré au hasard, ou dans le compte de l'élève
   (nom d'utilisateur et mot de passe, 30/12/2026) : chacun suit alors son parcours.
   À partir de ces fiches : tuiles, courbes, conseil du jour, fiches de théorie
   découvertes au fil des exercices.
   Partie 1 : calculs, sans navigateur (essais : tests/t_suivi.js).
   Partie 2 : garde et envoi.   Partie 3 : l'écran.
   ========================================================================== */
(function (root) {
  "use strict";
  var RT = root.RT = root.RT || {};
  var VERSION = "20261230a", MAX_LOCAL = 1500, REUSSI = 80, VITESSE_PLEINE = 95;
  var ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

  // ------------------------------------------------------------------
  // 1. Calculs
  // ------------------------------------------------------------------
  function z(v) { return (v < 10 ? "0" : "") + v; }
  /** jour du calendrier de l'appareil : « 2026-12-28 » */
  function jourDe(d) { d = d instanceof Date ? d : new Date(d); return isNaN(d) ? "" : d.getFullYear() + "-" + z(d.getMonth() + 1) + "-" + z(d.getDate()); }
  /** nombre de jours de a à b (« AAAA-MM-JJ ») */
  function joursEntre(a, b) {
    var A = String(a).split("-"), B = String(b).split("-");
    return Math.round((Date.UTC(+B[0], +B[1] - 1, +B[2]) - Date.UTC(+A[0], +A[1] - 1, +A[2])) / 86400000);
  }
  function jourCourt(j) { var p = String(j).split("-"); return p.length === 3 ? p[2] + "/" + p[1] : j; }
  function nb(v, min, max, dec) { v = +v; if (!isFinite(v)) return null; v = Math.max(min, Math.min(max, v)); var p = Math.pow(10, dec || 0); return Math.round(v * p) / p; }
  function txt(v, n) { return typeof v === "string" ? v.slice(0, n) : ""; }
  function hasard(n) {
    var o = [], c = root.crypto, i;
    if (c && c.getRandomValues) { var t = new Uint8Array(n); c.getRandomValues(t); for (i = 0; i < n; i++) o.push(t[i]); }
    else for (i = 0; i < n; i++) o.push(Math.floor(Math.random() * 256));
    return o;
  }
  function identifiant() { return hasard(8).map(function (b) { return (b < 16 ? "0" : "") + b.toString(16); }).join(""); }
  /** code de suivi : 20 signes tirés au hasard (100 bits), sans lettres ambiguës */
  function nouvelleCle() { return hasard(20).map(function (b) { return ALPHABET.charAt(b % 32); }).join(""); }
  function cleValide(c) { return typeof c === "string" && /^[A-HJ-NP-Z2-9]{20}$/.test(c); }
  function cleLisible(c) { return cleValide(c) ? c.replace(/(.{5})(?=.)/g, "$1-") : ""; }
  /** nom d'utilisateur : 3 à 24 signes, minuscules sans accent, chiffres, point, tiret (les majuscules tapées deviennent des minuscules) */
  function nomPropre(n) { return String(n == null ? "" : n).trim().toLowerCase(); }
  function nomValide(n) { return typeof n === "string" && /^[a-z0-9][a-z0-9._-]{2,23}$/.test(n); }
  var MSG_NOM = "Nome utente: da 3 a 24 caratteri, lettere senza accento, cifre, punto o trattino (niente spazi).";
  /** ce que l'élève a tapé ou collé → code, ou "" */
  function cleSaisie(t) { var c = String(t || "").toUpperCase().replace(/[^A-Z0-9]/g, ""); return cleValide(c) ? c : ""; }

  /** une fiche d'essai remise au propre (types, bornes) ; null si elle est inutilisable */
  function nettoie(e) {
    if (!e || typeof e !== "object" || !txt(e.x, 80) || !txt(e.u, 40)) return null;
    var d = new Date(e.d); if (isNaN(d)) return null;
    return { u: txt(e.u, 40), d: d.toISOString(), x: txt(e.x, 80), t: txt(e.t, 12), n: e.n == null ? null : nb(e.n, 0, 100000), ti: txt(e.ti, 60),
             m: e.m === 2 ? 2 : 1, e: txt(e.e, 12), s: nb(e.s, 0, 100), et: nb(e.et, 0, 3), p: nb(e.p, 0, 100, 1), pn: e.pn == null ? null : nb(e.pn, 0, 100, 1),
             bpm: nb(e.bpm, 1, 400), pct: nb(e.pct, 1, 400), niv: txt(e.niv, 12), c: e.c ? 1 : 0, pl: txt(e.pl, 40), nb: nb(e.nb, 0, 100000),
             pa: nb(e.pa, 0, 100000), bo: nb(e.bo, 0, 100000), ra: nb(e.ra, 0, 100000), ou: nb(e.ou, 0, 100000), tr: nb(e.tr, 0, 100000),
             ec: nb(e.ec, -2000, 2000, 1), ea: nb(e.ea, 0, 2000, 1), dif: txt(e.dif, 60), du: nb(e.du, 0, 36000), v: txt(e.v, 16) };
  }
  /**
   * La fiche d'un essai qui vient de finir.
   * o : { fiche, run : { mode, bpm, niveau, complet }, synthese, source, duree (s), bpmDepart, plage, mesuresDifficiles : [noms], date }
   */
  function essaiDe(o) {
    var y = o.synthese, f = o.fiche, run = o.run;
    return nettoie({ u: identifiant(), d: (o.date || new Date()).toISOString(), x: f.id, t: f.type, n: f.num, ti: f.type === "import" ? f.titre : "",
      m: run.mode, e: o.source || "", s: y.score, et: y.etoiles, p: y.precisionRythme, pn: y.pctNotes, bpm: run.bpm,
      pct: o.bpmDepart > 0 ? Math.round(100 * run.bpm / o.bpmDepart) : 100, niv: run.niveau && run.niveau.cle, c: run.complet ? 1 : 0, pl: o.plage || "",
      nb: y.notes, pa: y.parfaits, bo: y.bons, ra: y.rates, ou: y.oubliees, tr: y.enTrop, ec: y.ecartMoyenMs, ea: y.ecartAbsMoyenMs,
      dif: (o.mesuresDifficiles || []).join(","), du: o.duree, v: VERSION });
  }
  function tries(essais) { return essais.slice().sort(function (a, b) { return a.d < b.d ? -1 : a.d > b.d ? 1 : 0; }); }

  /** par exercice : nombre d'essais, meilleur score sur l'exercice entier, réussi ou non. Réussi = 80 au moins, en entier, à pleine vitesse. */
  function parExercice(essais) {
    var o = {};
    tries(essais).forEach(function (e) {
      var X = o[e.x] || (o[e.x] = { id: e.x, n: 0, complets: 0, meilleur: null, meilleurPct: 0, reussi: false, reussiLe: "", lent: 0, dernier: null, mode2: 0 });
      X.n++; X.dernier = e; if (e.m === 2) X.mode2++;
      if (!e.c) return;
      X.complets++;
      if (X.meilleur == null || e.s > X.meilleur) { X.meilleur = e.s; X.meilleurPct = e.pct; }
      if (e.s >= REUSSI && e.pct >= VITESSE_PLEINE) { if (!X.reussi) { X.reussi = true; X.reussiLe = jourDe(e.d); } }
      else if (e.s >= REUSSI) X.lent = Math.max(X.lent, e.pct);
    });
    return o;
  }
  /** par jour : [{ jour, n, moyenne, meilleur, minutes }], du plus ancien au plus récent */
  function parJour(essais) {
    var o = {}, ordre = [];
    tries(essais).forEach(function (e) {
      var j = jourDe(e.d), J = o[j];
      if (!J) { J = o[j] = { jour: j, n: 0, somme: 0, meilleur: 0, secondes: 0 }; ordre.push(j); }
      J.n++; J.somme += e.s; J.meilleur = Math.max(J.meilleur, e.s); J.secondes += e.du || 0;
    });
    return ordre.sort().map(function (j) { var J = o[j]; return { jour: j, n: J.n, moyenne: Math.round(J.somme / J.n), meilleur: J.meilleur, minutes: Math.round(J.secondes / 60) }; });
  }
  /** jours de pratique de suite, en comptant aujourd'hui (ou hier, si rien n'a encore été joué aujourd'hui) */
  function serie(essais, auj) {
    var jours = {}, a = jourDe(auj || new Date()), n = 0;
    essais.forEach(function (e) { jours[jourDe(e.d)] = 1; });
    var d = new Date(a + "T12:00:00");
    if (!jours[a]) d.setDate(d.getDate() - 1);
    while (jours[jourDe(d)]) { n++; d.setDate(d.getDate() - 1); }
    return n;
  }
  function moyenne(l) { return l.length ? l.reduce(function (a, b) { return a + b; }, 0) / l.length : null; }

  /** les chiffres des tuiles */
  function resume(essais, catalogue, auj) {
    var E = tries(essais), a = jourDe(auj || new Date()), X = parExercice(E);
    var sem = E.filter(function (e) { var k = joursEntre(jourDe(e.d), a); return k >= 0 && k < 7; });
    var ids = {}; (catalogue || []).forEach(function (c) { ids[c.id] = 1; });
    var reussis = Object.keys(X).filter(function (id) { return X[id].reussi && (!catalogue || ids[id]); }).length;
    var juges = E.filter(function (e) { return e.pa + e.bo + e.ra >= 4 && e.ea != null; });
    var r10 = juges.slice(-10).map(function (e) { return e.ea; }), p10 = juges.slice(-20, -10).map(function (e) { return e.ea; });
    return { essais: E.length, serie: serie(E, auj), dernierJour: E.length ? jourDe(E[E.length - 1].d) : "", depuis: E.length ? joursEntre(jourDe(E[E.length - 1].d), a) : null,
             semaine: sem.length, minutesSemaine: Math.round(sem.reduce(function (s, e) { return s + (e.du || 0); }, 0) / 60),
             reussis: reussis, total: catalogue ? catalogue.length : null,
             ecart: r10.length >= 3 ? Math.round(moyenne(r10)) : null, ecartAvant: p10.length >= 5 ? Math.round(moyenne(p10)) : null };
  }

  function nomExo(c) { return !c ? "questo esercizio" : c.type === "livre" ? "l'esercizio n° " + c.num : "« " + c.titre + " »"; }
  function auExo(c) { return !c ? "a questo esercizio" : c.type === "livre" ? "all'esercizio n° " + c.num : "a « " + c.titre + " »"; }
  function duExo(c) { return !c ? "di questo esercizio" : c.type === "livre" ? "dell'esercizio n° " + c.num : "di « " + c.titre + " »"; }
  /**
   * Le conseil du jour, par règles simples (aucune intelligence artificielle).
   * catalogue : exercices dans l'ordre du travail [{ id, type, num, titre, sujet }]
   * → { titre, texte, exo : id à ouvrir | null, pct : vitesse conseillée en % | null, plus : [phrases] }
   */
  function conseil(essais, catalogue, auj) {
    var E = tries(essais), C = catalogue || [], parId = {}, plus = [];
    C.forEach(function (c) { parId[c.id] = c; });
    if (!E.length) {
      return { titre: "Per cominciare", exo: C.length ? C[0].id : null, pct: 75, plus: [],
               texte: "Apri " + nomExo(C[0]) + ", ascoltalo una volta («Ascolta»), poi suonalo lentamente. I tuoi risultati e i tuoi progressi appariranno qui." };
    }
    var X = parExercice(E), a = jourDe(auj || new Date()), der = E[E.length - 1], S = X[der.x], fiche = parId[der.x], r = { titre: "", texte: "", exo: der.x, pct: null, plus: plus };
    var surLui = E.filter(function (e) { return e.x === der.x; }), trois = surLui.slice(-3), m3 = Math.round(moyenne(trois.map(function (e) { return e.s; })));
    var dif = der.dif ? der.dif.split(",").slice(0, 3) : [];
    function suivant() {
      var k = C.indexOf(fiche), i;
      for (i = k + 1; i < C.length; i++) if (C[i].type === (fiche ? fiche.type : C[i].type) && !(X[C[i].id] && X[C[i].id].reussi)) return C[i];
      for (i = 0; i < C.length; i++) if (!(X[C[i].id] && X[C[i].id].reussi)) return C[i];
      return null;
    }
    if (S.reussi) {
      var s = suivant();
      if (s) { r.titre = "Esercizio successivo"; r.exo = s.id; r.texte = "Bravo: " + nomExo(fiche) + " è riuscito (punteggio migliore " + S.meilleur + "). Passa " + auExo(s) + (s.sujet ? ": " + s.sujet + "." : "."); }
      else { r.titre = "Tutto riuscito"; r.exo = null; r.texte = "Tutti gli esercizi dell'elenco sono riusciti. Porta la tolleranza su «Severa», o apri uno spartito tuo."; }
    } else if (S.lent) {
      r.titre = "Aumenta la velocità"; r.pct = S.lent < 70 ? 75 : 100;
      r.texte = "Riuscito al " + S.lent + " % della velocità. Rifai " + nomExo(fiche) + " al " + r.pct + " %: sarà convalidato a piena velocità.";
    } else if (!S.complets) {
      r.titre = "Suonalo per intero";
      r.texte = "Hai lavorato su alcune battute " + duExo(fiche) + ". Ora suonalo dall'inizio alla fine: servono " + REUSSI + " sull'esercizio intero per riuscirlo.";
    } else if (m3 < 60) {
      r.titre = "Più lentamente"; r.pct = der.pct > 80 ? 75 : der.pct > 55 ? 50 : null;
      r.texte = "Le ultime prove per " + nomExo(fiche) + " sono difficili (media " + m3 + ")." + (r.pct ? " Rallenta al " + r.pct + " %." : " Resta a questa velocità.") +
                (dif.length ? " Travaille d'abord " + (dif.length > 1 ? "le battute " : "la battuta ") + dif.join(", ") + ", con «Rifai le battute difficili»." : "");
    } else {
      r.titre = "Ci sei quasi";
      r.texte = "Media " + m3 + " per " + nomExo(fiche) + ": servono " + REUSSI + " per riuscirlo." +
                (dif.length ? " Rifai " + (dif.length > 1 ? "le battute " : "la battuta ") + dif.join(", ") + ", poi l'esercizio intero." : " Ancora una prova per intero, ben regolare.");
    }
    // remarques en plus, au plus deux
    var juges = E.filter(function (e) { return e.pa + e.bo + e.ra >= 6 && e.ec != null; }).slice(-5);
    if (juges.length >= 3) {
      var biais = Math.round(moyenne(juges.map(function (e) { return e.ec; })));
      if (biais >= 25) plus.push("In media batti " + biais + " ms troppo tardi: anticipa un po', o rifai la regolazione del dispositivo (Impostazioni, «Misura»).");
      else if (biais <= -25) plus.push("In media batti " + (-biais) + " ms troppo presto: lascia venire il tempo, respira.");
    }
    var rec = E.slice(-3), notes = rec.reduce(function (s, e) { return s + (e.nb || 0); }, 0);
    if (notes >= 12) {
      if (rec.reduce(function (s, e) { return s + (e.ou || 0); }, 0) / notes >= 0.15) plus.push("Molte note saltate: ascolta prima l'esercizio («Ascolta») seguendo lo spartito con il dito.");
      else if (rec.reduce(function (s, e) { return s + (e.tr || 0); }, 0) / notes >= 0.15) plus.push("Dei battiti in più: pensa alle pause e alle note tenute.");
    }
    var vieux = null;
    Object.keys(X).forEach(function (id) {
      var x = X[id]; if (!x.reussi || !parId[id] || id === r.exo) return;
      var k = joursEntre(jourDe(x.dernier.d), a);
      if (k >= 7 && (!vieux || k > vieux.k)) vieux = { id: id, k: k };
    });
    if (vieux) { plus.push("Ripasso: rifai " + nomExo(parId[vieux.id]) + ", non suonato da " + vieux.k + " giorni."); r.revision = vieux.id; }
    var depuis = joursEntre(jourDe(der.d), a), ser = serie(E, auj);
    if (depuis >= 3) plus.unshift("L'ultima prova risale a " + depuis + " giorni fa. Riprendi con cinque minuti su un esercizio già riuscito.");
    else if (ser >= 3) plus.push(ser + " giorni di fila: continua così!");
    if (!E.some(function (e) { return e.m === 2; }) && Object.keys(X).filter(function (id) { return X[id].reussi; }).length >= 3 && C.some(function (c) { return c.type === "gamme"; }))
      plus.push("Prova anche «Ritmo + note» con una scala: nominare le note a tempo è il vero solfeggio.");
    r.plus = plus.slice(0, 2);
    return r;
  }

  /**
   * Les fiches de théorie, avec leur état : ouverte (découverte) ou à venir.
   * Découverte : fiche de base, ou sujet d'un exercice déjà joué, ou sujet de l'exercice conseillé.
   * → [{ fiche, ouverte, lue, des : "à partir du n° 20" }], et la fiche à mettre en avant (celle du conseil, sinon la plus récente non lue)
   */
  function theorie(fiches, essais, catalogue, exoConseille, lues) {
    var joues = {}, vus = lues || {}, mode2 = essais.some(function (e) { return e.m === 2; });
    essais.forEach(function (e) { joues[e.x] = 1; });
    function touche(f, c) {
      if (!f.mots || !c) return false;
      // le sujet d'un exercice est une liste (« doubles croches, liaisons ») : on compare élément par élément (« croches » ≠ « doubles croches »)
      var sujets = String(c.sujet || "").toLowerCase().split(/\s*,\s*/), ch = c.chiffrage || "";
      return f.mots.some(function (m) { m = m.toLowerCase(); return m.indexOf("/") > 0 ? ch === m : sujets.some(function (x) { return x === m || x.indexOf(m + " ") === 0; }); });
    }
    var liste = (fiches || []).map(function (f) {
      var premier = null, ouverte = !!f.base || (f.mode2 && mode2 && !f.mots && !f.livreComplet) ||
                                    (!!f.livreComplet && essais.some(function (e) { return e.m === 2 && e.t === "livre"; }));
      (catalogue || []).forEach(function (c) {
        if (!touche(f, c)) return;
        if (!premier) premier = c;
        if (joues[c.id] || c.id === exoConseille) ouverte = ouverte || !f.mode2 || mode2;
      });
      return { fiche: f, ouverte: ouverte, lue: !!vus[f.id], des: premier ? (premier.type === "livre" ? "a partire dal n° " + premier.num : "con « " + premier.titre + " »")
                     : f.livreComplet ? "con «Ritmo + note» su un esercizio del libro" : f.mode2 ? "con la modalità «Ritmo + note»" : "" };
    });
    var enAvant = null, cons = null;
    (catalogue || []).forEach(function (c) { if (c.id === exoConseille) cons = c; });
    liste.forEach(function (x) { if (x.ouverte && !x.fiche.base && touche(x.fiche, cons) && (!enAvant || !x.lue)) enAvant = enAvant && !enAvant.lue ? enAvant : x; });
    if (!enAvant) liste.forEach(function (x) { if (x.ouverte && !x.lue && !enAvant) enAvant = x; });
    return { liste: liste, enAvant: enAvant, ouvertes: liste.filter(function (x) { return x.ouverte; }).length };
  }

  /** points des deux courbes : les derniers essais (score de chacun) et le nombre d'exercices réussis, jour après jour */
  function courbes(essais, n) {
    var E = tries(essais), der = E.slice(-(n || 30)), X = {}, cumul = [], parJ = {};
    E.forEach(function (e) {
      if (!e.c || e.s < REUSSI || e.pct < VITESSE_PLEINE || X[e.x]) return;
      X[e.x] = 1; var j = jourDe(e.d); parJ[j] = (parJ[j] || 0) + 1;
    });
    var total = 0;
    parJour(E).forEach(function (J) { total += parJ[J.jour] || 0; cumul.push({ jour: J.jour, reussis: total, essais: J.n }); });
    return { scores: der.map(function (e, k) { return { k: E.length - der.length + k + 1, score: e.s, jour: jourDe(e.d), exo: e.x, type: e.t, num: e.n, titre: e.ti, pct: e.pct, complet: !!e.c, mode: e.m }; }),
             reussis: cumul };
  }

  // ------------------------------------------------------------------
  // 2. Garde sur l'appareil et envoi vers la base en ligne
  // ------------------------------------------------------------------
  /**
   * opts : { stockage (getItem / setItem), api : adresse de l'API (« /api ») ou "" , fetch }
   * Rien n'est envoyé si api est vide : tout reste sur l'appareil.
   */
  function cree(opts) {
    opts = opts || {};
    var S = opts.stockage || null, api = opts.api || "", va = opts.fetch || (root.fetch ? root.fetch.bind(root) : null);
    var etat = { v: 1, cle: "", essais: [], aEnvoyer: [], apres: 0, lues: {}, votes: {}, compte: null }, enCours = null, dernierEnvoi = { ok: null, quand: 0, erreur: "" }, ecoute = [];
    var avis = "";                                            // ce que l'écran doit dire du compte (session finie…)
    /** remplit l'état à partir de ce qui est gardé (rt.suivi, ou le profil de l'appareil mis de côté pendant qu'un compte est ouvert) */
    function remplit(o) {
      etat.cle = cleValide(o.cle) ? o.cle : ""; etat.apres = +o.apres || 0;
      etat.essais = (Array.isArray(o.essais) ? o.essais : []).map(nettoie).filter(Boolean);
      var la = {}; etat.essais.forEach(function (e) { la[e.u] = 1; });
      etat.aEnvoyer = (Array.isArray(o.aEnvoyer) ? o.aEnvoyer : []).filter(function (u) { return la[u]; });
      etat.lues = o.lues && typeof o.lues === "object" ? o.lues : {}; etat.votes = o.votes && typeof o.votes === "object" ? o.votes : {};
      var c = o.compte;
      etat.compte = c && typeof c === "object" && nomValide(c.nom) && /^[0-9a-f]{64}$/.test(c.jeton) ? { nom: c.nom, jeton: c.jeton, admin: !!c.admin } : null;
    }
    function charge() {
      try {
        var b = S && S.getItem("rt.suivi"), o = b ? JSON.parse(b) : null;
        if (o && typeof o === "object") remplit(o);
      } catch (e) { /* données illisibles : on repart de zéro */ }
      if (!etat.cle) { etat.cle = nouvelleCle(); garde(); }
    }
    function garde() {
      if (!S) return false;
      try { S.setItem("rt.suivi", JSON.stringify(etat)); return true; }
      catch (e) {                                             // plus de place : on enlève les plus anciens essais déjà envoyés
        etat.essais = etat.essais.slice(-Math.floor(etat.essais.length / 2));
        try { S.setItem("rt.suivi", JSON.stringify(etat)); return true; } catch (e2) { return false; }
      }
    }
    function previent() { ecoute.forEach(function (f) { try { f(); } catch (e) { /* un écran en panne ne bloque pas la garde */ } }); }
    function ajoute(e) {
      e = nettoie(e); if (!e) return null;
      if (etat.essais.some(function (x) { return x.u === e.u; })) return e;
      etat.essais.push(e); etat.aEnvoyer.push(e.u);
      if (etat.essais.length > MAX_LOCAL) etat.essais = etat.essais.slice(-MAX_LOCAL);
      garde(); previent(); synchronise();
      return e;
    }
    function json(r) { return r.json().then(function (o) { if (!r.ok) throw new Error(o && o.error ? o.error : "errore " + r.status); return o; }); }
    /** envoie ce qui attend, puis lit ce que la base a reçu d'un autre appareil qui porte le même code */
    function synchronise() {
      if (!api || !va) return Promise.resolve(false);
      if (enCours) return enCours;
      var lot = etat.aEnvoyer.slice(0, 40), parU = {};
      etat.essais.forEach(function (e) { parU[e.u] = e; });
      var corps = lot.map(function (u) { return parU[u]; }).filter(Boolean);
      var pour = etat.cle;                                    // si l'élève change de compte pendant l'échange, la réponse n'est plus pour lui
      var p = corps.length ? va(api + "/essais", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ cle: etat.cle, essais: corps }) }).then(json)
                           : Promise.resolve(null);
      enCours = p.then(function () {
        if (pour !== etat.cle) throw new Error("profilo cambiato");
        etat.aEnvoyer = etat.aEnvoyer.filter(function (u) { return lot.indexOf(u) < 0; });
        return va(api + "/essais?cle=" + etat.cle + "&apres=" + etat.apres, { cache: "no-store" }).then(json);
      }).then(function (o) {
        if (pour !== etat.cle) throw new Error("profilo cambiato");
        var la = {}, neufs = 0;
        etat.essais.forEach(function (e) { la[e.u] = 1; });
        (o.essais || []).forEach(function (e) { e = nettoie(e); if (e && !la[e.u]) { etat.essais.push(e); la[e.u] = 1; neufs++; } });
        if (o.dernier > etat.apres) etat.apres = o.dernier;
        etat.essais = tries(etat.essais).slice(-MAX_LOCAL);
        dernierEnvoi = { ok: true, quand: Date.now(), erreur: "" };
        garde(); enCours = null; previent();
        if (etat.aEnvoyer.length || o.reste) return synchronise();          // il en reste à envoyer ou à lire
        return true;
      }).catch(function (e) {
        enCours = null;
        if (pour !== etat.cle) return synchronise();          // l'échange concernait l'ancien profil : on recommence pour le nouveau
        dernierEnvoi = { ok: false, quand: Date.now(), erreur: String(e && e.message ? e.message : e).slice(0, 120) };
        previent();
        return false;
      });
      return enCours;
    }
    /** prendre le code d'un autre appareil : les essais de celui-ci partent sous ce code, ceux de l'autre arrivent */
    function regleCle(c) {
      c = cleSaisie(c); if (!c || etat.compte) return false;  // avec un compte, c'est lui qui porte le code
      if (c !== etat.cle) { etat.cle = c; etat.apres = 0; etat.aEnvoyer = etat.essais.map(function (e) { return e.u; }); garde(); previent(); synchronise(); }
      return true;
    }
    function message(texte) {
      texte = String(texte || "").trim().slice(0, 1000);
      if (!texte) return Promise.resolve(false);
      if (!api || !va) return Promise.resolve(false);
      return va(api + "/messages", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ cle: etat.cle, texte: texte }) }).then(json)
        .then(function () { return true; }, function () { return false; });
    }
    // ---------------------------------------------------------- comptes (nom d'utilisateur + mot de passe)
    /**
     * Le mot de passe ne quitte jamais l'appareil : la page en tire une « preuve » (PBKDF2-SHA256, 150 000 tours, sel = le nom)
     * et n'envoie que cette preuve. opts.derive : la même chose, pour les essais sans navigateur.
     */
    var derive = opts.derive || function (nom, mdp) {
      var c = root.crypto, E = root.TextEncoder;
      if (!c || !c.subtle || !E) return Promise.reject(new Error("navigateur"));
      var enc = new E();
      return c.subtle.importKey("raw", enc.encode(mdp), "PBKDF2", false, ["deriveBits"])
        .then(function (k) { return c.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: enc.encode("marof-rythme:" + nom), iterations: 150000 }, k, 256); })
        .then(function (b) { return Array.prototype.map.call(new Uint8Array(b), function (x) { return (x < 16 ? "0" : "") + x.toString(16); }).join(""); });
    };
    function appel(chemin, corps, avecJeton) {
      if (!api || !va) return Promise.reject(new Error("offline"));
      var o = { method: corps ? "POST" : "GET", headers: {}, cache: "no-store" };
      if (corps) { o.headers["Content-Type"] = "application/json"; o.body = JSON.stringify(corps); }
      if (avecJeton && etat.compte) o.headers.Authorization = "Bearer " + etat.compte.jeton;
      return va(api + chemin, o).then(function (r) {
        return r.json().then(function (j) { return { ok: r.ok, statut: r.status, o: j || {} }; }, function () { return { ok: false, statut: r.status, o: {} }; });
      });
    }
    /** la phrase à montrer à l'élève pour une réponse du serveur qui n'est pas un succès */
    function phrase(r) {
      var c = r && r.o && r.o.code;
      if (c === "pris") return "Questo nome è già preso: scegline un altro (o accedi, se è il tuo).";
      if (c === "reserve") return "Questo nome è riservato: scegline un altro.";
      if (c === "nom") return MSG_NOM;
      if (c === "ferme") return "Le iscrizioni sono chiuse per il momento.";
      if (c === "session") return "La tua sessione è scaduta: accedi di nuovo.";
      if (r && r.statut === 401) return "Nome o password non corretti.";
      if (r && r.statut === 403) return "Riservato all'amministratore.";
      if (r && r.statut === 429) return "Troppi tentativi oggi: riprova domani.";
      return "Il server non ha risposto come previsto. Riprova più tardi.";
    }
    function panne(e) { return { ok: false, message: e && e.message === "navigateur" ? "Questo browser non sa proteggere una password: prova con un browser aggiornato." : "Nessuna risposta: controlla Internet, poi riprova." }; }
    function controle(nom, mdp) {
      if (!api || !va) return "Gli account funzionano solo nella versione online.";
      if (!nomValide(nom)) return MSG_NOM;
      if (typeof mdp !== "string" || mdp.length < 6 || mdp.length > 72) return "Password: almeno 6 caratteri (72 al massimo).";
      return "";
    }
    /** ouvre le profil du compte que le serveur vient de rendre : { nom, cle, admin, jeton } */
    function prend(r) {
      var c = { nom: r.nom, jeton: r.jeton, admin: !!r.admin };
      if (r.cle === etat.cle) etat.compte = c;                // l'appareil porte déjà le code de ce compte : ses essais sont les siens
      else {
        // les essais faits sans compte sur cet appareil sont mis de côté ; on les retrouve à la déconnexion
        if (!etat.compte && S) { try { S.setItem("rt.suivi.appareil", JSON.stringify(etat)); } catch (e) { /* plus de place : tant pis */ } }
        etat = { v: 1, cle: r.cle, essais: [], aEnvoyer: [], apres: 0, lues: etat.lues, votes: etat.votes, compte: c };
      }
      avis = ""; garde(); previent();
      return synchronise().then(function () { return { ok: true, nom: c.nom, admin: c.admin }; });
    }
    /** revient au profil de l'appareil (celui d'avant la connexion, ou un profil neuf) */
    function quitte(pourquoi) {
      var o = null, lues = etat.lues, votes = etat.votes;
      try { var b = S && S.getItem("rt.suivi.appareil"); o = b ? JSON.parse(b) : null; } catch (e) { o = null; }
      etat = { v: 1, cle: "", essais: [], aEnvoyer: [], apres: 0, lues: lues, votes: votes, compte: null };
      if (o && typeof o === "object" && cleValide(o.cle)) { remplit(o); etat.compte = null; etat.lues = lues; etat.votes = votes; }
      if (!etat.cle) etat.cle = nouvelleCle();
      try { if (S && S.removeItem) S.removeItem("rt.suivi.appareil"); } catch (e2) { /* rien à enlever */ }
      avis = pourquoi || ""; garde(); previent(); synchronise();
    }
    function creeCompte(nom, mdp) {
      nom = nomPropre(nom);
      var m = controle(nom, mdp); if (m) return Promise.resolve({ ok: false, message: m });
      if (etat.compte) return Promise.resolve({ ok: false, message: "Prima esci dall'account." });
      return derive(nom, mdp).then(function (p) { return appel("/compte/creer", { nom: nom, preuve: p, cle: etat.cle }); })
        .then(function (r) { return r.ok && r.o.jeton ? prend(r.o) : { ok: false, message: phrase(r) }; }, panne);
    }
    function entre(nom, mdp) {
      nom = nomPropre(nom);
      if (!api || !va) return Promise.resolve({ ok: false, message: controle(nom, mdp) });
      if (!nomValide(nom) || typeof mdp !== "string" || !mdp) return Promise.resolve({ ok: false, message: "Nome o password non corretti." });
      if (etat.compte) return Promise.resolve({ ok: false, message: "Prima esci dall'account." });
      return derive(nom, mdp).then(function (p) { return appel("/compte/entrer", { nom: nom, preuve: p }); })
        .then(function (r) { return r.ok && r.o.jeton ? prend(r.o) : { ok: false, message: phrase(r) }; }, panne);
    }
    /** se déconnecter : d'abord envoyer ce qui attend (sinon ces essais seraient perdus), puis fermer la session */
    function sort() {
      if (!etat.compte) return Promise.resolve({ ok: true });
      return synchronise().then(function () {
        if (etat.aEnvoyer.length) return { ok: false, message: etat.aEnvoyer.length + " risultato/i non ancora inviato/i: ricollega Internet prima di uscire, altrimenti andrebbero persi." };
        return appel("/compte/sortir", {}, true).then(function () {}, function () {}).then(function () { quitte(""); return { ok: true }; });
      });
    }
    /** à l'ouverture de la page : la session tient-elle encore ? (finie ou mot de passe changé ailleurs → retour au profil de l'appareil) */
    function verifie() {
      if (!etat.compte || !api || !va) return Promise.resolve(null);
      var jeton = etat.compte.jeton;
      return appel("/compte/moi", null, true).then(function (r) {
        if (!etat.compte || etat.compte.jeton !== jeton) return null;
        if (r.ok) { if (etat.compte.admin !== !!r.o.admin) { etat.compte.admin = !!r.o.admin; garde(); previent(); } return true; }
        if (r.statut !== 401) return null;
        return synchronise().then(function () { quitte("La tua sessione è scaduta: accedi di nuovo per ritrovare il tuo percorso."); return false; });
      }, function () { return null; });
    }
    function changeMdp(ancien, nouveau) {
      if (!etat.compte) return Promise.resolve({ ok: false, message: "Connecte-toi d'abord." });
      var nom = etat.compte.nom, m = controle(nom, nouveau); if (m) return Promise.resolve({ ok: false, message: m });
      return Promise.all([derive(nom, String(ancien || "")), derive(nom, nouveau)])
        .then(function (p) { return appel("/compte/mdp", { ancienne: p[0], nouvelle: p[1] }, true); })
        .then(function (r) { return r.ok ? { ok: true } : { ok: false, message: r.statut === 401 && !(r.o && r.o.code) ? "La vecchia password non è quella giusta." : phrase(r) }; }, panne);
    }
    // l'administrateur : les élèves, leurs essais, un nouveau mot de passe pour qui a oublié le sien
    function eleves() { return appel("/admin/eleves", null, true).then(function (r) { return r.ok ? { ok: true, eleves: r.o.eleves || [], appareils: r.o.appareils || [] } : { ok: false, message: phrase(r) }; }, panne); }
    function essaisDe(ref) {
      var q = ref && ref.compte ? "compte=" + encodeURIComponent(ref.compte) : "appareil=" + encodeURIComponent(ref && ref.appareil || "");
      return appel("/admin/essais?" + q, null, true).then(function (r) { return r.ok ? { ok: true, essais: (r.o.essais || []).map(nettoie).filter(Boolean) } : { ok: false, message: phrase(r) }; }, panne);
    }
    function donneMdp(nom, mdp) {
      nom = nomPropre(nom);
      var m = controle(nom, mdp); if (m) return Promise.resolve({ ok: false, message: m });
      return derive(nom, mdp).then(function (p) { return appel("/admin/mdp", { nom: nom, preuve: p }, true); })
        .then(function (r) { return r.ok ? { ok: true } : { ok: false, message: phrase(r) }; }, panne);
    }
    function marqueLue(id) { if (!etat.lues[id]) { etat.lues[id] = 1; garde(); } }
    function vote(id) { if (etat.votes[id]) return Promise.resolve(false); etat.votes[id] = 1; garde(); return message("vote : " + id); }
    charge();
    return { essais: function () { return etat.essais.slice(); }, ajoute: ajoute, synchronise: synchronise, cle: function () { return etat.cle; }, regleCle: regleCle,
             enLigne: function () { return !!api; }, attente: function () { return etat.aEnvoyer.length; }, envoi: function () { return dernierEnvoi; },
             message: message, lues: function () { return etat.lues; }, marqueLue: marqueLue, votes: function () { return etat.votes; }, vote: vote,
             surChangement: function (f) { ecoute.push(f); },
             compte: function () { return etat.compte ? { nom: etat.compte.nom, admin: etat.compte.admin } : null; }, avis: function () { return avis; },
             creeCompte: creeCompte, entre: entre, sort: sort, verifie: verifie, changeMdp: changeMdp, eleves: eleves, essaisDe: essaisDe, donneMdp: donneMdp };
  }

  RT.suivi = { VERSION: VERSION, REUSSI: REUSSI, jourDe: jourDe, joursEntre: joursEntre, nettoie: nettoie, essaiDe: essaiDe, parExercice: parExercice, parJour: parJour,
               serie: serie, resume: resume, conseil: conseil, theorie: theorie, courbes: courbes, nouvelleCle: nouvelleCle, cleValide: cleValide, cleLisible: cleLisible,
               cleSaisie: cleSaisie, cree: cree, nomPropre: nomPropre, nomValide: nomValide };
  if (typeof module !== "undefined" && module.exports) module.exports = RT.suivi;

  // ------------------------------------------------------------------
  // 3. L'écran
  // ------------------------------------------------------------------
  var doc = root.document;
  if (!doc || !doc.getElementById || !doc.getElementById("rtSuivi")) return;
  function $(id) { return doc.getElementById(id); }
  function el(nom, attrs, contenu) {
    var e = doc.createElement(nom), k;
    if (attrs) for (k in attrs) if (attrs[k] != null && attrs[k] !== false) e.setAttribute(k, attrs[k] === true ? "" : attrs[k]);
    if (contenu != null) (Array.isArray(contenu) ? contenu : [contenu]).forEach(function (c) { if (c != null) e.appendChild(typeof c === "string" ? doc.createTextNode(c) : c); });
    return e;
  }
  function vide(e) { while (e.firstChild) e.removeChild(e.firstChild); }
  var NS = "http://www.w3.org/2000/svg";
  function svg(nom, attrs) { var e = doc.createElementNS(NS, nom), k; for (k in attrs) e.setAttribute(k, attrs[k]); return e; }

  var A = null;        // ce que l'application prête : { magasin, ouvre, reglePct, sons, horloge, etat }
  var G = null;        // garde des essais
  var catalogue = [];

  function construitCatalogue() {
    var L = A.magasin.livre().slice().sort(function (a, b) { return a.num - b.num; });
    catalogue = L.concat(A.magasin.gammes());
  }
  function nomDe(id) {
    for (var i = 0; i < catalogue.length; i++) if (catalogue[i].id === id) return catalogue[i].type === "livre" ? "n° " + catalogue[i].num : catalogue[i].titre;
    var I = A.magasin.imports();
    for (i = 0; i < I.length; i++) if (I[i].id === id) return I[i].titre;
    return "";
  }
  /** nom d'un essai sur la courbe : celui de l'exercice s'il est connu ici, sinon ce que la fiche de l'essai en dit (essai fait sur un autre appareil) */
  function nomEssai(p) { return nomDe(p.exo) || p.titre || (p.type === "livre" && p.num != null ? "n° " + p.num : "uno spartito"); }
  function quandTxt(k) { return k == null ? "" : k <= 0 ? "oggi" : k === 1 ? "ieri" : k + " giorni fa"; }

  // ---------------------------------------------------------------- conseil et tuiles
  function dessineConseil(E) {
    var c = conseil(E, catalogue, new Date()), B = $("rtConseil");
    vide(B);
    B.appendChild(el("p", { class: "rt-conseil-titre" }, c.titre));
    B.appendChild(el("p", { class: "rt-conseil-texte" }, c.texte));
    c.plus.forEach(function (p) { B.appendChild(el("p", { class: "rt-note" }, p)); });
    var actions = el("div", { class: "rt-actions" });
    if (c.exo && nomDe(c.exo)) {                              // un exercice que cet appareil n'a pas (partition importée ailleurs) : pas de bouton
      var b = el("button", { type: "button", class: "rt-btn rt-principal", id: "rtConseilOuvrir" }, "Apri " + nomDe(c.exo) + (c.pct ? " al " + c.pct + " %" : ""));
      b.addEventListener("click", function () { if (A.ouvre(c.exo)) { if (c.pct) A.reglePct(c.pct); $("rtAtelier").scrollIntoView({ behavior: "smooth", block: "start" }); } });
      actions.appendChild(b);
    }
    if (c.revision && nomDe(c.revision)) {
      var r = el("button", { type: "button", class: "rt-btn", id: "rtConseilRevision" }, "Ripassa " + nomDe(c.revision));
      r.addEventListener("click", function () { if (A.ouvre(c.revision)) $("rtAtelier").scrollIntoView({ behavior: "smooth", block: "start" }); });
      actions.appendChild(r);
    }
    if (actions.firstChild) B.appendChild(actions);
    return c;
  }
  function tuile(valeur, nom, sous) {
    return el("div", { class: "rt-tuile" }, [el("span", { class: "rt-tuile-nom" }, nom), el("b", { class: "rt-tuile-valeur" }, valeur), sous ? el("span", { class: "rt-tuile-sous" }, sous) : null]);
  }
  function dessineTuiles(E) {
    var T = $("rtTuiles"), r = resume(E, catalogue, new Date());
    vide(T); T.hidden = !E.length;
    if (!E.length) return;
    T.appendChild(tuile(String(r.serie), r.serie > 1 ? "giorni di fila" : "giorno di fila", "ultima prova: " + quandTxt(r.depuis)));
    T.appendChild(tuile(String(r.semaine), "prove in 7 giorni", r.minutesSemaine ? "circa " + r.minutesSemaine + " min di esercizio" : r.essais + " in tutto"));
    T.appendChild(tuile(String(r.reussis), r.reussis > 1 ? "esercizi riusciti" : "esercizio riuscito", r.total ? "su " + r.total + " (almeno 80, per intero)" : ""));
    var d = r.ecart != null && r.ecartAvant != null ? r.ecartAvant - r.ecart : null;
    T.appendChild(tuile(r.ecart == null ? "–" : r.ecart + " ms", "scarto medio",
      r.ecart == null ? "dopo 3 prove" : d == null || Math.abs(d) < 2 ? "sulle tue ultime 10 prove" : d > 0 ? "▼ " + d + " ms meglio di prima" : "▲ " + (-d) + " ms più di prima"));
  }

  // ---------------------------------------------------------------- courbes
  /**
   * Une courbe (une seule série) : trait de 2 px, points de 8 px cerclés du fond, lignes de repère fines, valeur écrite au bout,
   * repère pointillé facultatif, réticule et bulle au survol ou au clavier, et le tableau des chiffres dessous.
   * o : { titre, points : [{ y, x : étiquette courte, info : texte de la bulle }], yMax, pas : [graduations], repere : { y, nom }, escalier, unite }
   */
  function courbe(hote, o) {
    var bloc = el("figure", { class: "rt-courbe" });
    bloc.appendChild(el("figcaption", null, o.titre));
    hote.appendChild(bloc);
    var P = o.points, L = Math.max(260, Math.round(hote.clientWidth || 320)), H = 190, mg = { g: 34, d: 46, h: 12, b: 26 };
    var lw = L - mg.g - mg.d, lh = H - mg.h - mg.b, n = P.length;
    function X(k) { return mg.g + (n <= 1 ? lw / 2 : lw * k / (n - 1)); }
    function Y(v) { return mg.h + lh * (1 - v / o.yMax); }
    var s = svg("svg", { viewBox: "0 0 " + L + " " + H, width: L, height: H, role: "img", tabindex: "0", "aria-label": o.titre + ": " + n + " punti. I numeri sono nella tabella sotto il grafico." });
    o.pas.forEach(function (v) {
      s.appendChild(svg("line", { x1: mg.g, x2: mg.g + lw, y1: Y(v), y2: Y(v), class: "rt-cv-grille" }));
      var t = svg("text", { x: mg.g - 6, y: Y(v) + 4, class: "rt-cv-axe", "text-anchor": "end" }); t.textContent = String(v); s.appendChild(t);
    });
    // étiquettes du bas : la première, la dernière, et quelques-unes entre les deux si elles tiennent
    var maxEt = Math.max(2, Math.floor(lw / 64)), saut = Math.max(1, Math.ceil((n - 1) / (maxEt - 1)));
    P.forEach(function (p, k) {
      if (!(k === 0 || k === n - 1 || (k % saut === 0 && X(n - 1) - X(k) >= 64 && X(k) - X(0) >= 48))) return;      // jamais deux dates qui se touchent
      var t = svg("text", { x: X(k), y: H - 8, class: "rt-cv-axe", "text-anchor": k === 0 && n > 1 ? "start" : k === n - 1 && n > 1 ? "end" : "middle" }); t.textContent = p.x; s.appendChild(t);
    });
    if (o.repere) {
      s.appendChild(svg("line", { x1: mg.g, x2: mg.g + lw, y1: Y(o.repere.y), y2: Y(o.repere.y), class: "rt-cv-repere" }));
      var tr = svg("text", { x: mg.g + lw + 6, y: Y(o.repere.y) + 4, class: "rt-cv-axe" }); tr.textContent = o.repere.nom; s.appendChild(tr);
    }
    var d = "", aire = "";
    P.forEach(function (p, k) {
      var x = X(k), y = Y(p.y);
      if (o.escalier && k > 0) d += " L" + x + " " + Y(P[k - 1].y);
      d += (k ? " L" : "M") + x + " " + y;
    });
    if (n > 1) { aire = d + " L" + X(n - 1) + " " + Y(0) + " L" + X(0) + " " + Y(0) + " Z"; s.appendChild(svg("path", { d: aire, class: "rt-cv-aire" })); s.appendChild(svg("path", { d: d, class: "rt-cv-trait" })); }
    var marques = P.map(function (p, k) { var c = svg("circle", { cx: X(k), cy: Y(p.y), r: n > 24 ? 3 : 4, class: "rt-cv-point" }); s.appendChild(c); return c; });
    if (n) {                                                  // la valeur du dernier point, écrite au bout (jamais sur le repère)
      var yf = Y(P[n - 1].y) + 4; if (o.repere && Math.abs(yf - (Y(o.repere.y) + 4)) < 13) yf += yf > Y(o.repere.y) + 4 ? 13 : -13;
      var tf = svg("text", { x: mg.g + lw + 6, y: Math.max(12, yf), class: "rt-cv-valeur" }); tf.textContent = P[n - 1].y + (o.unite || ""); s.appendChild(tf);
    }
    var fil = svg("line", { x1: 0, x2: 0, y1: mg.h, y2: mg.h + lh, class: "rt-cv-fil", visibility: "hidden" }); s.appendChild(fil);
    var cadre = el("div", { class: "rt-cv-cadre" }, [s]), bulle = el("div", { class: "rt-cv-bulle", hidden: true });
    cadre.appendChild(bulle); bloc.appendChild(cadre);
    var courant = -1;
    function montre(k) {
      if (k < 0 || k >= n) { fil.setAttribute("visibility", "hidden"); bulle.hidden = true; marques.forEach(function (m) { m.classList.remove("rt-cv-vu"); }); courant = -1; return; }
      courant = k;
      fil.setAttribute("x1", X(k)); fil.setAttribute("x2", X(k)); fil.setAttribute("visibility", "visible");
      marques.forEach(function (m, i) { m.classList.toggle("rt-cv-vu", i === k); });
      vide(bulle); bulle.appendChild(el("b", null, P[k].y + (o.unite || ""))); bulle.appendChild(el("span", null, P[k].info));
      bulle.hidden = false;
      var bx = Math.min(L - bulle.offsetWidth - 4, Math.max(4, X(k) - bulle.offsetWidth / 2));
      bulle.style.left = bx + "px"; bulle.style.top = Math.max(0, Y(P[k].y) - bulle.offsetHeight - 12) + "px";
    }
    function plusProche(ev) {
      var r = s.getBoundingClientRect(), x = (ev.clientX - r.left) * (L / (r.width || L)), k = n <= 1 ? 0 : Math.round((x - mg.g) / lw * (n - 1));
      return Math.max(0, Math.min(n - 1, k));
    }
    s.addEventListener("pointermove", function (ev) { if (n) montre(plusProche(ev)); });
    s.addEventListener("pointerdown", function (ev) { if (n) montre(plusProche(ev)); });
    s.addEventListener("pointerleave", function () { montre(-1); });
    s.addEventListener("blur", function () { montre(-1); });
    s.addEventListener("focus", function () { if (n && courant < 0) montre(n - 1); });
    s.addEventListener("keydown", function (ev) {
      if (!n) return;
      if (ev.key === "ArrowLeft") { montre(Math.max(0, (courant < 0 ? n : courant) - 1)); ev.preventDefault(); }
      else if (ev.key === "ArrowRight") { montre(Math.min(n - 1, courant + 1)); ev.preventDefault(); }
      else if (ev.key === "Escape") montre(-1);
    });
    // le tableau des chiffres : tout ce que montre la bulle se lit aussi ici
    var corps = el("tbody");
    P.forEach(function (p) { corps.appendChild(el("tr", null, [el("td", null, p.x), el("td", null, p.y + (o.unite || "")), el("td", null, p.info)])); });
    bloc.appendChild(el("details", { class: "rt-cv-table" }, [el("summary", null, "Vedi i numeri"),
      el("table", null, [el("thead", null, el("tr", null, [el("th", null, o.colonnes[0]), el("th", null, o.colonnes[1]), el("th", null, o.colonnes[2])])), corps])]));
  }
  function dessineCourbes(E) {
    var C = $("rtCourbesCorps");
    vide(C);
    if (!$("rtCourbes").open) return;
    var c = courbes(E, 30);
    if (c.scores.length < 2) { C.appendChild(el("p", { class: "rt-note" }, "I grafici appariranno dopo due prove.")); return; }
    courbe(C, { titre: "Punteggio delle tue " + c.scores.length + " ultime prove (su 100)", yMax: 100, pas: [0, 25, 50, 75, 100], repere: { y: REUSSI, nom: "riuscito" },
      colonnes: ["Prova", "Punteggio", "Dettaglio"],
      points: c.scores.map(function (p) {
        return { y: p.score, x: jourCourt(p.jour), info: nomEssai(p) + " · " + jourCourt(p.jour) + " · velocità " + p.pct + " %" +
                 (p.complet ? "" : " · una parte") + (p.mode === 2 ? " · con le note" : "") };
      }) });
    var R = c.reussis, max = Math.max(4, R.length ? R[R.length - 1].reussis : 0), pas = Math.max(1, Math.ceil(max / 4)), grad = [];
    for (var v = 0; v <= max + pas - 1; v += pas) grad.push(v);
    courbe(C, { titre: "Esercizi riusciti, giorno per giorno", yMax: grad[grad.length - 1], pas: grad, escalier: true, colonnes: ["Giorno", "Riusciti in tutto", "Dettaglio"],
      points: R.map(function (J) { return { y: J.reussis, x: jourCourt(J.jour), info: jourCourt(J.jour) + " · " + J.essais + (J.essais > 1 ? " prove" : " prova") + " quel giorno" }; }) });
  }

  // ---------------------------------------------------------------- théorie
  var jouee = 0;
  /** fait entendre le rythme d'une fiche : un clic sur chaque temps, un coup de bois sur chaque note, deux fois de suite */
  function joueGrille(g, cases) {
    if (!A.sons || A.etat() !== "repos") return;
    var jeton = ++jouee, parTemps = g.div, nbCases = g.lib.length, temps = Math.max(0.5, 60 / (parTemps >= 5 ? 44 : parTemps >= 4 ? 54 : 66)), dc = temps / parTemps;
    A.sons.pret(3000).then(function () {
      if (jeton !== jouee) return;
      var t0 = A.horloge.maintenant() + 0.35;
      for (var tour = 0; tour < 2; tour++) {
        var base = t0 + tour * nbCases * dc;
        for (var c = 0; c < nbCases; c += parTemps) A.sons.clic(base + c * dc, (g.fort || [0]).indexOf(c) >= 0, 0.3);
        g.notes.forEach(function (nt) { A.sons.frappe(base + nt[0] * dc, "bois", 0.6); });
        g.notes.forEach(function (nt) {
          root.setTimeout(function () {
            if (jeton !== jouee) return;
            cases.forEach(function (x) { x.classList.remove("rt-g-actif"); });
            if (cases[nt[0]]) cases[nt[0]].classList.add("rt-g-actif");
          }, Math.max(0, (base + nt[0] * dc - A.horloge.maintenant()) * 1000));
        });
      }
      root.setTimeout(function () { if (jeton === jouee) cases.forEach(function (x) { x.classList.remove("rt-g-actif"); }); }, (t0 + 2 * nbCases * dc - A.horloge.maintenant()) * 1000 + 250);
    });
  }
  function carteTheorie(x, ouverte) {
    var f = x.fiche, c = el("details", { class: "rt-fiche" + (x.lue ? "" : " rt-fiche-neuve"), id: "rtFiche-" + f.id, open: !!ouverte });
    c.appendChild(el("summary", null, [el("b", null, f.titre), x.lue ? null : el("span", { class: "rt-pastille-neuf" }, "nouveau"), el("span", { class: "rt-fiche-accroche" }, f.accroche)]));
    c.appendChild(el("p", null, f.texte));
    if (f.grille) {
      var g = f.grille, cases = [], rang = el("div", { class: "rt-grille", role: "img", "aria-label": "Ritmo da contare: " + g.lib.filter(Boolean).join(" ") });
      g.lib.forEach(function (lib, k) {
        var depart = g.notes.some(function (nt) { return nt[0] === k; }), tenue = g.notes.some(function (nt) { return k > nt[0] && k < nt[0] + nt[1]; });
        var cs = el("span", { class: "rt-case" + (depart ? " rt-case-note" : tenue ? " rt-case-tenue" : "") + (k % g.div === 0 ? " rt-case-temps" : "") + ((g.fort || []).indexOf(k) >= 0 ? " rt-case-fort" : "") },
                    [el("i", null, depart ? "●" : tenue ? "–" : "·"), el("small", null, lib)]);
        cases.push(cs); rang.appendChild(cs);
      });
      c.appendChild(rang);
      var b = el("button", { type: "button", class: "rt-btn rt-petit" }, "🔊 Ascolta questo ritmo");
      b.addEventListener("click", function () { joueGrille(g, cases); });
      c.appendChild(el("p", { class: "rt-grille-legende" }, [b, el("span", { class: "rt-note" }, " ● = si batte · – = la nota dura · il clic segna i tempi")]));
    }
    c.appendChild(el("p", { class: "rt-fiche-astuce" }, [el("b", null, "Il trucco: "), f.astuce]));
    c.addEventListener("toggle", function () { if (c.open) { G.marqueLue(f.id); c.classList.remove("rt-fiche-neuve"); var p = c.querySelector(".rt-pastille-neuf"); if (p) p.remove(); majCompteTheorie(); } });
    return c;
  }
  var dernierTheorie = null;
  function majCompteTheorie() {
    if (!dernierTheorie) return;
    var lues = G.lues(), neuves = dernierTheorie.liste.filter(function (x) { return x.ouverte && !lues[x.fiche.id]; }).length;
    $("rtTheorieCompte").textContent = dernierTheorie.ouvertes + (dernierTheorie.ouvertes > 1 ? " schede" : " scheda") + " su " + dernierTheorie.liste.length +
      (neuves ? " · " + neuves + (neuves > 1 ? " nuove" : " nuova") : "");
  }
  function dessineTheorie(E, exoConseille) {
    var T = theorie(root.RT_THEORIE || [], E, catalogue, exoConseille, G.lues()), C = $("rtTheorieCorps"), ouvertes = {};
    C.querySelectorAll("details[open]").forEach(function (d) { ouvertes[d.id] = 1; });
    dernierTheorie = T; vide(C);
    $("rtTheorie").hidden = !T.liste.length;
    T.liste.forEach(function (x) {
      if (x.ouverte) C.appendChild(carteTheorie(x, ouvertes["rtFiche-" + x.fiche.id]));
      else C.appendChild(el("p", { class: "rt-fiche rt-fiche-fermee" }, [el("b", null, "🔒 " + x.fiche.titre), el("span", { class: "rt-fiche-accroche" }, x.des ? "Da scoprire " + x.des + "." : "Da scoprire più avanti.")]));
    });
    majCompteTheorie();
    var L = $("rtTheorieLien"); vide(L); L.hidden = !T.enAvant;
    if (T.enAvant) {
      var b = el("button", { type: "button", class: "rt-lien-bouton" }, "📖 Un po' di teoria: " + T.enAvant.fiche.titre);
      b.addEventListener("click", function () {
        $("rtTheorie").open = true;
        var c = $("rtFiche-" + T.enAvant.fiche.id); if (c) { c.open = true; c.scrollIntoView({ behavior: "smooth", block: "center" }); }
      });
      L.appendChild(b);
    }
  }

  // ---------------------------------------------------------------- données, idées, nouveautés
  function dessineDonnees() {
    var e = G.envoi(), n = G.essais().length, etat = $("rtSuiviEtat");
    var c = G.compte();
    etat.textContent = !n ? "" : !G.enLigne() ? "Risultati conservati su questo dispositivo."
      : G.attente() ? "Risultati conservati su questo dispositivo; " + G.attente() + " in attesa di invio." : c ? "Risultati conservati nel tuo account « " + c.nom + " »." : "Risultati conservati su questo dispositivo e online.";
    $("rtSuiviCode").textContent = G.enLigne() ? cleLisible(G.cle()) : "";
    $("rtSuiviCodeBloc").hidden = !!c; $("rtSuiviAvecCompte").hidden = !c;
    $("rtSuiviEnLigne").hidden = !G.enLigne(); $("rtSuiviHorsLigne").hidden = G.enLigne();
    $("rtSuiviEnvoi").textContent = !G.enLigne() ? "" : e.ok === false ? "Ultimo invio non riuscito (" + e.erreur + "): sarà rifatto da solo." : e.ok ? "Ultimo invio riuscito." : "";
  }
  function dessineJournal() {
    var J = root.RT_JOURNAL || [], C = $("rtJournal"), votes = G.votes();
    vide(C);
    J.slice(0, 8).forEach(function (j) {
      var p = el("div", { class: "rt-journal-ligne" }, [el("b", null, (j.type === "idee" ? "Idea: " : jourCourt(j.date) + " · ") + j.titre), el("span", null, " " + j.texte)]);
      if (j.type === "idee" && j.id && G.enLigne()) {            // le vote part dans la base en ligne : sans elle, pas de bouton
        var b = el("button", { type: "button", class: "rt-btn rt-petit", disabled: !!votes[j.id] }, votes[j.id] ? "Annotato ✓" : "Mi interessa");
        b.addEventListener("click", function () { G.vote(j.id); b.disabled = true; b.textContent = "Annotato ✓"; });
        p.appendChild(b);
      }
      C.appendChild(p);
    });
  }
  // ---------------------------------------------------------------- compte, élèves (administrateur)
  var compteVu = "";                                          // le dernier état montré : on ne refait le panneau des élèves que s'il change
  function dessineCompte() {
    var c = G.compte(), cle = !G.enLigne() ? "-" : c ? c.nom + (c.admin ? "*" : "") : "";
    $("rtCompte").hidden = !G.enLigne();
    if (G.avis()) $("rtCompteMsg").textContent = G.avis();
    if (cle === compteVu) return;
    compteVu = cle;
    $("rtCompteDehors").hidden = !!c; $("rtCompteDedans").hidden = !c;
    $("rtCompteQui").textContent = c ? c.nom : ""; $("rtCompteRole").textContent = c && c.admin ? "(amministratore)" : "";
    $("rtAdmin").hidden = !(c && c.admin); $("rtAdmin").open = false; vide($("rtAdminCorps")); $("rtAdminCompte").textContent = "";
    $("rtCompteMdp").open = false; $("rtCompteMdpMsg").textContent = "";
  }
  function heureCourte(iso) {
    var d = new Date(iso); if (isNaN(d)) return "";
    return z(d.getDate()) + "/" + z(d.getMonth() + 1) + " " + z(d.getHours()) + ":" + z(d.getMinutes());
  }
  function ligne(cellules, entete) { return el("tr", null, cellules.map(function (c) { return el(entete ? "th" : "td", null, c); })); }
  /** la fiche d'un élève : ses chiffres, puis ses derniers essais */
  function ficheEleve(titre, essais, nomCompte) {
    var R = resume(essais, catalogue), E = tries(essais).reverse(), F = el("div", { class: "rt-eleve-fiche" });
    F.appendChild(el("h4", null, titre));
    F.appendChild(el("p", null, !E.length ? "Nessuna prova per il momento."
      : E.length + (E.length > 1 ? " prove" : " prova") + " · ultima " + quandTxt(R.depuis) + " · " + R.reussis + (R.reussis > 1 ? " esercizi" : " esercizio") + (R.reussis > 1 ? " riusciti" : " riuscito") +
        (R.total ? " su " + R.total : "") + " · " + R.semaine + (R.semaine > 1 ? " prove" : " prova") + " questa settimana" + (R.ecart != null ? " · scarto medio " + R.ecart + " ms" : "")));
    if (E.length) {
      var t = el("table", { class: "rt-eleves" }, [ligne(["Data", "Esercizio", "Modalità", "Punteggio", "Velocità", "Sbagliate / saltate / in più"], true)]);
      E.slice(0, 40).forEach(function (e) {
        t.appendChild(ligne([heureCourte(e.d), nomDe(e.x) || e.ti || (e.t === "livre" && e.n != null ? "n° " + e.n : "uno spartito"), e.m === 2 ? "Ritmo + note" : "Ritmo",
                             e.s + (e.c ? "" : " (parziale)"), e.bpm + (e.pct && e.pct !== 100 ? " (" + e.pct + " %)" : ""), e.ra + " / " + e.ou + " / " + e.tr]));
      });
      F.appendChild(el("div", { class: "rt-eleves-cadre" }, t));
      if (E.length > 40) F.appendChild(el("p", { class: "rt-note" }, "Le ultime 40 prove su " + E.length + "."));
    }
    if (nomCompte) {                                          // l'élève a oublié son mot de passe : l'administrateur lui en donne un nouveau
      var champ = el("input", { type: "text", maxlength: "72", autocomplete: "off", autocapitalize: "none", spellcheck: "false", placeholder: "nuova password", "aria-label": "Nuova password per " + nomCompte });
      var b = el("button", { type: "button", class: "rt-btn rt-petit" }, "Assegna questa password"), m = el("span", { class: "rt-note", role: "status" });
      b.addEventListener("click", function () {
        m.textContent = "…";
        G.donneMdp(nomCompte, champ.value).then(function (r) { m.textContent = r.ok ? "Fatto: comunicagli questa password; i suoi dispositivi dovranno accedere di nuovo." : r.message; if (r.ok) champ.value = ""; });
      });
      F.appendChild(el("details", { class: "rt-pli" }, [el("summary", null, "Ha dimenticato la password"), el("div", { class: "rt-vitesse" }, [champ, b]), m]));
    }
    return F;
  }
  function dessineEleves() {
    var C = $("rtAdminCorps"); vide(C); C.appendChild(el("p", { class: "rt-note" }, "Chargement…"));
    G.eleves().then(function (r) {
      vide(C);
      if (!r.ok) { C.appendChild(el("p", { class: "rt-note" }, r.message)); return; }
      var fiche = el("div"), t = el("table", { class: "rt-eleves" }, [ligne(["Allievo", "Prove", "Ultima prova", "Punteggio medio", "Esercizi", ""], true)]);
      function rangee(nom, x, ref, nomCompte) {
        var b = el("button", { type: "button", class: "rt-btn rt-petit" }, "Vedi");
        b.addEventListener("click", function () {
          vide(fiche); fiche.appendChild(el("p", { class: "rt-note" }, "Chargement…"));
          G.essaisDe(ref).then(function (q) { vide(fiche); fiche.appendChild(q.ok ? ficheEleve(nom, q.essais, nomCompte) : el("p", { class: "rt-note" }, q.message)); if (fiche.scrollIntoView) fiche.scrollIntoView({ block: "nearest" }); });
        });
        t.appendChild(ligne([nom, String(x.essais || 0), x.dernier ? heureCourte(x.dernier) : "—", x.moyenne == null ? "—" : String(Math.round(x.moyenne)), String(x.exos || 0), b]));
      }
      var moi = G.compte() ? G.compte().nom : "";
      r.eleves.forEach(function (x) { rangee(x.nom + (x.nom === moi ? " (tu)" : ""), x, { compte: x.id }, x.nom === moi ? "" : x.nom); });
      r.appareils.forEach(function (x, k) { rangee("senza account n° " + (k + 1) + (x.entrees ? " (" + x.entrees + ")" : ""), x, { appareil: x.ref }, ""); });
      $("rtAdminCompte").textContent = r.eleves.length + (r.eleves.length > 1 ? " account" : " account") + (r.appareils.length ? ", " + r.appareils.length + (r.appareils.length > 1 ? " dispositivi" : " dispositivo") + " senza account" : "");
      C.appendChild(el("div", { class: "rt-eleves-cadre" }, t)); C.appendChild(fiche);
      if (!r.eleves.length && !r.appareils.length) C.appendChild(el("p", { class: "rt-note" }, "Nessuno per il momento."));
    });
  }
  function brancheCompte() {
    var msg = $("rtCompteMsg"), nom = $("rtCompteNom"), mdp = $("rtCompteMdp1");
    function fait(r, bravo) { msg.textContent = r.ok ? bravo(r) : r.message; if (r.ok) { mdp.value = ""; nom.value = ""; } $("rtCompteEntrer").disabled = $("rtCompteCreer").disabled = false; }
    function lance(quoi, attente, bravo) {
      msg.textContent = attente; $("rtCompteEntrer").disabled = $("rtCompteCreer").disabled = true;
      quoi(nom.value, mdp.value).then(function (r) { fait(r, bravo); }, function () { fait({ ok: false, message: "Riprova più tardi." }); });
    }
    $("rtCompteForm").addEventListener("submit", function (e) {
      e.preventDefault();
      lance(G.entre, "Accesso…", function (r) { return "Ciao " + r.nom + ": ecco il tuo percorso."; });
    });
    $("rtCompteCreer").addEventListener("click", function () {
      lance(G.creeCompte, "Creazione dell'account…", function (r) { return "Account « " + r.nom + " » creato. Le prove già fatte su questo dispositivo sono dentro. Annota bene la password."; });
    });
    $("rtCompteVoir").addEventListener("change", function () { mdp.type = this.checked ? "text" : "password"; });
    $("rtCompteSortir").addEventListener("click", function () {
      msg.textContent = "Uscita…";
      G.sort().then(function (r) { msg.textContent = r.ok ? "Uscito. Questo dispositivo ha ritrovato i suoi risultati." : r.message; });
    });
    $("rtCompteMdpBtn").addEventListener("click", function () {
      var m = $("rtCompteMdpMsg"); m.textContent = "…";
      G.changeMdp($("rtCompteMdpAncien").value, $("rtCompteMdpNeuf").value).then(function (r) {
        m.textContent = r.ok ? "Password cambiata. Gli altri tuoi dispositivi dovranno accedere di nuovo." : r.message;
        if (r.ok) { $("rtCompteMdpAncien").value = ""; $("rtCompteMdpNeuf").value = ""; }
      });
    });
    $("rtAdmin").addEventListener("toggle", function () { if (this.open) dessineEleves(); });
  }
  function dessine() {
    var E = G.essais();
    var c = dessineConseil(E);
    dessineTuiles(E); dessineCourbes(E); dessineTheorie(E, c.exo); dessineDonnees(); dessineCompte();
  }
  function telecharge() {
    var texte = JSON.stringify({ application: "Rhythm Trainer", version: VERSION, exporte: new Date().toISOString(), essais: G.essais() }, null, 1);
    var a = el("a", { href: root.URL.createObjectURL(new root.Blob([texte], { type: "application/json" })), download: "rythme_resultats_" + jourDe(new Date()) + ".json" });
    doc.body.appendChild(a); a.click(); a.remove();
  }

  /** appelée par rt-app.js une fois la page prête */
  function branche(app) {
    A = app;
    var meta = doc.querySelector('meta[name="rt-api"]'), api = meta && /^https?:$/.test(root.location.protocol) ? (meta.getAttribute("content") || "") : "";
    var stock = null; try { stock = root.localStorage; stock.getItem("rt.suivi"); } catch (e) { stock = null; }
    G = cree({ stockage: stock, api: api });
    construitCatalogue();
    G.surChangement(dessine);
    $("rtCourbes").addEventListener("toggle", function () { dessineCourbes(G.essais()); });
    var att = 0; root.addEventListener("resize", function () { root.clearTimeout(att); att = root.setTimeout(function () { dessineCourbes(G.essais()); }, 300); });
    $("rtSuiviExport").addEventListener("click", telecharge);
    $("rtSuiviCodeBtn").addEventListener("click", function () {
      var ok = G.regleCle($("rtSuiviCodeSaisie").value);
      $("rtSuiviCodeMsg").textContent = ok ? "Codice preso: i risultati dei due dispositivi sono riuniti." : "Questo codice non è completo: 20 lettere e cifre, come sull'altro dispositivo.";
      if (ok) $("rtSuiviCodeSaisie").value = "";
    });
    $("rtIdeeBtn").addEventListener("click", function () {
      var t = $("rtIdeeTexte"), m = $("rtIdeeMsg");
      if (!t.value.trim()) { m.textContent = "Scrivi prima la tua idea o il tuo problema."; return; }
      m.textContent = "Invio…";
      G.message(t.value).then(function (ok) { m.textContent = ok ? "Ricevuto: sarà letto al prossimo aggiornamento dell'applicazione." : "L'invio non è riuscito. Riprova più tardi."; if (ok) t.value = ""; });
    });
    brancheCompte();
    dessine(); dessineJournal();
    G.synchronise();
    G.verifie();
    RT.suivi.garde = G;
  }
  /** un essai vient de finir (rt-app.js) */
  function note(o) { if (!G) return null; return G.ajoute(essaiDe(o)); }
  RT.suivi.branche = branche; RT.suivi.note = note; RT.suivi.dessine = function () { if (G) { construitCatalogue(); dessine(); } };
})(typeof window !== "undefined" ? window : globalThis);
