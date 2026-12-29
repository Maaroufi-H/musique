/* ==========================================================================
   Rhythm Trainer — rt-partition.js  (6/8 : la partition à l'écran)
   Dessin par OpenSheetMusicDisplay (déjà présent sur le site), puis :
   - correspondance entre chaque attaque de l'exercice et la note dessinée ;
   - note en cours surlignée, tête de lecture qui avance ;
   - couleurs des résultats sur les notes, croix des frappes en trop,
     mesures difficiles teintées, détail au clic sur une note.
   OSMD ne reçoit jamais qu'UNE partie (voir RT.xml.partieSeule) : la portée
   n° p de la partie est donc la portée n° p du dessin.
   ========================================================================== */
(function (root) {
  "use strict";
  var RT = root.RT = root.RT || {};

  // ------------------------------------------------------------------
  // Petites fonctions sans écran (testées dans node)
  // ------------------------------------------------------------------
  /** clé d'une note dessinée : portée | mesure | place dans la mesure (en noires) | voix */
  function cle(portee, mesure, pos, voix) { return portee + "|" + mesure + "|" + (Math.round(pos * 10000) / 10000).toFixed(4) + "|" + voix; }

  /** repères [{ q, x }] triés par q → abscisse de la position q (interpolation ; bornée aux extrémités) */
  function xA(reperes, q) {
    var n = reperes.length;
    if (!n) return 0;
    if (q <= reperes[0].q) return reperes[0].x;
    for (var k = 1; k < n; k++) {
      if (q <= reperes[k].q) {
        var a = reperes[k - 1], b = reperes[k];
        return b.q - a.q > 1e-9 ? a.x + (b.x - a.x) * (q - a.q) / (b.q - a.q) : b.x;
      }
    }
    return reperes[n - 1].x;
  }
  /** range des repères : triés, un seul par position, abscisses jamais décroissantes */
  function rangeReperes(liste) {
    var tri = liste.slice().sort(function (a, b) { return a.q - b.q || a.x - b.x; }), sortie = [];
    tri.forEach(function (r) {
      var d = sortie[sortie.length - 1];
      if (d && Math.abs(d.q - r.q) < 1e-6) return;
      if (d && r.x < d.x) r = { q: r.q, x: d.x };
      sortie.push(r);
    });
    return sortie;
  }
  /** taille de dessin conseillée pour une largeur d'écran (px) */
  function zoomPour(largeur) { return largeur >= 1000 ? 1 : largeur >= 700 ? 0.9 : largeur >= 480 ? 0.8 : 0.68; }

  var ETATS = ["parfait", "bon", "rate", "oubli", "fausse", "alteration", "modele"];

  // ------------------------------------------------------------------
  // La vue
  // ------------------------------------------------------------------
  /**
   * hote : élément qui recevra le dessin (position: relative)
   * opts : { surClic({ type: 'note', i } | { type: 'mesure', m }) }
   */
  function cree(hote, opts) {
    opts = opts || {};
    var doc = hote.ownerDocument;
    var zone = doc.createElement("div"); zone.className = "rt-osmd";
    var couche = doc.createElement("div"); couche.className = "rt-couche";
    var bande = doc.createElement("div"); bande.className = "rt-bande"; bande.hidden = true;
    var tete = doc.createElement("div"); tete.className = "rt-tete-lecture"; tete.hidden = true;
    var bulle = doc.createElement("div"); bulle.className = "rt-bulle"; bulle.hidden = true;
    // Le point sous la note. Il reste toujours dans la page, sur sa propre couche : on ne change que sa place et son opacité,
    // ce que le navigateur fait sans redessiner ni recalculer la page (important sur un téléphone lent).
    var temoinEl = doc.createElement("div"); temoinEl.className = "rt-temoin";
    // Le guide : un anneau qui passe sous chaque note À SON HEURE. Tout son trajet est donné d'avance au navigateur (animation de
    // « transform ») : il avance donc en mesure même si la page est occupée, et n'attend jamais la frappe de l'élève.
    var guideEl = doc.createElement("div"); guideEl.className = "rt-guide";
    var guideListe = null, guideAnim = null;
    var temoinDom = { visible: false, sorte: "", x: null, y: null, d: 0 };
    hote.textContent = ""; hote.appendChild(zone); hote.appendChild(couche);
    couche.appendChild(bande); couche.appendChild(tete); couche.appendChild(guideEl); couche.appendChild(temoinEl); hote.appendChild(bulle);

    var osmd = null, ex = null, uneLigne = false, zoom = 1, pret = false;
    var elements = [], positions = [], boites = [], reperes = [];
    var etats = {}, marques = [], teintes = {}, plageAB = null, durees = {};
    var elVersNote = null, courante = -1, rangeeVue = null, largeurDessin = 0;
    // discret : pendant le jeu, ni barre ni surlignage ni couleurs sur les notes (on les garde pour la fin) ; seul le point sous la note
    var discret = false, temoinVu = null, verif = 0;

    function cadre() { return hote.parentNode; }              // l'élément qui défile

    function options(xml) {
      return { autoResize: false, backend: "svg", drawTitle: false, drawSubtitle: false, drawComposer: false, drawLyricist: false,
               drawPartNames: false, drawPartAbbreviations: false, drawMeasureNumbers: true, drawMetronomeMarks: true,
               disableCursor: true, autoGenerateMultipleRestMeasuresFromRestMeasures: false,
               autoBeam: !/<beam[\s>]/.test(xml),                // partition sans ligatures écrites : OSMD les pose
               drawingParameters: "default" };
    }

    /**
     * Dessine la partition. xml : MusicXML d'UNE partie ; exercice : résultat de RT.modele.construit ;
     * o : { uneLigne : le XML est la vue « rythme sur une ligne », zoom }
     * → Promise<{ notes, trouvees }>
     */
    function affiche(xml, exercice, o) {
      o = o || {};
      ex = exercice; uneLigne = !!o.uneLigne; zoom = o.zoom > 0 ? o.zoom : zoomPour(hote.clientWidth || 800);
      etats = {}; marques = []; teintes = {}; durees = {}; plageAB = null; pret = false; courante = -1; rangeeVue = null;
      fermeBulle(); bande.hidden = true; tete.hidden = true; temoinVu = null; placeTemoin(); guide(null); videCouche();
      var O = root.opensheetmusicdisplay;
      if (!O || !O.OpenSheetMusicDisplay) return Promise.reject(new Error("Le dessin de partition n'a pas pu être chargé."));
      try {
        if (!osmd) osmd = new O.OpenSheetMusicDisplay(zone, options(xml)); else osmd.setOptions(options(xml));
      } catch (e) { osmd = null; zone.textContent = ""; return Promise.reject(e); }
      return Promise.resolve().then(function () { return osmd.load(xml); }).then(function () {
        dessine();
        var trouvees = 0;
        positions.forEach(function (p) { if (p) trouvees++; });
        return { notes: ex.evenements.length, trouvees: trouvees };
      }).catch(function (e) {                                 // lecture ou dessin impossible : on repart d'un outil neuf
        osmd = null; zone.textContent = ""; pret = false; elements = []; positions = []; boites = []; reperes = []; elVersNote = new Map();
        throw e;
      });
    }

    function dessine() {
      osmd.zoom = zoom;
      var R = osmd.EngravingRules || osmd.rules;               // lignes rapprochées : la ligne suivante doit tenir à l'écran pendant le jeu
      if (R) { R.MinSkyBottomDistBetweenSystems = 3; R.MinimumDistanceBetweenSystems = 4; R.PageTopMargin = 2; R.PageBottomMargin = 2; }
      osmd.render();
      largeurDessin = hote.clientWidth;
      releve(); pret = true;
      reapplique();
    }

    /** relève, après chaque dessin : notes dessinées de chaque attaque, rectangles des mesures, repères de la tête de lecture */
    function releve() {
      elements = []; positions = []; boites = []; reperes = []; elVersNote = new Map();
      var gs = osmd.GraphicSheet, ml = gs && gs.MeasureList;
      if (!ml) return;
      var rh = hote.getBoundingClientRect(), svgs = zone.querySelectorAll("svg"), u = 10 * osmd.zoom;
      if (!svgs.length) return;
      var index = new Map(), parMesure = [], decalages = [], porteeDe = new Map();

      // 1. rectangles des mesures + notes dessinées
      for (var m = 0; m < ml.length; m++) {
        var rangee = ml[m] || [], premier = null, dernier = null, rep = [];
        for (var s = 0; s < rangee.length; s++) {
          var gm = rangee[s];
          if (!gm) continue;
          if (!premier) premier = gm; dernier = gm;
          var yPortee = null;
          try { yPortee = gm.ParentStaffLine.PositionAndShape.AbsolutePosition.y; } catch (e0) { yPortee = null; }
          var ses = gm.staffEntries || [];
          for (var a = 0; a < ses.length; a++) {
            var se = ses[a], q;
            try { q = se.relInMeasureTimestamp.RealValue * 4; } catch (e1) { continue; }
            try { rep.push({ q: q, xu: se.PositionAndShape.AbsolutePosition.x }); } catch (e2) { /* pas de position */ }
            var gves = se.graphicalVoiceEntries || [];
            for (var b = 0; b < gves.length; b++) {
              var gns = gves[b].notes || [];
              for (var c = 0; c < gns.length; c++) {
                var gn = gns[c], sn = gn.sourceNote;
                if (!sn || (sn.isRest && sn.isRest()) || sn.IsGraceNote) continue;      // (les petites notes « cue » sont déjà écartées par le lecteur)
                if (yPortee != null && isFinite(yPortee)) porteeDe.set(gn, yPortee);
                var v = "1";
                try { v = String(sn.ParentVoiceEntry.ParentVoice.VoiceId); } catch (e3) { /* voix inconnue */ }
                var k = cle(s, m, q, v);
                if (!index.has(k)) index.set(k, []);
                index.get(k).push(gn);
                var k2 = cle(s, m, q, "*");                   // secours : même portée, même place, n'importe quelle voix
                if (!index.has(k2)) index.set(k2, []);
                index.get(k2).push(gn);
              }
            }
          }
        }
        parMesure[m] = rep;
        if (!premier) { boites[m] = null; continue; }
        try {
          var page = 0;
          try { page = premier.ParentMusicSystem.Parent.PageNumber - 1; } catch (e4) { page = 0; }
          var sv = svgs[page] || svgs[0], rs = sv.getBoundingClientRect(), ps = premier.PositionAndShape;
          var ys = ps.AbsolutePosition.y, yb;
          try { ys = premier.ParentStaffLine.PositionAndShape.AbsolutePosition.y; } catch (e5) { /* garde ys */ }
          yb = ys;
          try { yb = dernier.ParentStaffLine.PositionAndShape.AbsolutePosition.y; } catch (e6) { /* une seule portée */ }
          boites[m] = { m: m, x: rs.left - rh.left + ps.AbsolutePosition.x * u, y: rs.top - rh.top + (ys - 3.5) * u,
                        w: ps.Size.width * u, h: (11 + Math.max(0, yb - ys)) * u, ox: rs.left - rh.left, oy: rs.top - rh.top };
        } catch (e7) { boites[m] = null; }
      }

      // 2. attaques de l'exercice → notes dessinées
      function cherche(src) {
        var portee = uneLigne ? 0 : src.portee - 1, voix = uneLigne ? "1" : src.voix;
        return index.get(cle(portee, src.m, src.pos, voix)) || index.get(cle(portee, src.m, src.pos, "*")) || null;
      }
      var sansElement = [];
      ex.evenements.forEach(function (ev, i) {
        var liste = [], vus = [];
        ev.sources.forEach(function (src) {
          var g = cherche(src);
          if (!g) return;
          g.forEach(function (gn) {
            var el = null;
            try { el = gn.getSVGGElement && gn.getSVGGElement(); } catch (e) { el = null; }
            if (el && vus.indexOf(el) < 0) { vus.push(el); liste.push({ el: el, suite: src.suite, gn: gn }); }
            else if (!el && !src.suite && sansElement[i] == null) {      // dessinée, mais pas d'élément à colorier (tablature)
              var yu = null;
              try { yu = gn.PositionAndShape.AbsolutePosition.y; } catch (e2) { yu = null; }
              sansElement[i] = { src: src, yu: yu };
            }
          });
        });
        liste.sort(function (x, y) { return (x.suite ? 1 : 0) - (y.suite ? 1 : 0); });
        elements[i] = liste.map(function (x) { return x.el; });
        elements[i].forEach(function (el) { if (!elVersNote.has(el)) elVersNote.set(el, i); });
        positions[i] = null;
        if (liste.length) {
          try {
            var tetes = liste[0].el.querySelector(".vf-notehead") || liste[0].el, r = tetes.getBoundingClientRect();
            if (r.width > 0) positions[i] = { x: r.left - rh.left, y: r.top - rh.top, w: r.width, h: r.height };
          } catch (e) { positions[i] = null; }
        }
        var src0 = ev.sources[0], bo = boites[ev.mesure];
        if (positions[i] && bo && liste.length && porteeDe.has(liste[0].gn)) positions[i].bas = bo.oy + (porteeDe.get(liste[0].gn) + 7.5) * u;   // bas de SA portée
        if (positions[i] && bo && src0) {
          var rr = (parMesure[ev.mesure] || []).filter(function (x) { return Math.abs(x.q - src0.pos) < 1e-4; })[0];
          if (rr) decalages.push(positions[i].x + positions[i].w / 2 - (bo.ox + rr.xu * u));
        }
      });

      // 3. repères de la tête de lecture : place (en noires dans la mesure) → abscisse du centre des têtes de notes
      var dec = RT.score && RT.score.mediane ? RT.score.mediane(decalages) : 0;
      for (m = 0; m < ml.length; m++) {
        var bx = boites[m];
        if (!bx) { reperes[m] = []; continue; }
        var dq = ex.mesures[m] ? ex.mesures[m].dq : 0;
        var l = (parMesure[m] || []).map(function (x) { return { q: x.q, x: bx.ox + x.xu * u + dec }; })
          .filter(function (x) { return x.x >= bx.x - 2 && x.x <= bx.x + bx.w + 2; });
        l.push({ q: dq > 0 ? dq : 1e9, x: bx.x + bx.w });
        reperes[m] = rangeReperes(l);
      }

      // 4. attaques dessinées sans élément à colorier : une pastille de couleur sera posée à leur place
      sansElement.forEach(function (se, i) {
        if (!se || positions[i]) return;
        var b = boites[se.src.m];
        if (!b || !(reperes[se.src.m] || []).length) return;
        var x = xA(reperes[se.src.m], se.src.pos), y = se.yu != null && isFinite(se.yu) ? b.oy + se.yu * u : b.y + b.h / 2;
        positions[i] = { x: x - 6, y: Math.max(b.y, Math.min(b.y + b.h, y)) - 6, w: 12, h: 12, point: true };
      });
    }

    // ---------------------------------------------------------------- couleurs et marques
    function classeDe(el, etat) {
      ETATS.forEach(function (e) { el.classList.remove("rt-n-" + e); });
      if (etat) el.classList.add("rt-n-" + etat);
    }
    /** couleur d'une attaque : 'parfait' | 'bon' | 'rate' | 'oubli' | 'fausse' | 'alteration' | 'modele' | null */
    function colore(i, etat) {
      if (etat) etats[i] = etat; else delete etats[i];
      if (discret && etat) return;                            // pendant le jeu : la couleur est gardée, elle sera posée à la fin
      (elements[i] || []).forEach(function (el) { classeDe(el, etat); });
      posePoint(i);
    }
    /** note sans élément à colorier (tablature) : une pastille de la couleur du résultat */
    function posePoint(i) {
      var p = positions[i];
      if (!p || !p.point) return;
      var vieux = couche.querySelector('.rt-point[data-i="' + i + '"]');
      if (vieux) vieux.remove();
      if (!etats[i]) return;
      var d = doc.createElement("div");
      d.className = "rt-point rt-n-" + etats[i]; d.dataset.i = i;
      d.style.left = (p.x + p.w / 2) + "px"; d.style.top = (p.y + p.h / 2) + "px";
      couche.appendChild(d);
    }
    /** petit trait sous la note : durée trop courte ('courte') ou trop longue ('longue') */
    function marqueDuree(i, sorte) {
      if (sorte) durees[i] = sorte; else delete durees[i];
      poseDuree(i);
    }
    function poseDuree(i) {
      var vieux = couche.querySelector('.rt-duree[data-i="' + i + '"]');
      if (vieux) vieux.remove();
      var p = positions[i], sorte = durees[i];
      if (!p || !sorte || discret) return;
      var d = doc.createElement("div");
      d.className = "rt-duree rt-duree-" + sorte; d.dataset.i = i; d.textContent = sorte === "courte" ? "court" : "long";
      d.style.left = (p.x + p.w / 2) + "px"; d.style.top = ((boites[ex.evenements[i].mesure] || { y: p.y, h: 0 }).y + (boites[ex.evenements[i].mesure] || { h: 40 }).h - 4) + "px";
      couche.appendChild(d);
    }

    /** croix d'une frappe en trop, à la position q (en noires depuis le début de la partition) */
    function marqueTrop(q) {
      marques.push(q);
      poseMarque(q);
    }
    function lieu(q) {                                        // position → { m, x, boite }
      if (!ex) return null;
      var m = ex.mesureDe(q), b = boites[m];
      if (!b) return null;
      return { m: m, boite: b, x: xA(reperes[m] || [], q - ex.mesures[m].q) };
    }
    function poseMarque(q) {
      var l = lieu(q);
      if (!l || discret) return;
      var d = doc.createElement("div");
      d.className = "rt-trop"; d.textContent = "×"; d.title = "Frappe en trop";
      d.style.left = l.x + "px"; d.style.top = (l.boite.y + 2) + "px";
      couche.appendChild(d);
    }
    /** teinte d'une mesure : 'difficile' | null */
    function teinte(m, sorte) {
      if (sorte) teintes[m] = sorte; else delete teintes[m];
      poseTeintes();
    }
    /** mesures travaillées : celles en dehors de [a, b] sont voilées ; plage(null) = tout */
    function plage(a, b) { plages(a == null ? null : [[a, b]]); }
    /** plusieurs groupes de mesures travaillées : [[a, b], …] ; les autres mesures sont voilées */
    function plages(liste) {
      var tout = !liste || !liste.length || !ex || liste.some(function (p) { return p[0] <= 0 && p[1] >= ex.mesures.length - 1; });
      plageAB = tout ? null : liste.map(function (p) { return [p[0], p[1]]; });
      poseTeintes();
    }
    function horsPlage(m) { return !!plageAB && !plageAB.some(function (p) { return m >= p[0] && m <= p[1]; }); }
    function poseTeintes() {
      couche.querySelectorAll(".rt-mes").forEach(function (e) { e.remove(); });
      boites.forEach(function (b, m) {
        if (!b) return;
        var c = [];
        if (teintes[m]) c.push("rt-mes-" + teintes[m]);
        if (horsPlage(m)) c.push("rt-mes-hors");
        if (!c.length) return;
        var d = doc.createElement("div");
        d.className = "rt-mes " + c.join(" ");
        d.style.cssText = "left:" + b.x + "px;top:" + b.y + "px;width:" + b.w + "px;height:" + b.h + "px";
        couche.insertBefore(d, couche.firstChild);
      });
    }
    function videCouche() {
      couche.querySelectorAll(".rt-mes, .rt-trop, .rt-duree, .rt-point").forEach(function (e) { e.remove(); });
    }
    /** après un nouveau dessin : on remet couleurs, croix et teintes */
    function reapplique() {
      videCouche();
      if (!discret) Object.keys(etats).forEach(function (i) { (elements[i] || []).forEach(function (el) { classeDe(el, etats[i]); }); posePoint(+i); });
      Object.keys(durees).forEach(function (i) { poseDuree(+i); });
      marques.forEach(poseMarque);
      poseTeintes();
      if (courante >= 0) surligne(courante); else bande.hidden = true;
      tete.hidden = true;
      placeTemoin(); poseGuide();
    }
    /**
     * Mode discret (pendant le jeu) : pas de barre, pas de note surlignée, pas de couleur sur les notes ; rien n'est perdu, tout est
     * posé d'un coup quand on en sort (à la fin de l'exercice).
     */
    function regleDiscret(oui) {
      oui = !!oui;
      if (oui === discret) return;
      discret = oui;
      if (discret) { bande.hidden = true; tete.hidden = true; }
      else if (pret) reapplique();
    }

    // ---------------------------------------------------------------- le point sous la note
    /**
     * Un seul point à la fois, sous la note n° i : sorte = 'juste' (vert) | 'faux' (noir) | 'modele' (bleu, pendant « Écouter »).
     * Toujours sous une note (une frappe qui ne tombe sur aucune note est montrée sous la plus proche). temoin(null) : plus de point.
     */
    function temoin(i, sorte, q) {                            // q : place exacte (en noires), pour une frappe qui n'est sur aucune note à jouer
      temoinVu = i == null || !(i >= 0) ? null : { i: i, q: q == null ? null : q, sorte: sorte === "juste" || sorte === "modele" ? sorte : "faux" };
      placeTemoin();
    }
    /** place du point sous la note n° i (juste au-dessus du bas du rectangle de la portée), ou null */
    function sousNote(i) {
      if (!pret || !ex || !(i >= 0) || !ex.evenements[i]) return null;
      var p = positions[i], b = boites[ex.evenements[i].mesure];
      return p && b ? { x: p.x + p.w / 2, y: (p.bas != null ? p.bas : b.y + b.h) - 6 * zoom } : null;
    }
    /**
     * liste : [{ i : note, t : heure où l'anneau doit y être (ms, performance.now()) }], dans l'ordre ; null : plus d'anneau.
     * modele = true : pendant « Écouter ».
     */
    function guide(liste, modele) { guideListe = liste && liste.length ? { l: liste, modele: !!modele } : null; poseGuide(); }
    function poseGuide() {
      if (guideAnim) { guideAnim.cancel(); guideAnim = null; guideEl.classList.remove("rt-guide-la"); }
      if (!guideListe || !pret || !guideEl.animate) return;
      var pas = [];
      guideListe.l.forEach(function (g) { var o = sousNote(g.i); if (o) pas.push({ t: g.t, tr: "translate(" + o.x + "px," + o.y + "px)" }); });
      if (!pas.length) return;
      var d = Math.max(15, Math.round(20 * zoom)), t0 = pas[0].t - 1, D = pas[pas.length - 1].t + 1 - t0;
      guideEl.className = "rt-guide" + (guideListe.modele ? " rt-guide-modele" : "");
      guideEl.style.width = guideEl.style.height = d + "px"; guideEl.style.margin = (-d / 2) + "px 0 0 " + (-d / 2) + "px";
      // chaque étape tient sa place jusqu'à la suivante ; avant la première note, l'anneau l'attend déjà
      var im = [{ transform: pas[0].tr, offset: 0, easing: "steps(1, end)" }];
      pas.forEach(function (p) { im.push({ transform: p.tr, offset: Math.min(1, (p.t - t0) / D), easing: "steps(1, end)" }); });
      im.push({ transform: pas[pas.length - 1].tr, offset: 1 });
      guideAnim = guideEl.animate(im, { duration: D, fill: "both" });
      guideAnim.startTime = t0;
      guideEl.classList.add("rt-guide-la");
    }
    function placeTemoin() {
      var v = temoinVu, x = null, y = null, o = v ? sousNote(v.i) : null;
      if (o) { x = o.x; y = o.y; }
      if (o && v.q != null) { var l = lieu(v.q); if (l) { x = l.x; if (Math.abs(l.boite.y - boites[ex.evenements[v.i].mesure].y) > 2) y = l.boite.y + l.boite.h - 6 * zoom; } }   // même hauteur que sous la note voisine : le point ne saute pas d'une portée à l'autre
      var D = temoinDom;                                      // on n'écrit dans la page que ce qui change
      if (x == null) {
        if (v) v.x = v.y = null;
        if (D.visible) { temoinEl.style.opacity = "0"; D.visible = false; }
        return;
      }
      v.x = x; v.y = y;
      var d = Math.max(9, Math.round(12 * zoom));             // un petit point, à l'échelle du dessin
      if (D.sorte !== v.sorte) { temoinEl.className = "rt-temoin rt-temoin-" + v.sorte; D.sorte = v.sorte; }
      if (D.d !== d) { temoinEl.style.width = temoinEl.style.height = d + "px"; temoinEl.style.margin = (-d / 2) + "px 0 0 " + (-d / 2) + "px"; D.d = d; }
      if (D.x !== x || D.y !== y) { temoinEl.style.transform = "translate(" + x + "px," + y + "px)"; D.x = x; D.y = y; }
      if (!D.visible) { temoinEl.style.opacity = "1"; D.visible = true; }
    }
    /** efface les résultats (couleurs, croix, teintes) ; garde la plage choisie */
    function efface() {
      Object.keys(etats).forEach(function (i) { (elements[i] || []).forEach(function (el) { classeDe(el, null); }); });
      etats = {}; marques = []; teintes = {}; durees = {};
      videCouche(); poseTeintes(); fermeBulle(); temoin(null);
    }
    /** efface les résultats à partir de la position q (reprise après une pause) */
    function effaceDepuis(q) {
      if (!ex) return;
      ex.evenements.forEach(function (ev, i) { if (ev.q >= q - 1e-9) { colore(i, null); if (durees[i]) marqueDuree(i, null); } });
      marques = marques.filter(function (x) { return x < q - 1e-9; });
      couche.querySelectorAll(".rt-trop").forEach(function (e) { e.remove(); });
      marques.forEach(poseMarque);
    }

    // ---------------------------------------------------------------- note en cours, tête de lecture
    /** surligne l'attaque n° i (−1 : rien) et fait défiler la partition si elle change de ligne */
    function surligne(i, sansDefiler) {
      courante = i;
      var p = i >= 0 ? positions[i] : null, b = i >= 0 && ex ? boites[ex.evenements[i].mesure] : null;
      if (!p || !b) { if (!bande.hidden) bande.hidden = true; return; }
      if (discret) {                                          // mode discret : la partition défile encore, mais la note n'est pas surlignée
        if (!bande.hidden) bande.hidden = true;
        if (!sansDefiler) montre(b);
        return;
      }
      bande.hidden = false;
      bande.style.cssText = "left:" + (p.x - 4) + "px;top:" + b.y + "px;width:" + (p.w + 8) + "px;height:" + b.h + "px";
      if (!sansDefiler) montre(b);
    }
    /** tête de lecture à la position q (en noires depuis le début) ; q = null : cachée */
    function lecture(q) {
      if (q == null || !pret) { tete.hidden = true; return; }
      var l = lieu(Math.max(0, q));
      if (!l) { tete.hidden = true; return; }
      if (discret) { if (!tete.hidden) tete.hidden = true; montre(l.boite); return; }   // pas de barre : on garde seulement la ligne en vue (rien n'est écrit dans la page)
      tete.hidden = false;
      tete.style.transform = "translate(" + l.x + "px," + l.boite.y + "px)";
      tete.style.height = l.boite.h + "px";
      montre(l.boite);
    }
    /** hauteur (px) qu'il faut au cadre pour montrer n'importe quelle ligne ET la suivante en entier */
    function deuxLignes() {
      var l = [], h = 0;
      boites.forEach(function (b) { if (b && !(l.length && Math.abs(l[l.length - 1].y - b.y) < 2)) l.push(b); });
      l.forEach(function (b, k) { h = Math.max(h, k + 1 < l.length ? l[k + 1].y + l[k + 1].h - b.y : b.h); });
      return h ? Math.ceil(h + 6) : 0;
    }
    /**
     * Amène la ligne de la mesure b EN HAUT du cadre, dès qu'on y entre : la ligne suivante est alors toujours visible dessous, et on peut
     * la lire d'avance (demande de l'owner, 29/12/2026 ; avant, la partition n'avançait que lorsque la ligne jouée ne se voyait plus).
     */
    function montre(b) {
      var c = cadre();
      if (!c || rangeeVue === b.y) return;
      rangeeVue = b.y;
      if (c.scrollHeight <= c.clientHeight + 2) return;      // tout tient : rien à faire défiler
      var haut = Math.max(0, Math.min(c.scrollHeight - c.clientHeight, hote.offsetTop + b.y - 3));
      // première ligne : on garde aussi ce qui est écrit au-dessus (vitesse), si la deuxième ligne tient quand même
      if (boites[0] && Math.abs(b.y - boites[0].y) < 2 && b.y + deuxLignes() <= c.clientHeight) haut = 0;
      if (Math.abs(haut - c.scrollTop) < 2) return;
      try { c.scrollTo({ top: haut, behavior: "smooth" }); } catch (e) { c.scrollTop = haut; }
      root.clearTimeout(verif);                               // un doigt peut arrêter ce mouvement en route : on vérifie qu'il est arrivé
      verif = root.setTimeout(function () { if (rangeeVue === b.y && Math.abs(c.scrollTop - haut) > 2) c.scrollTop = haut; }, 600);
    }
    /** amène la mesure m en vue (avant de commencer) */
    function vaMesure(m) { var b = boites[m]; rangeeVue = null; if (b) montre(b); }

    // ---------------------------------------------------------------- détail au clic
    function fermeBulle() { bulle.hidden = true; bulle.textContent = ""; }
    /** petite fiche à côté de l'attaque n° i : titre + lignes */
    function montreBulle(i, titre, lignes) {
      var p = positions[i], b = ex ? boites[ex.evenements[i].mesure] : null;
      if (!p || !b) return false;
      bulle.textContent = "";
      var t = doc.createElement("b"); t.textContent = titre; bulle.appendChild(t);
      lignes.forEach(function (l) { var d = doc.createElement("div"); d.textContent = l; bulle.appendChild(d); });
      var f = doc.createElement("button"); f.type = "button"; f.className = "rt-bulle-ferme"; f.textContent = "×"; f.setAttribute("aria-label", "Fermer");
      f.addEventListener("click", function (e) { e.stopPropagation(); fermeBulle(); });
      bulle.appendChild(f);
      bulle.hidden = false;
      var L = hote.clientWidth, w = Math.min(300, L - 16);
      bulle.style.width = w + "px";
      bulle.style.left = Math.max(8, Math.min(L - w - 8, p.x - 20)) + "px";
      bulle.style.top = (b.y + b.h + 2) + "px";
      return true;
    }

    function mesureSous(x, y) {
      var meilleur = null, d = Infinity;
      boites.forEach(function (b) {
        if (!b || x < b.x || x > b.x + b.w) return;
        var e = Math.abs(y - (b.y + b.h / 2));
        if (e < d) { d = e; meilleur = b; }
      });
      return meilleur && d < meilleur.h ? meilleur : null;
    }
    function surClicHote(e) {
      if (!pret || !ex || bulle.contains(e.target)) return;
      var n = e.target, i = -1;
      while (n && n !== hote) { if (elVersNote && elVersNote.has(n)) { i = elVersNote.get(n); break; } n = n.parentNode; }
      var rh = hote.getBoundingClientRect(), x = e.clientX - rh.left, y = e.clientY - rh.top, b = mesureSous(x, y);
      if (i < 0 && b) {                                       // pas pile sur une note : la plus proche dans la mesure, à 18 px près
        var d = 18;
        ex.evenements.forEach(function (ev, k) {
          var p = positions[k];
          if (ev.mesure !== b.m || !p) return;
          var e2 = Math.abs(x - (p.x + p.w / 2));
          if (e2 < d) { d = e2; i = k; }
        });
      }
      if (!opts.surClic) return;
      if (i >= 0) opts.surClic({ type: "note", i: i });
      else if (b) opts.surClic({ type: "mesure", m: b.m });
      else opts.surClic({ type: "vide" });
    }
    hote.addEventListener("click", surClicHote);

    /** nouveau dessin (changement de taille de la fenêtre ou du zoom) */
    function redessine(nouveauZoom) {
      if (!osmd || !pret) return;
      if (nouveauZoom > 0) zoom = nouveauZoom;
      fermeBulle();
      try { dessine(); } catch (e) { /* on garde l'ancien dessin */ }
    }
    function largeurChangee() { return pret && Math.abs(hote.clientWidth - largeurDessin) > 4; }

    return { affiche: affiche, redessine: redessine, largeurChangee: largeurChangee, colore: colore, marqueDuree: marqueDuree, marqueTrop: marqueTrop,
             teinte: teinte, plage: plage, plages: plages, efface: efface, effaceDepuis: effaceDepuis, surligne: surligne, lecture: lecture, vaMesure: vaMesure, deuxLignes: deuxLignes,
             montreBulle: montreBulle, fermeBulle: fermeBulle, regleDiscret: regleDiscret, temoin: temoin, guide: guide,
             zoom: function () { return zoom; }, pret: function () { return pret; }, _osmd: function () { return osmd; },
             /** pour les essais : nombre d'attaques retrouvées sur le dessin, rectangles, repères */
             etat: function () {
               var t = 0, pts = 0; positions.forEach(function (p) { if (p) { t++; if (p.point) pts++; } });
               return { notes: ex ? ex.evenements.length : 0, trouvees: t, pastilles: pts, mesures: boites.filter(Boolean).length, positions: positions, boites: boites, reperes: reperes, etats: etats, marques: marques.slice(),
                        guide: guideAnim ? { pas: guideListe.l.length, x: new root.DOMMatrix(root.getComputedStyle(guideEl).transform).e } : null,
                        discret: discret, barre: !tete.hidden, bande: !bande.hidden,
                        temoin: temoinVu && temoinDom.visible ? { i: temoinVu.i, q: temoinVu.q, sorte: temoinVu.sorte, x: temoinVu.x, y: temoinVu.y } : null,
                        peintes: zone.querySelectorAll(ETATS.map(function (e) { return ".rt-n-" + e; }).join(",")).length + couche.querySelectorAll(".rt-point, .rt-trop, .rt-duree").length };
             } };
  }

  RT.partition = { cree: cree, cle: cle, xA: xA, rangeReperes: rangeReperes, zoomPour: zoomPour, ETATS: ETATS };
  if (typeof module !== "undefined" && module.exports) module.exports = RT.partition;
})(typeof window !== "undefined" ? window : globalThis);
