/* ==========================================================================
   Rhythm Trainer — rt-entrees.js  (4/8 : frappes de l'élève)
   Clavier (par position des touches : event.code), souris et doigt (pointer
   events). Ce fichier ne juge rien : il transmet « appui » et « relâchement »
   avec l'HEURE DE L'ÉVÉNEMENT (event.timeStamp, même échelle que
   performance.now()), jamais l'heure à laquelle le code s'exécute.

   Mode rythme   : Espace, n'importe quelle lettre ou chiffre, ou le grand bouton.
   Mode solfège  : rangée  A S D F G H J  = DO RÉ MI FA SOL LA SI
                   rangée  W E   T Y U    = les touches noires (♯ / ♭)
                   chiffres 1 à 7         = DO … SI ; ou les boutons à l'écran.
   Reconnaissance vocale : NON branchée (voir RT.entrees.voix plus bas).
   ========================================================================== */
(function (root) {
  "use strict";
  var RT = root.RT = root.RT || {};

  var NOMS = ["DO", "RÉ", "MI", "FA", "SOL", "LA", "SI"], DEMI = [0, 2, 4, 5, 7, 9, 11];
  var BLANCHES = { KeyA: 0, KeyS: 1, KeyD: 2, KeyF: 3, KeyG: 4, KeyH: 5, KeyJ: 6,
                   Digit1: 0, Digit2: 1, Digit3: 2, Digit4: 3, Digit5: 4, Digit6: 5, Digit7: 6,
                   Numpad1: 0, Numpad2: 1, Numpad3: 2, Numpad4: 3, Numpad5: 4, Numpad6: 5, Numpad7: 6 };
  var NOIRES = { KeyW: 1, KeyE: 3, KeyT: 6, KeyY: 8, KeyU: 10 };          // demi-ton dans l'octave (0 = do)
  var TOUCHE_DE_NOIRE = { 1: "KeyW", 3: "KeyE", 6: "KeyT", 8: "KeyY", 10: "KeyU" };
  var TOUCHE_DE_BLANCHE = ["KeyA", "KeyS", "KeyD", "KeyF", "KeyG", "KeyH", "KeyJ"];

  function etiquette(nom, alter) { return NOMS[nom] + (alter > 0 ? "♯♯".slice(0, alter) : alter < 0 ? "♭♭".slice(0, -alter) : ""); }
  function noteNaturelle(nom) { return { nom: nom, alter: 0, pc: DEMI[nom], etiquette: NOMS[nom] }; }
  /** touche noire sans indication de la partition : on la nomme en dièse (DO♯, RÉ♯, FA♯, SOL♯, LA♯) */
  function noteNoire(pc) { var nom = DEMI.indexOf(pc - 1); return { nom: nom, alter: 1, pc: pc, etiquette: etiquette(nom, 1) }; }

  function estSaisie(el) {
    if (!el || !el.tagName) return false;
    var t = el.tagName;
    return t === "INPUT" || t === "TEXTAREA" || t === "SELECT" || el.isContentEditable;
  }
  function estToucheDeJeu(code) { return code === "Space" || /^(Key[A-Z]|Digit[0-9]|Numpad[0-9])$/.test(code); }

  /**
   * opts : { horloge (RT.moteur.horlogeReelle()),
   *          actif()        → true quand les frappes doivent être prises (jeu ou réglage en cours),
   *          mode()         → 1 | 2,
   *          surAppui({ cle, t, note | null, source }),   note = { nom, alter, pc, etiquette }
   *          surRelache({ cle, t }),
   *          surCommande('pause' | 'demarrer') }
   */
  function cree(opts) {
    var H = opts.horloge, enfoncees = {}, alterations = {}, attache = false, pads = [];

    /** les ♯ / ♭ de la partition : la touche noire porte alors le nom écrit sur la partition (SI♭ plutôt que LA♯) */
    function regleAlterations(liste) {
      alterations = {};
      (liste || []).forEach(function (a) { if (alterations[a.pc] == null) alterations[a.pc] = { nom: a.nom, alter: a.alter, pc: a.pc, etiquette: a.etiquette }; });
    }
    function noteDeTouche(code) {
      if (BLANCHES[code] != null) return noteNaturelle(BLANCHES[code]);
      if (NOIRES[code] != null) return alterations[NOIRES[code]] || noteNoire(NOIRES[code]);
      return null;
    }

    function surKeyDown(ev) {
      if (ev.ctrlKey || ev.altKey || ev.metaKey) return;
      if (estSaisie(ev.target)) return;                                   // on tape un nombre dans un réglage : pas une frappe
      var code = ev.code;
      if (code === "Escape") { if (opts.surCommande && opts.actif()) { ev.preventDefault(); opts.surCommande("pause"); } return; }
      if (!opts.actif()) {
        if (code === "Enter" && opts.surCommande && !(ev.target && ev.target.tagName === "BUTTON") && !(ev.target && ev.target.tagName === "A")) { ev.preventDefault(); opts.surCommande("demarrer"); }
        return;
      }
      if (!estToucheDeJeu(code)) return;
      ev.preventDefault();                                                // pas de défilement de page, pas de bouton activé par Espace
      if (ev.repeat || enfoncees[code]) return;                           // touche tenue : une seule frappe
      var note = null;
      if (opts.mode() === 2) { note = noteDeTouche(code); if (!note) return; }
      enfoncees[code] = true;
      opts.surAppui({ cle: "k:" + code, t: H.deEvenement(ev.timeStamp), note: note, source: "clavier" });
    }
    function surKeyUp(ev) {
      var code = ev.code;
      if (!enfoncees[code]) return;
      delete enfoncees[code];
      if (ev.preventDefault) ev.preventDefault();                         // sinon Espace « clique » le bouton qui a le focus
      opts.surRelache({ cle: "k:" + code, t: H.deEvenement(ev.timeStamp) });
    }
    /** fenêtre qui perd la main : on relâche tout (sinon une note resterait « tenue ») */
    function relacheTout() {
      var t = H.maintenant();
      Object.keys(enfoncees).forEach(function (code) { delete enfoncees[code]; opts.surRelache({ cle: "k:" + code, t: t }); });
      pads.forEach(function (p) { Object.keys(p.doigts).forEach(function (id) { delete p.doigts[id]; opts.surRelache({ cle: "p:" + p.nom + ":" + id, t: t }); }); p.el.classList.remove("rt-enfonce"); });
    }

    /**
     * Un bouton (ou le grand pavé) à l'écran. note() → { nom, alter, pc, etiquette } ou null (mode rythme).
     * Rend une fonction qui retire les écouteurs.
     */
    function pave(el, nom, note) {
      var p = { el: el, nom: nom, doigts: {} };
      function bas(ev) {
        if (ev.button != null && ev.button > 0) return;                   // clic droit, molette : non
        if (!opts.actif()) return;
        ev.preventDefault();
        if (p.doigts[ev.pointerId]) return;
        p.doigts[ev.pointerId] = true;
        try { el.setPointerCapture(ev.pointerId); } catch (e) { /* pointeur déjà parti */ }
        el.classList.add("rt-enfonce");
        opts.surAppui({ cle: "p:" + nom + ":" + ev.pointerId, t: H.deEvenement(ev.timeStamp), note: note ? note() : null, source: ev.pointerType === "touch" ? "doigt" : "souris" });
      }
      function haut(ev) {
        if (!p.doigts[ev.pointerId]) return;
        delete p.doigts[ev.pointerId];
        if (!Object.keys(p.doigts).length) el.classList.remove("rt-enfonce");
        opts.surRelache({ cle: "p:" + nom + ":" + ev.pointerId, t: H.deEvenement(ev.timeStamp) });
      }
      function rien(ev) { ev.preventDefault(); }
      el.addEventListener("pointerdown", bas);
      el.addEventListener("pointerup", haut);
      el.addEventListener("pointercancel", haut);
      el.addEventListener("lostpointercapture", haut);
      el.addEventListener("contextmenu", rien);
      pads.push(p);
      return function () {
        el.removeEventListener("pointerdown", bas); el.removeEventListener("pointerup", haut);
        el.removeEventListener("pointercancel", haut); el.removeEventListener("lostpointercapture", haut);
        el.removeEventListener("contextmenu", rien);
        pads = pads.filter(function (x) { return x !== p; });
      };
    }

    function brancheClavier(cible) {
      if (attache) return;
      attache = true;
      cible = cible || root;
      cible.addEventListener("keydown", surKeyDown, true);
      cible.addEventListener("keyup", surKeyUp, true);
      cible.addEventListener("blur", relacheTout);
    }

    return { brancheClavier: brancheClavier, pave: pave, regleAlterations: regleAlterations, noteDeTouche: noteDeTouche, relacheTout: relacheTout,
             /** pour les tests : simule un événement clavier */
             _keydown: surKeyDown, _keyup: surKeyUp };
  }

  /**
   * Lettre gravée sur chaque touche pour CE clavier (AZERTY, QWERTY…), quand le navigateur sait le dire.
   * → Promise<{ KeyA: "A", … }> ; sans réponse du navigateur, on rend les lettres d'un clavier QWERTY.
   */
  function libellesTouches() {
    var defaut = {};
    TOUCHE_DE_BLANCHE.concat(Object.keys(NOIRES)).forEach(function (c) { defaut[c] = c.slice(3); });
    try {
      var nav = root.navigator;
      if (nav && nav.keyboard && nav.keyboard.getLayoutMap) {
        return nav.keyboard.getLayoutMap().then(function (carte) {
          var o = {};
          Object.keys(defaut).forEach(function (c) { var v = carte.get(c); o[c] = v ? v.toUpperCase() : defaut[c]; });
          return o;
        }, function () { return defaut; });
      }
    } catch (e) { /* navigateur sans cette fonction */ }
    return Promise.resolve(defaut);
  }

  /**
   * RECONNAISSANCE VOCALE — NON FAITE, volontairement.
   * Pourquoi : (1) l'outil des navigateurs (SpeechRecognition) envoie la voix à un service extérieur ;
   *            (2) il rend le mot reconnu avec un retard variable et sans l'instant exact où il a été dit :
   *                impossible de juger le rythme à quelques dizaines de millisecondes près.
   * Point d'entrée prévu pour un moteur LOCAL (dans la page, sans réseau) : il devra appeler
   *   surAppui({ cle: "v:" + n, t: <heure du début du mot, horloge performance.now()/1000>, note, source: "voix" })
   *   puis surRelache({ cle: "v:" + n, t: <heure de fin du mot> }).
   */
  var voix = {
    disponible: false,
    raison: "La reconnaissance vocale n'est pas branchée : l'outil du navigateur envoie la voix à un service extérieur et ne donne pas l'instant exact de chaque mot.",
    demarre: function () { throw new Error(voix.raison); },
    arrete: function () { /* rien à arrêter */ }
  };

  RT.entrees = { cree: cree, libellesTouches: libellesTouches, voix: voix, NOMS: NOMS, DEMI: DEMI,
                 TOUCHE_DE_BLANCHE: TOUCHE_DE_BLANCHE, TOUCHE_DE_NOIRE: TOUCHE_DE_NOIRE,
                 noteNaturelle: noteNaturelle, noteNoire: noteNoire, estToucheDeJeu: estToucheDeJeu };
  if (typeof module !== "undefined" && module.exports) module.exports = RT.entrees;
})(typeof window !== "undefined" ? window : globalThis);
