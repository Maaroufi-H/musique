/* ==========================================================================
   Rhythm Trainer — rt-moteur.js  (3/8 : moteur de synchronisation)
   Une seule horloge, monotone : performance.now(). Rien n'est mesuré avec des
   setTimeout enchaînés : le minuteur ne sert qu'à RÉVEILLER le planificateur,
   qui annonce à l'avance (≈ 0,18 s) chaque clic avec son heure exacte ; le son
   est alors programmé sur l'horloge audio. L'heure des frappes vient de
   event.timeStamp (même échelle que performance.now()).

   Position musicale « nominale » s (secondes au tempo écrit) :
       s(t) = ancre.s + (t − ancre.t) × facteur        facteur = vitesse choisie / vitesse écrite
   Changer de vitesse = poser une nouvelle ancre : la position ne saute pas.
   L'ancre est posée sur le dernier clic déjà annoncé (au plus 0,18 s plus
   tard) : ce qui est déjà programmé garde son heure, la suite prend la
   nouvelle vitesse.
   ========================================================================== */
(function (root) {
  "use strict";
  var RT = root.RT = root.RT || {};

  // ------------------------------------------------------------------
  // 1. Horloges
  // ------------------------------------------------------------------
  function horlogeReelle() {
    var perf = root.performance;
    return {
      maintenant: function () { return perf.now() / 1000; },
      /** heure d'une frappe : event.timeStamp (ms) si elle est plausible, sinon l'instant présent */
      deEvenement: function (ts) {
        var n = perf.now();
        return (typeof ts === "number" && ts > 0 && ts <= n + 5 && n - ts < 2000 ? ts : n) / 1000;
      }
    };
  }
  /** horloge de test : le temps n'avance que quand on le demande */
  function horlogeSimulee(t0) {
    var t = t0 || 0;
    return { maintenant: function () { return t; }, deEvenement: function (ts) { return ts / 1000; },
             avance: function (d) { t += d; return t; }, regle: function (v) { t = v; } };
  }

  // ------------------------------------------------------------------
  // 2. Moteur
  // ------------------------------------------------------------------
  /**
   * opts : { horloge, anticipation (s, défaut 0,18), periode (ms, défaut 25), minuterie (false dans les tests),
   *          surPlan(element, heureHorloge, maintenant) — appelé EN AVANCE pour chaque élément du plan,
   *          surFin() }
   */
  function cree(opts) {
    opts = opts || {};
    var H = opts.horloge || horlogeReelle();
    var anticipation = opts.anticipation || 0.18, periode = opts.periode || 25;
    var etat = "arret";                       // arret | marche | pause | fini
    var ancres = [{ t: 0, s: 0, f: 1 }], facteur = 1, sFige = 0, sFin = Infinity;   // ancres : une par changement de vitesse
    var plan = [], iPlan = 0, minuterie = null, retardMax = 0;

    function suit(t) {                                        // position à l'heure t, d'après l'ancre en vigueur à cette heure
      var g = ancres[0];
      for (var k = ancres.length - 1; k > 0; k--) if (ancres[k].t <= t) { g = ancres[k]; break; }
      return g.s + (t - g.t) * g.f;
    }
    function sA(t) { return etat === "marche" ? suit(t) : sFige; }
    function tDe(s) {
      var g = ancres[0];
      for (var k = ancres.length - 1; k > 0; k--) if (ancres[k].s <= s) { g = ancres[k]; break; }
      return g.t + (s - g.s) / g.f;
    }
    function position() { return sA(H.maintenant()); }
    /** vitesse en vigueur à l'heure t (elle change à l'ancre, pas à l'instant de la demande) */
    function facteurA(t) {
      var g = ancres[0];
      for (var k = ancres.length - 1; k > 0; k--) if (ancres[k].t <= t) { g = ancres[k]; break; }
      return g.f;
    }

    function stoppeMinuterie() { if (minuterie !== null) { root.clearInterval(minuterie); minuterie = null; } }
    function lanceMinuterie() { if (opts.minuterie !== false && root.setInterval) minuterie = root.setInterval(tic, periode); }

    /** annonce tout ce qui tombe dans la fenêtre d'anticipation ; détecte la fin */
    function tic() {
      if (etat !== "marche") return;
      var t = H.maintenant(), ici = suit(t), horizon = suit(t + anticipation);
      while (iPlan < plan.length && plan[iPlan].s <= horizon) {
        var e = plan[iPlan++], te = tDe(e.s);
        if (t - te > retardMax) retardMax = t - te;          // > 0 : annoncé trop tard (onglet endormi…)
        if (opts.surPlan) opts.surPlan(e, te, t);
      }
      if (ici >= sFin) { sFige = sFin; etat = "fini"; stoppeMinuterie(); if (opts.surFin) opts.surFin(); }
    }

    /**
     * o : { sDepart : position nominale où l'on entre (début du décompte), sFin, plan : [{ s, … }],
     *       facteur, delai : secondes réelles avant sDepart (laisse le temps de programmer le premier son) }
     */
    function demarre(o) {
      stoppeMinuterie();
      facteur = o.facteur > 0 ? o.facteur : 1;
      plan = (o.plan || []).slice().sort(function (a, b) { return a.s - b.s; });
      iPlan = 0; sFin = o.sFin == null ? Infinity : o.sFin; retardMax = 0;
      ancres = [{ t: H.maintenant() + (o.delai == null ? 0.25 : o.delai), s: o.sDepart, f: facteur }];
      etat = "marche";
      lanceMinuterie(); tic();
    }
    function pause() { if (etat !== "marche") return; sFige = position(); etat = "pause"; stoppeMinuterie(); }
    function arrete() { if (etat === "marche") sFige = position(); etat = "arret"; stoppeMinuterie(); }
    /** change la vitesse sans saut de position ; les clics déjà annoncés gardent leur heure */
    function regleFacteur(f) {
      if (!(f > 0)) return;
      if (etat === "marche") {
        var tC = H.maintenant();
        if (iPlan > 0) { var te = tDe(plan[iPlan - 1].s); if (te > tC) tC = te; }      // dernier clic annoncé, s'il est encore à venir
        while (ancres.length > 1 && ancres[ancres.length - 1].t >= tC) ancres.pop();   // changement précédent pas encore commencé : remplacé
        ancres.push({ t: tC, s: suit(tC), f: f });
        if (ancres.length > 12) ancres.shift();
      } else ancres = [{ t: ancres[ancres.length - 1].t, s: ancres[ancres.length - 1].s, f: f }];
      facteur = f;
    }

    return {
      demarre: demarre, pause: pause, arrete: arrete, regleFacteur: regleFacteur, tic: tic,
      position: position, sA: sA, tDe: tDe, facteurA: facteurA,
      etat: function () { return etat; }, facteur: function () { return facteur; },
      retardMax: function () { return retardMax; }, horloge: H
    };
  }

  // ------------------------------------------------------------------
  // 3. Sons : clic du métronome, « tac » du rythme, note tenue
  //    heureAudio(t) : heure à donner à l'AudioContext pour que le son soit ENTENDU à l'heure t de l'horloge
  // ------------------------------------------------------------------
  function sons() {
    var ac = null, sortie = null, mesures = [], exact = false, actifs = [];

    function contexte() {
      if (!ac) {
        var AC = root.AudioContext || root.webkitAudioContext;
        if (!AC) return null;
        try { ac = new AC({ latencyHint: "interactive" }); } catch (e) { ac = new AC(); }
        sortie = ac.createGain(); sortie.gain.value = 0.9; sortie.connect(ac.destination);
      }
      if (ac.state === "suspended" && ac.resume) ac.resume();
      return ac;
    }
    /** écart entre l'heure audio ENTENDUE et l'horloge ; à rafraîchir régulièrement (les deux horloges dérivent) */
    function mesure() {
      if (!ac) return;
      var p = root.performance.now(), d = null;
      try {
        var o = ac.getOutputTimestamp && ac.getOutputTimestamp();
        if (o && o.contextTime > 0 && o.performanceTime > 0 && Math.abs(p - o.performanceTime) < 2000) { d = o.contextTime - o.performanceTime / 1000; exact = true; }
      } catch (e) { /* pas de getOutputTimestamp */ }
      if (d === null) { d = ac.currentTime - (ac.outputLatency || ac.baseLatency || 0) - p / 1000; exact = false; }
      mesures.push(d); if (mesures.length > 40) mesures.shift();
    }
    function decalage() {
      if (!mesures.length) mesure();
      if (!mesures.length) return 0;
      var tri = mesures.slice().sort(function (a, b) { return a - b; });
      // lecture directe → médiane ; lecture par currentTime (qui avance par à-coups) → la plus grande valeur récente
      return exact ? tri[tri.length >> 1] : tri[tri.length - 1];
    }
    function heureAudio(t) { return t + decalage(); }
    function quand(t) { var a = ac.currentTime; var T = t == null ? a : heureAudio(t); return T < a ? a : T; }
    function garde(n, fin) {
      var x = { n: n, fin: fin };
      actifs.push(x);
      if (actifs.length > 64) actifs = actifs.filter(function (y) { return y.fin > ac.currentTime; });
      return x;
    }
    /** à appeler sur un geste de l'élève (clic sur Commencer) : rend une promesse tenue quand le son peut sortir */
    function pret(attenteMax) {
      var c = contexte();
      if (!c) return Promise.resolve(false);
      if (c.state === "running") return Promise.resolve(true);
      return new Promise(function (ok) {
        var fait = false;
        function fin(v) { if (!fait) { fait = true; ok(v); } }
        try { var p = c.resume && c.resume(); if (p && p.then) p.then(function () { fin(c.state === "running"); }, function () { fin(false); }); } catch (e) { fin(false); }
        root.setTimeout(function () { fin(c.state === "running"); }, attenteMax == null ? 800 : attenteMax);
      });
    }
    function regleVolume(v) { contexte(); if (sortie) sortie.gain.value = Math.max(0, Math.min(1, v)); }

    function clic(t, fort, volume) {
      if (!contexte()) return;
      var T = quand(t), o = ac.createOscillator(), g = ac.createGain(), v = (volume == null ? 0.5 : volume) * (fort ? 1 : 0.7);
      o.type = "sine"; o.frequency.value = fort ? 1760 : 1175;
      g.gain.setValueAtTime(0.0001, T); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, v), T + 0.002);
      g.gain.exponentialRampToValueAtTime(0.0001, T + 0.07);
      o.connect(g); g.connect(sortie); o.start(T); o.stop(T + 0.09); garde(o, T + 0.09);
    }
    /** coup sec, comme un bloc de bois : le rythme du modèle et les frappes de l'élève en mode rythme */
    function tac(t, volume) {
      if (!contexte()) return;
      var T = quand(t), o = ac.createOscillator(), g = ac.createGain(), v = volume == null ? 0.6 : volume;
      o.type = "triangle"; o.frequency.setValueAtTime(880, T); o.frequency.exponentialRampToValueAtTime(520, T + 0.05);
      g.gain.setValueAtTime(0.0001, T); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, v), T + 0.003);
      g.gain.exponentialRampToValueAtTime(0.0001, T + 0.11);
      o.connect(g); g.connect(sortie); o.start(T); o.stop(T + 0.13); garde(o, T + 0.13);
    }
    function frequence(midi) { return 440 * Math.pow(2, (midi - 69) / 12); }
    /** note tenue ; duree = null → tenue jusqu'à l'appel de la fonction rendue (relâchement) */
    function note(t, duree, midi, volume) {
      if (!contexte() || midi == null) return function () {};
      var T = quand(t), g = ac.createGain(), v = volume == null ? 0.35 : volume, f = frequence(midi);
      var o1 = ac.createOscillator(), o2 = ac.createOscillator(), g2 = ac.createGain();
      o1.type = "triangle"; o1.frequency.value = f; o2.type = "sine"; o2.frequency.value = 2 * f; g2.gain.value = 0.35;
      g.gain.setValueAtTime(0.0001, T); g.gain.exponentialRampToValueAtTime(v, T + 0.012);
      o1.connect(g); o2.connect(g2); g2.connect(g); g.connect(sortie); o1.start(T); o2.start(T);
      var finie = false, r1 = garde(o1, Infinity), r2 = garde(o2, Infinity);
      function fin(tf) {
        if (finie) return; finie = true;
        var Tf = Math.max(tf == null ? ac.currentTime : tf, T + 0.03);
        try { g.gain.cancelScheduledValues(Tf); g.gain.setValueAtTime(v, Tf); g.gain.exponentialRampToValueAtTime(0.0001, Tf + 0.06); } catch (e) { /* déjà arrêtée */ }
        try { o1.stop(Tf + 0.08); o2.stop(Tf + 0.08); } catch (e2) { /* déjà arrêtée */ }
        r1.fin = r2.fin = Tf + 0.08;
      }
      if (duree != null) fin(T + Math.max(0.05, duree * 0.92));
      else root.setTimeout(function () { fin(); }, 8000);     // garde-fou : jamais de note bloquée
      return function () { fin(); };
    }
    /** coupe tout ce qui est programmé ou en train de sonner (pause, arrêt) */
    function coupe() {
      actifs.forEach(function (x) { try { x.n.stop(); } catch (e) { /* déjà arrêté */ } });
      actifs = [];
    }
    return { contexte: contexte, pret: pret, regleVolume: regleVolume, mesure: mesure, heureAudio: heureAudio, decalage: decalage,
             clic: clic, tac: tac, note: note, coupe: coupe,
             exact: function () { return exact; }, latence: function () { return ac ? (ac.outputLatency || ac.baseLatency || 0) : 0; },
             etat: function () { return ac ? ac.state : "absent"; } };
  }

  RT.moteur = { horlogeReelle: horlogeReelle, horlogeSimulee: horlogeSimulee, cree: cree, sons: sons };
  if (typeof module !== "undefined" && module.exports) module.exports = RT.moteur;
})(typeof window !== "undefined" ? window : globalThis);
