// GÉNÉRÉ par traduction/traduire.cjs à partir de rythme/js/rt-exercices.js : ne pas modifier à la main.
/* ==========================================================================
   Rhythm Trainer — rt-exercices.js  (7/8 : exercices, partitions importées, scores)
   - exercices du livre : window.RT_POZZOLI (donnees/pozzoli.js, fichier généré) ;
   - partitions importées : gardées dans le navigateur (localStorage) si elles
     sont petites, sinon seulement le temps de la visite ;
   - réglages, vitesse choisie par exercice, meilleur score et historique.
   Tout reste sur l'appareil : rien n'est envoyé nulle part.
   Sans navigateur (tests node), les données vont dans une mémoire provisoire.
   ========================================================================== */
(function (root) {
  "use strict";
  var RT = root.RT = root.RT || {};

  var PREFIXE = "rt.", MAX_IMPORT = 600000, MAX_IMPORTS = 12, MAX_HISTORIQUE = 30;

  function memoire() {
    var m = {};
    return { getItem: function (k) { return Object.prototype.hasOwnProperty.call(m, k) ? m[k] : null; },
             setItem: function (k, v) { m[k] = String(v); }, removeItem: function (k) { delete m[k]; }, provisoire: true };
  }
  function stockageDuNavigateur() {
    try {
      var ls = root.localStorage;
      if (!ls) return null;
      ls.setItem(PREFIXE + "essai", "1"); ls.removeItem(PREFIXE + "essai");
      return ls;
    } catch (e) { return null; }                             // navigation privée, stockage interdit…
  }

  /** empreinte courte d'un texte (FNV-1a, 32 bits) : sert d'identifiant à une partition importée */
  function empreinte(s) {
    var h = 0x811c9dc5;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    return (h >>> 0).toString(36);
  }

  function cree(opts) {
    opts = opts || {};
    var S = opts.stockage || stockageDuNavigateur() || memoire();
    var enSession = {}, fichesSession = {};                   // partitions de la visite en cours (XML + fiche)

    function lit(cle, defaut) {
      try { var v = S.getItem(PREFIXE + cle); return v == null ? defaut : JSON.parse(v); } catch (e) { return defaut; }
    }
    function ecrit(cle, valeur) {
      try { S.setItem(PREFIXE + cle, JSON.stringify(valeur)); return true; } catch (e) { return false; }
    }
    function efface(cle) { try { S.removeItem(PREFIXE + cle); } catch (e) { /* rien */ } }

    // ---------------------------------------------------------------- exercices du livre
    function livre() {
      return (root.RT_POZZOLI || []).map(function (e) {
        return { id: e.id, type: "livre", num: e.num, page: e.page, titre: e.titre || ("Pozzoli n° " + e.num), sujet: e.sujet || "", unite: e.unite || "",
                 hauteurs: !!e.hauteurs, anomalies: e.anomalies || "", vitesse: e.vitesse || "", source: e.source || "", chiffrage: e.chiffrage || "", mesures: e.mesures || 0 };
      });
    }
    /** gammes et petits enchaînements avec de vraies notes (donnees/gammes.js, écrits pour l'application : ils ne viennent d'aucun livre) */
    function gammes() {
      return (root.RT_GAMMES || []).map(function (e) {
        return { id: e.id, type: "gamme", num: e.num, titre: e.titre || ("Scala " + e.num), sujet: e.sujet || "", hauteurs: true, anomalies: "", vitesse: "",
                 chiffrage: e.chiffrage || "", mesures: e.mesures || 0 };
      });
    }
    /** phrases qui disent quels exercices du livre manquent, et pourquoi (écrites par maj_exercices.py) */
    function absents() { return (root.RT_POZZOLI_ABSENTS || []).slice(); }
    /** exercices du livre rangés par page : [{ page, exercices: [...] }] */
    function livreParPage() {
      var pages = {}, ordre = [];
      livre().forEach(function (e) { if (!pages[e.page]) { pages[e.page] = []; ordre.push(e.page); } pages[e.page].push(e); });
      ordre.sort(function (a, b) { return a - b; });
      return ordre.map(function (p) { return { page: p, exercices: pages[p].sort(function (a, b) { return a.num - b.num; }) }; });
    }

    // ---------------------------------------------------------------- partitions importées
    function gardees() { var l = lit("imports", []); return Array.isArray(l) ? l : []; }
    /** partitions importées : celles gardées dans le navigateur + celles de la visite en cours, la plus récente d'abord */
    function imports() {
      var l = gardees(), vus = {};
      l.forEach(function (x) { vus[x.id] = 1; });
      Object.keys(fichesSession).forEach(function (id) { if (!vus[id]) l.push(fichesSession[id]); });
      return l.sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; });
    }

    /**
     * Ajoute (ou retrouve) une partition importée.
     * → { id, garde : true si elle sera encore là à la prochaine visite, raison }
     */
    function ajouteImport(nomFichier, xml, titre) {
      var id = "import_" + empreinte(xml) + "_" + xml.length.toString(36);
      var liste = gardees().filter(function (x) { return x.id !== id; });
      var fiche = { id: id, type: "import", titre: titre || nomFichier || "Spartito", nom: nomFichier || "", date: new Date().toISOString(), taille: xml.length, garde: false };
      enSession[id] = xml;
      var raison = "";
      if (S.provisoire) raison = "Questo browser non permette di conservare gli spartiti: resterà fino alla chiusura della pagina.";
      else if (xml.length > MAX_IMPORT) raison = "Spartito troppo grande per essere conservato nel browser: bisognerà riaprirlo alla prossima visita.";
      else {
        var ok = ecrit("import." + id, xml), essais = 0;
        while (!ok && essais++ < MAX_IMPORTS) {              // plus de place : on enlève la plus ancienne partition gardée
          var vieux = null;
          liste.forEach(function (x) { if (x.garde && (!vieux || x.date <= vieux.date)) vieux = x; });   // liste : la plus récente d'abord
          if (!vieux) break;
          efface("import." + vieux.id); vieux.garde = false;
          if (fichesSession[vieux.id]) fichesSession[vieux.id].garde = false;
          ok = ecrit("import." + id, xml);
        }
        fiche.garde = ok;
        if (!ok) raison = "Non c'è più spazio nel browser: lo spartito resterà fino alla chiusura della pagina.";
      }
      liste.unshift(fiche); fichesSession[id] = fiche;
      // la liste enregistrée ne contient que les partitions relisibles plus tard (les autres disparaissent avec la page)
      var reste = liste.filter(function (x) { return x.garde; });
      while (reste.length > MAX_IMPORTS) { var x = reste.pop(); efface("import." + x.id); if (fichesSession[x.id]) fichesSession[x.id].garde = false; }
      ecrit("imports", reste);
      return { id: id, garde: fiche.garde, raison: raison, fiche: fiche };
    }
    function xmlDe(id) {
      if (enSession[id] != null) return enSession[id];
      var livreBrut = root.RT_POZZOLI || [];
      for (var i = 0; i < livreBrut.length; i++) if (livreBrut[i].id === id) return livreBrut[i].xml;
      var G = root.RT_GAMMES || [];
      for (var j = 0; j < G.length; j++) if (G[j].id === id) return G[j].xml;
      var v = lit("import." + id, null);
      return typeof v === "string" ? v : null;
    }
    function supprimeImport(id) {
      delete enSession[id]; delete fichesSession[id];
      efface("import." + id); efface("exo." + id); efface("scores." + id + ".1"); efface("scores." + id + ".2");
      ecrit("imports", gardees().filter(function (x) { return x.id !== id; }));
    }

    // ---------------------------------------------------------------- réglages
    // calibreLe : jour du dernier réglage du décalage de l'appareil ("" = jamais) ; calibrageVu : l'élève a répondu « plus tard » ;
    // instrument : son de la frappe (bois, claves, piano, tambour, cloche) ; sonFrappes = false : « Aucun son » ;
    // aideVisuelle : barre de lecture, note surlignée et couleurs pendant le jeu (non par défaut : seul le point sous la note) ;
    // v : version des réglages gardés (3 depuis le 28/12/2026)
    var REGLAGES_DEFAUT = { niveau: "normal", latenceMs: 0, exigerAlterations: true, jugerDurees: true, metronome: true, sonFrappes: true, instrument: "bois",
                            aideVisuelle: false, anneau: true, vibration: false,
                            sonNotes: true,                 // pendant le jeu, chaque note de la partition est jouée à son heure (demande de l'owner, 30/12/2026)
                            // voix : dire le nom des notes au micro (mode « Rythme + notes ») ; latenceVoixMs : retard du micro, mesuré à part
                            voix: false, latenceVoixMs: 60, voixRegleLe: "",
                            volume: 0.8, zoom: 0, affichage: "origine", calibreLe: "", calibrageVu: false,
                            latenceSonMs: null,             // retard du son seul, mesuré par le réglage : sert à l'image (voir latImageS dans rt-app.js)
                            repare: 1,                      // 1 : décalage faussé par les erreurs de l'élève (29/12/2026) remis à la valeur mesurée
                            v: 3 };
    /** téléphone ou tablette : le doigt est le pointeur principal */
    function tactile() { try { return !!(root.matchMedia && root.matchMedia("(pointer: coarse)").matches); } catch (e) { return false; } }
    function reglages() {
      var r = lit("reglages", {}), o = {}, k;
      if (!r || typeof r !== "object") r = {};
      function garde(c) { return Object.prototype.hasOwnProperty.call(r, c); }
      for (k in REGLAGES_DEFAUT) o[k] = garde(k) ? r[k] : REGLAGES_DEFAUT[k];
      // Son de la frappe : demandé partout par l'owner le 28/12/2026, avec le choix de l'instrument. Il avait été coupé au départ sur
      // les téléphones le 27/12 (version 2), parce qu'il y sort avec un retard que la page ne peut pas enlever : pour des réglages
      // gardés avant la version 3, il est donc remis une fois. L'élève peut choisir « Aucun son », et ce choix est gardé.
      if (!(r.v >= 3)) o.sonFrappes = true;
      o.sonFrappes = !!o.sonFrappes; o.aideVisuelle = !!o.aideVisuelle; o.anneau = o.anneau !== false; o.sonNotes = o.sonNotes !== false;
      o.instrument = typeof o.instrument === "string" && o.instrument ? o.instrument : "bois";
      o.v = 3; o.calibreLe = typeof o.calibreLe === "string" ? o.calibreLe : ""; o.calibrageVu = !!o.calibrageVu; o.vibration = !!o.vibration;
      if (!RT.score || !RT.score.NIVEAUX[o.niveau]) o.niveau = "normal";
      o.latenceMs = Math.max(-150, Math.min(500, Math.round(+o.latenceMs || 0)));
      o.latenceSonMs = o.latenceSonMs != null && isFinite(+o.latenceSonMs) ? Math.max(-150, Math.min(500, Math.round(+o.latenceSonMs))) : null;
      if (!(r.repare >= 1) && o.latenceSonMs != null) o.latenceMs = o.latenceSonMs;
      o.repare = 1;
      o.voix = !!o.voix; o.voixRegleLe = typeof o.voixRegleLe === "string" ? o.voixRegleLe : "";
      o.latenceVoixMs = Math.max(-150, Math.min(700, Math.round(isFinite(+o.latenceVoixMs) ? +o.latenceVoixMs : 60)));
      return o;
    }
    function enregistreReglages(r) { return ecrit("reglages", r); }
    /** ce que l'élève a choisi pour CET exercice : vitesse, mode, partie, voix */
    function prefs(id) { var p = lit("exo." + id, {}); return p && typeof p === "object" ? p : {}; }
    function enregistrePrefs(id, p) { return ecrit("exo." + id, p); }

    // ---------------------------------------------------------------- scores
    function scores(id, mode) {
      var s = lit("scores." + id + "." + (mode === 2 ? 2 : 1), null);
      if (!s || typeof s !== "object") s = {};
      return { meilleur: s.meilleur || null, historique: Array.isArray(s.historique) ? s.historique : [] };
    }
    /**
     * entree : { score, etoiles, precision, notes, bpm, niveau, partiel : null | [de, a] }
     * Le meilleur score ne compte que les exercices joués EN ENTIER.
     * → { meilleur, record : true si c'est un nouveau meilleur score, precedent }
     */
    function ajouteScore(id, mode, entree) {
      var s = scores(id, mode), e = {}, k;
      for (k in entree) e[k] = entree[k];
      e.date = e.date || new Date().toISOString();
      s.historique.unshift(e);
      if (s.historique.length > MAX_HISTORIQUE) s.historique.length = MAX_HISTORIQUE;
      var precedent = s.meilleur, record = false;
      if (!e.partiel && (!s.meilleur || e.score > s.meilleur.score)) { s.meilleur = e; record = true; }
      ecrit("scores." + id + "." + (mode === 2 ? 2 : 1), s);
      return { meilleur: s.meilleur, record: record, precedent: precedent };
    }
    function effaceScores(id) { efface("scores." + id + ".1"); efface("scores." + id + ".2"); }

    return { livre: livre, livreParPage: livreParPage, gammes: gammes, absents: absents, imports: imports, ajouteImport: ajouteImport, xmlDe: xmlDe, supprimeImport: supprimeImport,
             reglages: reglages, enregistreReglages: enregistreReglages, tactile: tactile, prefs: prefs, enregistrePrefs: enregistrePrefs,
             scores: scores, ajouteScore: ajouteScore, effaceScores: effaceScores, provisoire: !!S.provisoire };
  }

  RT.exercices = { cree: cree, memoire: memoire, empreinte: empreinte, MAX_IMPORT: MAX_IMPORT, MAX_IMPORTS: MAX_IMPORTS, MAX_HISTORIQUE: MAX_HISTORIQUE };
  if (typeof module !== "undefined" && module.exports) module.exports = RT.exercices;
})(typeof window !== "undefined" ? window : globalThis);
