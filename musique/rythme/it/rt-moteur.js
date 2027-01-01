// GÉNÉRÉ par traduction/traduire.cjs à partir de rythme/js/rt-moteur.js : ne pas modifier à la main.
/* ==========================================================================
   Rhythm Trainer — rt-moteur.js  (3/8 : moteur de synchronisation)
   Une seule horloge, monotone : performance.now(). Rien n'est mesuré avec des
   setTimeout enchaînés : le minuteur ne sert qu'à RÉVEILLER le planificateur,
   qui annonce à l'avance (0,18 s par défaut ; l'application demande 0,35 s, pour
   les téléphones lents) chaque clic avec son heure exacte ; le son est alors
   programmé sur l'horloge audio. L'heure des frappes vient de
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
   * opts : { horloge, anticipation (s, défaut 0,18), anticipationMax (s, défaut = anticipation : fixe), periode (ms, défaut 25),
   *          minuterie (false dans les tests),
   *          surPlan(element, heureHorloge, maintenant) — appelé EN AVANCE pour chaque élément du plan,
   *          surFin() }
   */
  function cree(opts) {
    opts = opts || {};
    var H = opts.horloge || horlogeReelle();
    var anticipation = opts.anticipation || 0.18, periode = opts.periode || 25;
    // page ralentie (téléphone lent, autre onglet…) : les passages de tic() s'espacent. « trou » retient le plus long espace récent,
    // et l'anticipation s'allonge d'autant (jusqu'à anticipationMax) pour que les sons restent préparés à l'avance.
    var anticipationMax = Math.max(anticipation, opts.anticipationMax || 0), trou = 0, dernierTic = null;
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
      var t = H.maintenant(), ici = suit(t);
      if (dernierTic !== null) { var esp = t - dernierTic; trou = esp > trou ? esp : trou + (esp - trou) * 0.005; }    // monte d'un coup, redescend lentement
      dernierTic = t;
      var horizon = suit(t + Math.min(anticipationMax, Math.max(anticipation, 2 * trou + 0.1)));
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
      iPlan = 0; sFin = o.sFin == null ? Infinity : o.sFin; retardMax = 0; dernierTic = null;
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
      retardMax: function () { return retardMax; }, trou: function () { return trou; }, horloge: H
    };
  }

  // ------------------------------------------------------------------
  // 3. Sons : clic du métronome, « tac » du rythme, note tenue
  //    heureAudio(t) : heure à donner à l'AudioContext pour que le son soit ENTENDU à l'heure t de l'horloge
  // ------------------------------------------------------------------
  function sons() {
    var ac = null, sortie = null, actifs = [];
    // HORLOGE DU SON : l'écart « heure audio ENTENDUE − horloge », relu plusieurs fois par seconde.
    //   lectures : les dernières lectures ; dApp : l'écart APPLIQUÉ aux sons.
    //   1. ACCROCHAGE (au démarrage du son, après une coupure) : dApp suit directement la médiane des lectures, jusqu'à ce qu'elle
    //      ne bouge plus. Tant que l'horloge du son n'avance pas (la sortie du téléphone met parfois 2 à 3 s à démarrer), rien n'est lu.
    //   2. SUIVI : dApp ne bouge plus que lentement (PENTE, en secondes par seconde) : même si les lectures sautillent, deux clics
    //      programmés l'un après l'autre gardent leur écart, le métronome reste régulier. Si la médiane s'éloigne vraiment
    //      (plus de 12 ms), on la rejoint plus vite (PENTE_VITE).
    //   3. RACCROCHAGE : plusieurs lectures de suite, d'accord entre elles et loin de dApp = le son a eu un à-coup (coupure,
    //      tampon sauté). On repart de ces lectures.
    var lectures = [], exact = false, dApp = null, tApp = 0, accroche = false, cibles = [], loin = [];
    var PENTE = 0.004, PENTE_VITE = 0.03, GARDE = 30;

    function contexte() {
      if (!ac) {
        var AC = root.AudioContext || root.webkitAudioContext;
        if (!AC) return null;
        try { ac = new AC({ latencyHint: "interactive" }); } catch (e) { ac = new AC(); }
        sortie = ac.createGain(); sortie.gain.value = 0.9; sortie.connect(ac.destination);
        try {                                                 // son continu inaudible : la sortie (casque sans fil surtout) ne s'endort pas entre deux clics
          var veille = ac.createOscillator(), gv = ac.createGain();
          veille.frequency.value = 25; gv.gain.value = 0.00015; veille.connect(gv); gv.connect(ac.destination); veille.start();
        } catch (e2) { /* sans importance */ }
        try { ac.addEventListener("statechange", oublie); } catch (e3) { /* vieux navigateur */ }
      }
      if (ac.state !== "running" && ac.state !== "closed" && ac.resume) {
        try { var p = ac.resume(); if (p && p.catch) p.catch(function () { /* pas encore de geste de l'élève */ }); } catch (e4) { /* idem */ }
      }
      return ac;
    }
    /** oublie tout ce qui a été lu : le son a été coupé ou réveillé (veille du téléphone, autre application, casque branché…) */
    function oublie() { lectures = []; dApp = null; accroche = false; cibles = []; loin = []; }
    /** une lecture de l'écart entre l'heure audio ENTENDUE et l'horloge ; null si l'horloge du son n'avance pas encore */
    function lecture() {
      if (!ac || ac.state !== "running" || !(ac.currentTime > 0)) return null;
      var p = root.performance.now(), secours = ac.currentTime - (ac.outputLatency || ac.baseLatency || 0) - p / 1000, d = null;
      try {
        var o = ac.getOutputTimestamp && ac.getOutputTimestamp();
        if (o && o.contextTime > 0 && o.performanceTime > 0 && Math.abs(p - o.performanceTime) < 2000) {
          d = o.contextTime - o.performanceTime / 1000;
          if (Math.abs(d - secours) > 0.5) d = null;          // lecture directe incohérente avec l'heure du contexte : on ne s'y fie pas
        }
      } catch (e) { /* pas de getOutputTimestamp */ }
      return d === null ? { d: secours, exact: false, p: p / 1000 } : { d: d, exact: true, p: p / 1000 };
    }
    function triees(l) { return l.map(function (x) { return x.d; }).sort(function (a, b) { return a - b; }); }
    /** meilleure estimation de l'écart d'après les lectures gardées */
    function cible() {
      if (!lectures.length) return null;
      var tri = triees(lectures);
      // lecture directe → médiane ; lecture par currentTime (qui avance par à-coups) → la plus grande valeur récente
      return exact ? tri[tri.length >> 1] : tri[tri.length - 1];
    }
    /** à quel point les lectures sautillent : écart médian à la médiane (lecture directe), étendue (lecture par à-coups) */
    function agitation() {
      if (lectures.length < 3) return 0;
      var tri = triees(lectures), m = tri[tri.length >> 1];
      if (!exact) return tri[tri.length - 1] - tri[0];
      var ec = tri.map(function (x) { return Math.abs(x - m); }).sort(function (a, b) { return a - b; });
      return ec[ec.length >> 1];
    }
    /** nouvelle lecture ; à appeler plusieurs fois par seconde pendant un essai (les deux horloges dérivent, le son peut avoir un à-coup) */
    function mesure() {
      var l = lecture();
      if (!l) return;
      if (lectures.length && l.exact !== exact) { lectures = []; accroche = false; cibles = []; loin = []; }   // on ne mélange pas les deux sortes de lecture
      exact = l.exact;
      if (accroche && dApp !== null) {
        // lecture loin de l'écart appliqué ? (seuil au-dessus de ce que le sautillement habituel peut donner)
        var g = agitation(), seuil = exact ? Math.max(0.02, 5 * g) : 0.06 + g, N = exact ? 4 : 8;
        if (Math.abs(l.d - dApp) > seuil) loin.push(l); else loin = [];
        if (loin.length >= N) {
          var t = triees(loin);
          if (!exact || t[t.length - 1] - t[0] <= Math.max(0.012, 3 * g)) { lectures = []; accroche = false; cibles = []; l = null; loin.forEach(function (x) { lectures.push(x); }); loin = []; }
          else loin.shift();
        }
      }
      if (l) { lectures.push(l); if (lectures.length > GARDE) lectures.shift(); }
      else l = lectures[lectures.length - 1];
      var c = cible();
      if (!accroche) {
        dApp = c;
        cibles.push(c); if (cibles.length > 3) cibles.shift();
        if (lectures.length >= 5 && cibles.length === 3 && Math.abs(cibles[2] - cibles[1]) < 0.005 && Math.abs(cibles[2] - cibles[0]) < 0.005) accroche = true;
      } else {
        var e = c - dApp, pas = (Math.abs(e) > 0.012 ? PENTE_VITE : PENTE) * Math.max(0, l.p - tApp);
        dApp += Math.max(-pas, Math.min(pas, e));
      }
      tApp = l.p;
    }
    function decalage() { if (dApp === null) mesure(); return dApp === null ? 0 : dApp; }
    /** heure à donner au contexte audio pour qu'un son soit ENTENDU à l'heure t de l'horloge */
    function heureAudio(t) {
      if (dApp === null) mesure();
      if (dApp === null) return (ac ? ac.currentTime : 0) + Math.max(0, t - root.performance.now() / 1000);   // horloge du son illisible : au moins le bon délai
      return t + dApp;
    }
    function quand(t) { var a = ac.currentTime; var T = t == null ? a : heureAudio(t); return T < a ? a : T; }
    function garde(n, fin) {
      var x = { n: n, fin: fin };
      actifs.push(x);
      if (actifs.length > 64) actifs = actifs.filter(function (y) { return y.fin > ac.currentTime; });
      return x;
    }
    /**
     * À appeler sur un geste de l'élève (clic sur Commencer). Réveille le son, puis attend que l'horloge du son AVANCE et soit
     * stable (accrochage) : la promesse est tenue à ce moment-là avec true, ou avec false au bout de attenteMax ms (8 s par défaut)
     * si le son n'a toujours pas démarré. Rien de ce qui a été lu avant n'est gardé.
     */
    function pret(attenteMax) {
      var c = contexte();
      if (!c) return Promise.resolve(false);
      oublie();
      return new Promise(function (ok) {
        var fait = false, t0 = root.performance.now(), limite = attenteMax == null ? 8000 : attenteMax, minuterie = null;
        function fin(v) { if (fait) return; fait = true; if (minuterie !== null) root.clearInterval(minuterie); ok(v); }
        function pas() {
          if (fait) return;
          mesure();
          if (accroche) { fin(true); return; }
          if (root.performance.now() - t0 >= limite) fin(false);
        }
        minuterie = root.setInterval(pas, 25); pas();
      });
    }
    /** pour le dépannage : ce que le navigateur dit de sa sortie audio, et la qualité des lectures de l'horloge */
    function diag() {
      if (!ac) return { etat: "absent" };
      var ds = lectures.map(function (l) { return l.d; });
      return { etat: ac.state, exact: exact, accroche: accroche, avance: ac.currentTime > 0, lectures: ds.length, dispersionMs: ds.length ? Math.round((Math.max.apply(null, ds) - Math.min.apply(null, ds)) * 1000) : null,
               sortieMs: ac.outputLatency == null ? null : Math.round(ac.outputLatency * 1000), baseMs: ac.baseLatency == null ? null : Math.round(ac.baseLatency * 1000),
               frequence: ac.sampleRate || null };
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

    // ---------------------------------------------------------------- instruments du son de la frappe
    // Chaque instrument est un petit son calculé une fois (quelques dixièmes de seconde), puis rejoué tel quel : rien à fabriquer
    // au moment de la frappe, le son part tout de suite.
    var tampons = {};
    function tampon(nom) {
      if (tampons[nom]) return tampons[nom];
      if (!ac || !ac.createBuffer || !ac.createBufferSource || !DUREES[nom]) return null;
      var fe = ac.sampleRate || 44100, d = ondes(nom, fe);
      var b = ac.createBuffer(1, d.length, fe);
      b.getChannelData(0).set(d);
      tampons[nom] = b;
      return b;
    }
    /**
     * son d'une frappe avec l'instrument choisi ; t = null : tout de suite. midi (piano seulement) : hauteur voulue, sinon le do du
     * piano. Sans instrument connu, ou sur un navigateur qui ne sait pas rejouer un son calculé : le « tac » habituel.
     */
    function frappe(t, instrument, volume, midi) {
      if (!contexte()) return;
      var b = tampon(instrument);
      if (!b) { tac(t, volume); return; }
      var T = quand(t), src = ac.createBufferSource(), g = ac.createGain(), taux = 1;
      src.buffer = b;
      if (instrument === "piano" && midi != null) { taux = Math.pow(2, (midi - 72) / 12); try { src.playbackRate.value = taux; } catch (e) { taux = 1; } }
      g.gain.value = Math.max(0, volume == null ? 0.5 : volume) * GAINS[instrument];
      src.connect(g); g.connect(sortie); src.start(T); garde(src, T + DUREES[instrument] / taux);
    }
    /** calcule d'avance le son de la frappe : rien à fabriquer au premier appui */
    function prepare(instrument) { if (contexte()) tampon(instrument); }
    return { contexte: contexte, pret: pret, prepare: prepare, regleVolume: regleVolume, mesure: mesure, heureAudio: heureAudio, decalage: decalage,
             clic: clic, tac: tac, note: note, frappe: frappe, coupe: coupe, diag: diag, oublie: oublie,
             exact: function () { return exact; }, latence: function () { return ac ? (ac.outputLatency || ac.baseLatency || 0) : 0; },
             etat: function () { return ac ? ac.state : "absent"; } };
  }

  // ------------------------------------------------------------------
  // 4. Instruments : la forme du son de chacun (calcul pur, sans navigateur : essayé dans node)
  // ------------------------------------------------------------------
  var INSTRUMENTS = [{ cle: "bois", nom: "Blocco di legno" }, { cle: "claves", nom: "Claves" }, { cle: "piano", nom: "Pianoforte" },
                     { cle: "tambour", nom: "Tamburo" }, { cle: "cloche", nom: "Campanaccio" }];
  var DUREES = { bois: 0.2, claves: 0.22, piano: 1, tambour: 0.3, cloche: 0.45 };      // secondes
  var GAINS = { bois: 1, claves: 0.8, piano: 0.9, tambour: 1, cloche: 0.7 };              // pour que tous paraissent aussi forts
  /** les échantillons d'un instrument à la fréquence fe : Float32Array entre −0,9 et 0,9, qui commence et finit à zéro */
  function ondes(nom, fe) {
    var n = Math.floor(fe * DUREES[nom]), d = new Float32Array(n), DP = 2 * Math.PI, i, t, k, g = 12345, pic = 0;
    function bruit() { g = (g * 16807) % 2147483647; return g / 1073741823.5 - 1; }       // bruit toujours le même : le son ne change pas d'une fois à l'autre
    var b1 = 0, b2 = 0;
    for (i = 0; i < n; i++) {
      t = i / fe;
      var v = 0, br = bruit();
      if (nom === "bois") {                                    // coup sec et creux : deux sons qui s'éteignent vite + le choc
        v = 0.9 * Math.sin(DP * 880 * t) * Math.exp(-t / 0.03) + 0.5 * Math.sin(DP * 1790 * t) * Math.exp(-t / 0.018) + 0.35 * br * Math.exp(-t / 0.004);
      } else if (nom === "claves") {                           // deux bâtons : son aigu, très court
        v = Math.sin(DP * 2480 * t) * Math.exp(-t / 0.035) + 0.25 * Math.sin(DP * 4960 * t) * Math.exp(-t / 0.012) + 0.2 * br * Math.exp(-t / 0.002);
      } else if (nom === "piano") {                            // corde frappée (do, 523 Hz) : dix harmoniques, les aigus s'éteignent d'abord
        for (k = 1; k <= 10; k++) v += Math.pow(k, -1.25) * Math.sin(DP * 523.25 * k * Math.sqrt(1 + 0.0005 * k * k) * t) * Math.exp(-t * (1 + 0.35 * (k - 1)) / 0.42);
        b1 += 0.25 * (br - b1); v += 0.5 * b1 * Math.exp(-t / 0.006);                       // le marteau
      } else if (nom === "tambour") {                          // caisse claire : la peau (son qui descend un peu) + le timbre (souffle).
        // Pas de son très grave : le petit haut-parleur d'un téléphone ne le ferait pas entendre.
        v = 0.7 * Math.sin(DP * (185 * t + 75 * 0.02 * (1 - Math.exp(-t / 0.02)))) * Math.exp(-t / 0.07) + 0.35 * Math.sin(DP * 330 * t) * Math.exp(-t / 0.045);
        b2 += 0.6 * (br - b2); v += 0.6 * b2 * Math.exp(-t / 0.06);
      } else if (nom === "cloche") {                           // cloche de vache : deux sons « carrés » qui ne s'accordent pas
        var env = 0.6 * Math.exp(-t / 0.02) + 0.4 * Math.exp(-t / 0.16);
        for (k = 1; k <= 5; k += 2) v += (Math.sin(DP * 540 * k * t) + 0.8 * Math.sin(DP * 800 * k * t)) / k;
        v *= env;
      }
      v *= Math.min(1, t / 0.0015) * Math.min(1, (n - 1 - i) / (0.02 * fe));              // départ en 1,5 ms (pas de claquement), fin en fondu
      d[i] = v; if (Math.abs(v) > pic) pic = Math.abs(v);
    }
    if (pic > 0) for (i = 0; i < n; i++) d[i] *= 0.9 / pic;
    return d;
  }

  RT.moteur = { horlogeReelle: horlogeReelle, horlogeSimulee: horlogeSimulee, cree: cree, sons: sons, INSTRUMENTS: INSTRUMENTS, ondes: ondes };
  if (typeof module !== "undefined" && module.exports) module.exports = RT.moteur;
})(typeof window !== "undefined" ? window : globalThis);
