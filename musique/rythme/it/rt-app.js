// GÉNÉRÉ par traduction/traduire.cjs à partir de rythme/js/rt-app.js : ne pas modifier à la main.
/* ==========================================================================
   Rhythm Trainer — rt-app.js  (8/8 : l'écran)
   Relie les autres fichiers : liste des exercices, réglages, partition,
   moteur, frappes, jugement, résultats. Aucune mesure de temps ici : les
   heures viennent du moteur (rt-moteur.js) et des événements (rt-entrees.js).
   ========================================================================== */
(function (root) {
  "use strict";
  var RT = root.RT = root.RT || {};
  var doc = root.document;
  if (!doc || !doc.getElementById || !doc.getElementById("rt")) return;

  var M = RT.modele, SC = RT.score;
  function $(id) { return doc.getElementById(id); }
  /** crée un élément : el("button", { class: "x", type: "button" }, "texte" | [enfants]) — jamais de HTML venu d'un fichier */
  function el(nom, attrs, contenu) {
    var e = doc.createElement(nom), k;
    if (attrs) for (k in attrs) if (attrs[k] != null && attrs[k] !== false) e.setAttribute(k, attrs[k] === true ? "" : attrs[k]);
    if (contenu != null) (Array.isArray(contenu) ? contenu : [contenu]).forEach(function (c) { if (c != null) e.appendChild(typeof c === "string" ? doc.createTextNode(c) : c); });
    return e;
  }
  function vide(e) { while (e.firstChild) e.removeChild(e.firstChild); }
  function borne(v, a, b) { return Math.max(a, Math.min(b, v)); }

  // ------------------------------------------------------------------
  // État
  // ------------------------------------------------------------------
  var magasin = RT.exercices.cree();
  var reglages = magasin.reglages();
  var horloge = RT.moteur.horlogeReelle();
  var sons = RT.moteur.sons();
  var finMoteur = false;
  // anticipation 0,35 s : chaque son est donné à l'horloge audio un bon tiers de seconde avant d'être entendu ; un téléphone lent, ou une
  // page occupée un instant, ne peut plus le faire sortir en retard (0,18 s avant le 27/12/2026). Si la page est vraiment ralentie,
  // le moteur allonge tout seul cette avance, jusqu'à 1 s.
  var moteur = RT.moteur.cree({ horloge: horloge, surPlan: surPlan, surFin: function () { finMoteur = true; }, anticipation: 0.35, anticipationMax: 1 });
  var partition = RT.partition.cree($("rtPartition"), { surClic: surClicPartition });
  var entrees = RT.entrees.cree({
    horloge: horloge,
    actif: function () { return E.etat === "jeu" || E.etat === "calibrage"; },
    mode: function () { return E.etat === "calibrage" ? 1 : E.mode; },
    surAppui: surAppui, surRelache: surRelache, surCommande: surCommande
  });

  /** E : l'exercice ouvert et les choix de l'élève */
  var E = { etat: "repos", fiche: null, xml: "", brut: null, resume: null, ex: null, mode: 1, bpm: 80, partie: 0, selection: null,
            de: 0, a: 0, vue: "origine", xmlLigne: null, xmlSeul: {}, numeros: [], modeVoulu: 1, bpmVoulu: 0 };
  var J = null;          // l'essai en cours (jeu ou écoute)
  var C = null;          // le calibrage en cours
  var dernier = null;    // dernier essai terminé : { run, res }
  var raf = 0, jetonDepart = 0, jetonVue = 0, dernMesureSon = 0, robotAttente = null, minuteriesRobot = [];
  var libelles = null, retraitsClavier = [];

  function latS() { return reglages.latenceMs / 1000; }
  /** retard du SON seul, tel que mesuré par le réglage : l'image (battements, anneau) se cale dessus. Ce que l'application corrige toute
      seule d'après les frappes n'y entre pas : sinon l'image reculerait, l'élève la suivrait, et le décalage grandirait sans fin. */
  function latImageS() { return (reglages.latenceSonMs != null ? reglages.latenceSonMs : reglages.latenceMs) / 1000; }
  var AVANCE_IMAGE = 0.03;      // l'écran met un instant à montrer une image : on la demande un peu avant
  var GRACE = 0.06;             // une frappe peut nous parvenir un peu tard : on attend avant de dire « oubliée »
  /** décalage suivi pendant l'essai (s) */
  function biaisS() { return J && J.suivi ? J.suivi.valeur() / 1000 : 0; }
  /** l'élève a choisi de DIRE le nom des notes (micro), et sa voix a été apprise */
  function parleVoulu() { return !!(RT.voix && RT.voix.veut && RT.voix.veut()); }
  /** mode « dire les notes » : de combien le juge attend avant de déclarer une note oubliée (un mot est reconnu après coup) */
  function retardVoixS() { return (RT.voix && RT.voix.RETARD_MAX || 0.41) + 0.08 + Math.max(0, (reglages.latenceVoixMs - reglages.latenceMs) / 1000); }
  function niveau() { return SC.NIVEAUX[reglages.niveau] || SC.NIVEAUX.normal; }
  function facteurDe(bpm) { return E.ex && E.ex.bpmDepart > 0 ? bpm / E.ex.bpmDepart : 1; }
  function finMesure(b) { return b + 1 < E.ex.mesures.length ? E.ex.mesures[b + 1].s : E.ex.sTotal; }
  function nbTemps(m) { return Math.max(1, Math.round((m.senza ? 4 * m.battue : m.nominale) / m.battue)); }
  /** nom court d'une mesure : son numéro écrit, ou « levée » pour un départ en levée */
  function nomMesure(k) {
    var m = E.ex && E.ex.mesures[k];
    if (m && m.levee) return "levare";
    return E.numeros[k] != null ? E.numeros[k] : String(k + 1);
  }
  /** « la mesure 12 », « la levée » ; maj = true : « Mesure 12 », « Levée » */
  function laMesure(k, maj) {
    var m = E.ex && E.ex.mesures[k];
    if (m && m.levee) return maj ? "Levare" : "il levare";
    return (maj ? "Battuta " : "la battuta ") + nomMesure(k);
  }
  function nomBattue(b) {
    var noms = { "0.25": "semicroma", "0.5": "croma", "0.75": "croma puntata", "1": "semiminima", "1.5": "semiminima puntata", "2": "minima", "3": "minima puntata", "4": "semibreve" };
    return noms[String(Math.round(b * 1000) / 1000)] || "temps";
  }
  function dateCourte(iso) {
    var d = new Date(iso); if (isNaN(d)) return "";
    function z(v) { return (v < 10 ? "0" : "") + v; }
    return z(d.getDate()) + "/" + z(d.getMonth() + 1) + "/" + d.getFullYear() + " " + z(d.getHours()) + ":" + z(d.getMinutes());
  }
  function etoilesTxt(n) { return "★★★".slice(0, n) + "☆☆☆".slice(0, 3 - n); }
  /** nombre à la française : 60.4 → « 60,4 » */
  function fr(v) { return String(v).replace(".", ","); }

  // ------------------------------------------------------------------
  // Messages
  // ------------------------------------------------------------------
  function dit(texte, ton) {
    var r = $("rtRetour"), classe = "rt-retour" + (ton ? " rt-" + ton : "");
    if (r.textContent !== texte) r.textContent = texte;       // rien n'est récrit quand rien ne change : la page n'a pas à se recalculer
    if (r.className !== classe) r.className = classe;
  }
  function dit2(texte) { var r = $("rtRetour2"); if (r.textContent !== (texte || "")) r.textContent = texte || ""; }
  function jauge(ecartMs, seuils) {
    var p = $("rtJaugePoint");
    if (ecartMs == null || !seuils || !(seuils.fenetre > 0)) { p.hidden = true; return; }
    p.hidden = false; p.style.left = (50 + 50 * borne(ecartMs / seuils.fenetre, -1, 1)) + "%";
  }
  function majJauge() {
    var n = niveau(), j = $("rtJauge");
    j.style.setProperty("--p", (100 * n.parfait / n.fenetre) + "%"); j.style.setProperty("--b", (100 * n.bon / n.fenetre) + "%");
  }

  // ------------------------------------------------------------------
  // 1. Listes d'exercices et import
  // ------------------------------------------------------------------
  function scoreTxt(id) {
    var a = magasin.scores(id, 1).meilleur, b = magasin.scores(id, 2).meilleur, t = [];
    if (a) t.push(etoilesTxt(a.etoiles || 0) + " " + a.score);
    if (b) t.push("note: " + b.score);
    return t.join(" · ");
  }
  function boutonExo(fiche, lignes) {
    var b = el("button", { type: "button", class: "rt-exo", "data-id": fiche.id, "aria-current": E.fiche && E.fiche.id === fiche.id ? "true" : null });
    lignes.forEach(function (l, k) { if (l) b.appendChild(el(k === 0 ? "b" : "span", k === 2 ? { class: "rt-exo-detail" } : null, l)); });
    var s = scoreTxt(fiche.id);
    if (s) b.appendChild(el("span", { class: "rt-exo-score" }, s));
    b.addEventListener("click", function () { ouvre(fiche.id); $("rtAtelier").scrollIntoView({ behavior: "smooth", block: "start" }); });
    return b;
  }
  /** texte sans accents ni majuscules, pour la recherche */
  function simple(t) { return String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim(); }
  /**
   * Recherche dans la liste du livre : « 31 » = le n° 31 et la page 31 ; « p 26 » ou « page 26 » = la page 26 ;
   * « n 31 » = le n° 31 ; sinon un mot du sujet ou le chiffrage (« triolets », « 6/8 »).
   */
  function correspond(f, q) {
    q = simple(q);
    if (!q) return true;
    var m = q.match(/^(p|p\.|page|pag\.?)\s*(\d+)$/);
    if (m) return f.page === +m[2];
    m = q.match(/^(n|n°|no|n\.|numero|exercice)\s*(\d+)$/);
    if (m) return f.num === +m[2];
    if (/^\d+$/.test(q)) return f.num === +q || f.page === +q;
    return simple("n° " + f.num + " p. " + f.page + " " + f.chiffrage + " " + f.sujet).indexOf(q) >= 0;
  }
  var filtreLivre = "";
  function filtreListe() {
    var L = $("rtListeLivre"), fiches = {}, vus = 0;
    magasin.livre().forEach(function (f) { fiches[f.id] = f; });
    L.querySelectorAll(".rt-exos:not(.rt-gammes) .rt-exo").forEach(function (b) {      // la recherche porte sur le livre ; les gammes restent affichées
      var ok = correspond(fiches[b.getAttribute("data-id")] || {}, filtreLivre);
      b.hidden = !ok; if (ok) vus++;
    });
    var c = $("rtChercheCompte");
    if (c) c.textContent = simple(filtreLivre) ? (vus ? vus + (vus > 1 ? " esercizi" : " esercizio") : "Nessun esercizio corrisponde.") : "";
  }
  function dessineListes() {
    var L = $("rtListeLivre"); vide(L);
    var tous = magasin.livre().slice().sort(function (x, y) { return x.num - y.num; });
    if (!tous.length) L.appendChild(el("p", { class: "rt-note" }, "Non è stato possibile caricare gli esercizi del libro (manca il file donnees/pozzoli.js)."));
    if (tous.length) {
      var pgs = tous.map(function (f) { return f.page; }).filter(function (x) { return x > 0; });
      var avecNotes = tous.filter(function (f) { return f.hauteurs; }).length;
      L.appendChild(el("p", { class: "rt-note" }, "Il nuovo Pozzoli, Solfeggi parlati e cantati, vol. 1: " + tous.length + " esercizi, dal n° " + tous[0].num + " al n° " + tous[tous.length - 1].num +
        (pgs.length ? " (pagine " + Math.min.apply(null, pgs) + " a " + Math.max.apply(null, pgs) + " del libro)" : "") +
        (avecNotes === tous.length ? ", tutti con le loro vere note." : avecNotes ? ", di cui " + avecNotes + " con le loro vere note." : ".") +
        (magasin.absents().length ? " " + magasin.absents().join(" ") : "")));
      if (tous.length > 20) {
        var champ = el("input", { type: "search", id: "rtCherche", placeholder: "numero, pagina o parola: 31, p 26, terzine, 6/8…", autocomplete: "off", "aria-label": "Cerca un esercizio per numero, pagina o argomento" });
        champ.value = filtreLivre;
        champ.addEventListener("input", function () { filtreLivre = champ.value; filtreListe(); });
        L.appendChild(el("div", { class: "rt-cherche" }, [el("label", { class: "rt-lib", for: "rtCherche" }, "Cerca"), champ, el("span", { class: "rt-note", id: "rtChercheCompte", "aria-live": "polite" })]));
      }
      var g = el("div", { class: "rt-exos" + (tous.length > 20 ? " rt-longue" : "") });
      tous.forEach(function (f) { g.appendChild(boutonExo(f, ["n° " + f.num, (f.page ? "p. " + f.page + " · " : "") + f.chiffrage + (f.hauteurs && avecNotes < tous.length ? " · con le note" : ""), f.sujet])); });
      L.appendChild(g);
      filtreListe(); montreCourant();
    }
    var gam = magasin.gammes();
    if (gam.length) {                                         // gammes : de vraies notes partout, même là où le livre n'a que le rythme
      L.appendChild(el("p", { class: "rt-note rt-gammes-titre" }, [el("b", null, "Scale per «Ritmo + note»"),
        ": note vere da nominare (do, re, mi…), con i pulsanti o la tastiera."]));
      var gg = el("div", { class: "rt-exos rt-gammes" });
      gam.forEach(function (f) { gg.appendChild(boutonExo(f, [f.titre, f.chiffrage + " · con le note", f.sujet])); });
      L.appendChild(gg);
    }
    var I = $("rtImports"); vide(I);
    magasin.imports().forEach(function (f) {
      var ligne = el("div", { class: "rt-import" });
      ligne.appendChild(boutonExo(f, [f.titre, (f.nom ? f.nom + " · " : "") + "aperto il " + dateCourte(f.date), f.garde ? "conservato in questo browser" : "fino alla chiusura della pagina"]));
      var s = el("button", { type: "button", class: "rt-btn rt-petit", "aria-label": "Elimina lo spartito " + f.titre }, "Elimina");
      s.addEventListener("click", function () {
        if (E.fiche && E.fiche.id === f.id) { arrete(true); $("rtAtelier").hidden = true; $("rtResultats").hidden = true; E.fiche = null; E.ex = null; }
        magasin.supprimeImport(f.id); dessineListes();
      });
      ligne.appendChild(s); I.appendChild(ligne);
    });
  }
  /** liste longue (elle défile dans son cadre) : amène l'exercice ouvert en vue, sans faire bouger la page */
  function montreCourant() {
    var g = $("rtListeLivre").querySelector(".rt-exos.rt-longue"), b = g && g.querySelector('.rt-exo[aria-current="true"]');
    if (!g || !b || b.hidden) return;
    var haut = b.offsetTop;                                   // (le cadre est « position: relative » : mesuré depuis son bord)
    if (haut < g.scrollTop || haut + b.offsetHeight > g.scrollTop + g.clientHeight) g.scrollTop = Math.max(0, haut - b.offsetHeight);
  }
  function onglet(mes) {
    $("rtOngletLivre").setAttribute("aria-selected", mes ? "false" : "true"); $("rtOngletMes").setAttribute("aria-selected", mes ? "true" : "false");
    $("rtListeLivre").hidden = !!mes; $("rtListeMes").hidden = !mes;
  }
  function alerteImport(texte) { var m = $("rtImportMsg"); m.textContent = texte || ""; m.hidden = !texte; }

  /** fichier choisi ou déposé → partition importée et ouverte */
  function importe(fichier) {
    alerteImport("");
    if (!fichier) return Promise.resolve(false);
    if (fichier.size > 40 * 1024 * 1024) { alerteImport("File troppo grande (più di 40 MB)."); return Promise.resolve(false); }
    return fichier.arrayBuffer().then(function (ab) { return importeOctets(new Uint8Array(ab), fichier.name); })
      .catch(function (e) { alerteImport("Impossible d'ouvrir « " + fichier.name + " » : " + (e && e.message ? e.message : e)); return false; });
  }
  function importeOctets(octets, nom) {
    return RT.xml.xmlDepuisOctets(octets).then(function (texte) {
      var brut = RT.xml.litPartition(texte);                  // lève une erreur claire si ce n'est pas une partition
      var titre = brut.titre || String(nom || "Spartito").replace(/\.(musicxml|xml|mxl)$/i, "");
      var r = magasin.ajouteImport(nom || "", texte, titre);
      onglet(true); dessineListes();
      if (r.raison) alerteImport(r.raison);
      ouvre(r.id);
      return r.id;
    });
  }

  // ------------------------------------------------------------------
  // 2. Ouvrir un exercice
  // ------------------------------------------------------------------
  function ficheDe(id) {
    var l = magasin.livre().concat(magasin.gammes(), magasin.imports());
    for (var i = 0; i < l.length; i++) if (l[i].id === id) return l[i];
    return null;
  }
  function ouvre(id, o) {
    o = o || {};
    var fiche = ficheDe(id), xml = fiche ? magasin.xmlDe(id) : null, brut;
    if (!fiche || !xml) return false;
    arrete(true);
    try { brut = RT.xml.litPartition(xml); }
    catch (e) { $("rtAtelier").hidden = false; $("rtTitre").textContent = fiche.titre; alerteExo("Questo spartito non può essere letto: " + e.message); return false; }
    var p = magasin.prefs(id);
    E.fiche = fiche; E.xml = xml; E.brut = brut; E.resume = M.resume(brut); E.xmlSeul = {};
    E.partie = borne(p.partie | 0, 0, brut.parties.length - 1);
    E.selection = p.selection || null;
    E.modeVoulu = o.mode || p.mode || 1; E.bpmVoulu = p.bpm || 0;
    magasin.enregistrePrefs("_dernier", { id: id });
    $("rtAtelier").hidden = false;
    construitEx();
    doc.querySelectorAll(".rt-exo").forEach(function (b) { if (b.getAttribute("data-id") === id) b.setAttribute("aria-current", "true"); else b.removeAttribute("aria-current"); });
    montreCourant();
    return true;
  }
  /** écarts connus entre la partition de l'exercice et le livre : un par ligne */
  function alerteExo(texte) {
    var a = $("rtAnomalie"), L = String(texte || "").split("\n").map(function (l) { return l.trim(); }).filter(Boolean);
    vide(a); a.hidden = !L.length;
    if (!L.length) return;
    a.appendChild(el("b", null, L.length > 1 ? "Da sapere: " + L.length + " differenze con il libro" : "Da sapere: una differenza con il libro"));
    var u = el("ul"); L.forEach(function (l) { u.appendChild(el("li", null, l.charAt(0).toUpperCase() + l.slice(1) + (/[.!?]$/.test(l) ? "" : "."))); });
    a.appendChild(u);
  }

  function construitEx() {
    var ex = M.construit(E.brut, { partie: E.partie, selection: E.selection });
    E.ex = ex; E.selection = ex.selection; E.partie = ex.partie;
    E.xmlLigne = null;
    try { E.xmlLigne = M.xmlRythme(ex); } catch (e) { E.xmlLigne = null; }
    // numéros des mesures : ceux de la partition s'ils se suivent, sinon 1, 2, 3…
    var fiables = ex.mesures.every(function (m, k) { return /^\d+$/.test(m.numero) && (k === 0 || +m.numero === +ex.mesures[k - 1].numero + 1); });
    E.numeros = ex.mesures.map(function (m, k) { return fiables ? m.numero : String(k + 1); });
    E.de = 0; E.a = ex.mesures.length - 1;
    E.mode = E.modeVoulu === 2 && ex.aHauteurs ? 2 : 1;
    E.bpm = borne(Math.round(E.bpmVoulu || ex.bpmDepart), 20, 300);
    dernier = null; $("rtResultats").hidden = true; $("rtLegende").hidden = true;
    entrees.regleAlterations(ex.alterations);
    majSource(); majPlage(); majInfos(); majMode(); majVitesse(); majClavier(); majRecord(); majAffichage();
    regleEtat("repos");
    dit(ex.evenements.length ? "Regola la velocità, poi «Comincia»." : "Nessuna nota da battere in questa selezione.", "");
    dit2(""); jauge(null); prepareTemps(nbTemps(ex.mesures[0]), false);
    dessinePartition();
  }
  function sauvePrefs() {
    if (E.fiche) magasin.enregistrePrefs(E.fiche.id, { bpm: E.bpm, mode: E.mode, partie: E.partie, selection: E.selection });
  }

  function majInfos() {
    var ex = E.ex, f = E.fiche, t = [];
    $("rtTitre").textContent = f.titre || ex.titre || "Esercizio";
    if (f.type === "livre") { t.push("Libro Pozzoli" + (f.page ? ", pagina " + f.page : "")); t.push("esercizio n° " + f.num); }
    else if (f.type === "gamme") t.push("Scala di riscaldamento");
    else { if (ex.compositeur) t.push(ex.compositeur); if (E.brut.parties.length > 1) t.push(ex.nomPartie); }
    t.push("battuta in " + ex.chiffrageDepart);
    t.push(ex.mesures.length + (ex.mesures.length > 1 ? " battute" : " battuta"));
    t.push(nomBattue(ex.battueDepart) + " = " + Math.round(ex.bpmDepart) + (f.vitesse ? " (" + f.vitesse + ")" : ex.tempoEcrit ? "" : " (velocità non scritta: proposta)"));
    t.push(ex.evenements.length + " note da battere");
    if (f.sujet) t.push("si lavora su: " + f.sujet);
    $("rtInfos").textContent = t.join(" · ");
    alerteExo(f.anomalies || "");
    var av = ex.avertissements.slice(), a = $("rtAvert");
    if (ex.mesures[0] && ex.mesures[0].levee) av.unshift("Inizio in levare: il conto si ferma appena prima della prima nota.");
    a.textContent = av.join(" "); a.hidden = !av.length;
  }

  function majSource() {
    var r = E.resume, P = $("rtPartie"), V = $("rtVoix"), moi = r[E.partie], sel = E.ex.selection;
    vide(P); vide(V);
    r.forEach(function (p) { P.appendChild(el("option", { value: p.index, selected: p.index === E.partie }, p.nom + (p.percussion ? " (percussion)" : ""))); });
    moi.voix.forEach(function (v) {
      V.appendChild(el("option", { value: "v:" + v.id, selected: sel.type === "voix" && sel.id === v.id }, "Voce " + v.id + " (" + v.attaques + " note)"));
    });
    if (moi.portees > 1) for (var n = 1; n <= moi.portees; n++) {
      V.appendChild(el("option", { value: "p:" + n, selected: sel.type === "portee" && sel.n === n }, "Rigo " + n + (n === 1 ? " (in alto)" : n === moi.portees ? " (in basso)" : "")));
    }
    if (moi.voix.length > 1) V.appendChild(el("option", { value: "tout", selected: sel.type === "tout" }, "Tutte le voci insieme (ritmo risultante)"));
    P.parentNode.hidden = r.length < 2; V.parentNode.hidden = V.options.length < 2;
    $("rtLigneSource").hidden = r.length < 2 && V.options.length < 2;
  }
  function majPlage() {
    var D = $("rtDe"), A = $("rtA"), ex = E.ex;
    vide(D); vide(A);
    ex.mesures.forEach(function (m, k) {
      var t = nomMesure(k);
      D.appendChild(el("option", { value: k, selected: k === E.de }, t)); A.appendChild(el("option", { value: k, selected: k === E.a }, t));
    });
    $("rtTout").classList.toggle("rt-choisi", E.de === 0 && E.a === ex.mesures.length - 1);
  }
  function reglePlage(de, a) {
    var n = E.ex.mesures.length;
    de = borne(de | 0, 0, n - 1); a = borne(a | 0, 0, n - 1);
    if (a < de) { var x = de; de = a; a = x; }
    E.de = de; E.a = a; $("rtDe").value = de; $("rtA").value = a;
    $("rtTout").classList.toggle("rt-choisi", de === 0 && a === n - 1);
    partition.plage(de, a); partition.vaMesure(de);
  }

  function majMode() {
    var ex = E.ex, b2 = $("rtMode").querySelector('[data-v="2"]'), msg = [], n = niveau();
    $("rtMode").querySelectorAll("button").forEach(function (b) { b.setAttribute("aria-pressed", String(+b.getAttribute("data-v") === E.mode)); });
    b2.disabled = !ex.aHauteurs;
    $("rt").classList.toggle("rt-mode-2", E.mode === 2);
    if (!ex.aHauteurs) {
      msg.push("«Ritmo + note» non è disponibile qui: questo spartito ha solo il ritmo (tutte le note sono sulla stessa linea)." +
               (E.fiche.type === "livre" && magasin.gammes().length ? " Per nominare le note, apri una delle scale, sotto l'elenco degli esercizi." : ""));
    } else if (E.mode === 2) {
      msg.push((parleVoulu() ? "Di' il nome di ogni nota nel momento in cui comincia, staccando bene le note (un diesis o un bemolle si dice senza «diesis» né «bemolle»). Funzionano anche i pulsanti."
                             : "Premi all'inizio di ogni nota sul tasto con il suo nome, rilascia alla fine.") +
               (ex.alterations.length ? " Diesis e bemolli di questo spartito: " + ex.alterations.map(function (a) { return a.etiquette; }).join(", ") + "." : ""));
    } else msg.push("Batti all'inizio di ogni nota. Durante una pausa non si batte.");
    msg.push("Tolleranza " + n.nom + ": perfetto fino a " + n.parfait + " ms di scarto, bene fino a " + n.bon + " ms, sbagliato oltre " + n.fenetre + " ms" +
             " (questi margini si restringono da soli quando due note sono molto vicine).");
    $("rtModeMsg").textContent = msg.join(" ");
    $("rtModeGammeBloc").hidden = ex.aHauteurs || !magasin.gammes().length;      // le bouton gris ne peut rien dire : un vrai bouton mène là où le mode existe
    $("rtNiveau").querySelectorAll("button").forEach(function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-v") === reglages.niveau)); });
    $("rtFrappe").hidden = E.mode === 2; $("rtClavier").hidden = E.mode !== 2;
    if (RT.voix && RT.voix.maj) RT.voix.maj();
    majJauge();
  }
  /** change de mode : 1 = rythme, 2 = rythme + notes (seulement si la partition a de vraies hauteurs) */
  function regleMode(m) {
    E.mode = m === 2 && E.ex.aHauteurs ? 2 : 1; E.modeVoulu = E.mode;
    majMode(); majRecord();
    var avant = $("rtAffichage").value;
    majAffichage();
    if ($("rtAffichage").value !== avant || (E.vue === "ligne") !== ($("rtAffichage").value === "ligne")) dessinePartition();
  }
  function majVitesse() {
    var ex = E.ex;
    $("rtBpm").value = E.bpm;
    $("rtBpmUnite").textContent = nomBattue(ex.battueDepart).replace(/a$/, ex.battueDepart === 1 ? "e" : "a") + " al minuto";
    $("rtPcts").querySelectorAll("button").forEach(function (b) {
      b.classList.toggle("rt-choisi", Math.round(ex.bpmDepart * (+b.getAttribute("data-p")) / 100) === E.bpm);
    });
  }
  function regleBpm(v, sansSauver) {
    if (!E.ex) return;
    E.bpm = borne(Math.round(+v) || Math.round(E.ex.bpmDepart), 20, 300);
    majVitesse();
    if (!sansSauver) sauvePrefs();
    if (J && (E.etat === "jeu" || E.etat === "ecoute" || E.etat === "pause")) {      // changement de vitesse pendant l'exercice
      J.facteur = facteurDe(E.bpm); J.bpm = E.bpm; J.vitesseChangee = true;
      moteur.regleFacteur(J.facteur);                       // le juge suit : voir vitesseDuJuge()
      poseGuide();
      if (J.robot && E.etat === "jeu" && J.courant) { videRobot(); planifieRobot(J.courant.a, J.courant.b); }
    }
  }
  function majRecord() {
    var s = E.fiche ? magasin.scores(E.fiche.id, E.mode).meilleur : null, r = $("rtRecord");
    vide(r);
    if (!s) { r.textContent = "Ancora nessun punteggio per questo esercizio."; return; }
    r.appendChild(doc.createTextNode("Punteggio migliore: ")); r.appendChild(el("b", null, s.score + " / 100 " + etoilesTxt(s.etoiles || 0)));
    r.appendChild(el("br")); r.appendChild(doc.createTextNode(s.bpm + " al minuto, " + (SC.NIVEAUX[s.niveau] ? SC.NIVEAUX[s.niveau].nom : "") + ", le " + dateCourte(s.date)));
  }

  /** boutons des noms de notes (mode solfège) */
  function majClavier() {
    retraitsClavier.forEach(function (f) { f(); }); retraitsClavier = [];
    var B = $("rtBlanches"), N = $("rtNoires"), L = libelles || {};
    vide(B); vide(N);
    RT.entrees.NOMS.forEach(function (nom, k) {
      var code = RT.entrees.TOUCHE_DE_BLANCHE[k];
      var b = el("button", { type: "button", class: "rt-touche", "aria-label": nom }, [nom, el("small", null, (L[code] || code.slice(3)) + " · " + (k + 1))]);
      B.appendChild(b);
      retraitsClavier.push(entrees.pave(b, "b" + k, function () { return RT.entrees.noteNaturelle(k); }));
    });
    (E.ex ? E.ex.alterations : []).forEach(function (a, k) {
      var code = RT.entrees.TOUCHE_DE_NOIRE[a.pc], blanche = RT.entrees.DEMI.indexOf(a.pc);
      if (!code && blanche >= 0) code = RT.entrees.TOUCHE_DE_BLANCHE[blanche];          // MI♯ sonne comme FA : même touche
      var b = el("button", { type: "button", class: "rt-touche rt-noire", "aria-label": a.etiquette }, [a.etiquette, code ? el("small", null, L[code] || code.slice(3)) : null]);
      N.appendChild(b);
      retraitsClavier.push(entrees.pave(b, "n" + k, function () { return { nom: a.nom, alter: a.alter, pc: a.pc, etiquette: a.etiquette }; }));
    });
    N.hidden = !N.firstChild;
  }

  // ------------------------------------------------------------------
  // 3. La partition à l'écran
  // ------------------------------------------------------------------
  function msgPartition(t) { $("rtPartitionMsg").textContent = t || ""; }
  /** le fichier tel quel peut-il être donné au dessin ? (une seule partie, fichier ordinaire qui commence par <?xml) */
  function fichierTelQuel() {
    return E.brut.parties.length === 1 && /^\uFEFF?\s*<\?xml/.test(E.xml) && E.xml.slice(0, 4000).indexOf("<score-timewise") < 0;
  }
  /** la partie choisie seule, réécrite proprement (plusieurs instruments, fichier « timewise », ou fichier que le dessin refuse tel quel) */
  function xmlPartieSeule() {
    var c = E.xmlSeul[E.ex.partie];
    if (!c) { c = RT.xml.partieSeule(E.xml, E.ex.partie); E.xmlSeul[E.ex.partie] = c; }
    return c;
  }
  function majAffichage() {
    var S = $("rtAffichage"), possible = !!E.xmlLigne && E.ex.aHauteurs && E.mode === 1;      // pour dire le nom des notes, il faut les voir
    $("rtAffichageBloc").hidden = !possible;
    S.value = possible && reglages.affichage === "ligne" ? "ligne" : "origine";
  }
  function dessinePartition() {
    var jeton = ++jetonVue, ex = E.ex, voulu = $("rtAffichage").value === "ligne" && E.xmlLigne ? "ligne" : "origine", essais = [];
    // du plus fidèle au plus sûr : le fichier tel quel, la partie réécrite proprement, puis le rythme sur une ligne
    if (voulu === "ligne") essais.push("ligne");
    if (fichierTelQuel()) essais.push("fichier");
    essais.push("partie");
    if (voulu !== "ligne" && E.xmlLigne) essais.push("ligne");
    E.refusDessin = [];                                       // pourquoi un essai de dessin a échoué (dépannage)
    function essai(k) {
      if (jeton !== jetonVue) return;
      if (k >= essais.length) { E.vue = "aucune"; msgPartition("Questo spartito non può essere disegnato qui. L'esercizio si può fare lo stesso: segui i battiti e i messaggi."); return; }
      var ligne = essais[k] === "ligne", xml;
      try { xml = ligne ? E.xmlLigne : essais[k] === "fichier" ? E.xml : xmlPartieSeule(); }
      catch (e) { E.refusDessin.push({ essai: essais[k], message: String(e && e.message ? e.message : e) }); essai(k + 1); return; }
      partition.affiche(xml, ex, { uneLigne: ligne, zoom: reglages.zoom || 0 }).then(function (r) {
        if (jeton !== jetonVue) return;
        E.vue = ligne ? "ligne" : "origine";
        var manque = r.notes - r.trouvees;
        msgPartition(((ligne ? "ligne" : "origine") !== voulu ? "Vista di riserva: il ritmo su una riga (lo spartito originale non può essere disegnato). " : "") +
                     (manque > 0 ? manque + " nota/e non trovata/e sul disegno: sono giudicate lo stesso." : ""));
        partition.plage(E.de, E.a);
        if (dernier) recolore(dernier);
      }, function (e) { if (jeton === jetonVue) E.refusDessin.push({ essai: essais[k], message: String(e && e.message ? e.message : e) }); essai(k + 1); });
    }
    msgPartition("Disegno dello spartito…");
    root.setTimeout(function () { essai(0); }, 20);
  }

  // ------------------------------------------------------------------
  // 4. État de l'écran
  // ------------------------------------------------------------------
  /**
   * Garde l'écran allumé tant qu'on joue, qu'on écoute ou qu'on règle l'appareil : un téléphone qui se met en veille coupe le son
   * et ralentit la page. Seulement là où le navigateur le permet (page en https) ; sinon rien ne se passe.
   */
  var verrouEcran = null;
  function gardeEcran(oui) {
    try {
      if (!oui) { if (verrouEcran) { var v0 = verrouEcran; verrouEcran = null; v0.release().catch(function () { /* déjà rendu */ }); } return; }
      if (verrouEcran || !root.navigator || !root.navigator.wakeLock || !root.navigator.wakeLock.request) return;
      root.navigator.wakeLock.request("screen").then(function (v) {
        if (E.etat === "repos" || verrouEcran) { v.release().catch(function () { /* idem */ }); return; }
        verrouEcran = v;
        v.addEventListener("release", function () { if (verrouEcran === v) verrouEcran = null; });
      }, function () { /* refusé (économie d'énergie…) : sans importance */ });
    } catch (e) { /* navigateur sans cette fonction */ }
  }
  function regleEtat(etat) {
    E.etat = etat;
    gardeEcran(etat !== "repos");
    var actif = etat === "jeu" || etat === "pause" || etat === "ecoute", occupe = actif || etat === "calibrage", notes = !!(E.ex && E.ex.evenements.length);
    $("rt").classList.toggle("rt-joue", etat === "jeu" || etat === "pause");
    $("rt").classList.toggle("rt-en-cours", etat === "jeu");   // la partition devient une zone de frappe : un doigt ne la fait plus défiler
    $("rtJeuPause").textContent = etat === "pause" ? "▶ Riprendi" : "⏸ Pause";
    doc.body.classList.toggle("rt-en-jeu", etat === "jeu" || etat === "pause");
    ajusteCadre();
    $("rtCommencer").textContent = etat === "jeu" || etat === "pause" ? "■ Ferma" : "▶ Comincia";
    $("rtCommencer").disabled = !notes || etat === "calibrage";
    $("rtPause").textContent = etat === "pause" ? "▶ Riprendi" : "⏸ Pause";
    $("rtPause").disabled = !(etat === "jeu" || etat === "pause");
    $("rtRecommencer").disabled = !notes || !(etat === "jeu" || etat === "pause" || (etat === "repos" && !!dernier));
    $("rtEcouter").textContent = etat === "ecoute" ? "■ Ferma l'ascolto" : "🎧 Ascolta";
    $("rtEcouter").disabled = !notes || etat === "jeu" || etat === "pause" || etat === "calibrage";
    ["rtPartie", "rtVoix", "rtDe", "rtA", "rtTout", "rtAffichage", "rtZoomMoins", "rtZoomPlus", "rtCalibrer", "rtLatence", "rtExiger", "rtDurees", "rtParler", "rtParleRegler", "rtSonNotes"].forEach(function (id) { $(id).disabled = occupe && !(id === "rtCalibrer" && etat === "calibrage"); });
    $("rtMode").querySelectorAll("button").forEach(function (b) { b.disabled = occupe || (b.getAttribute("data-v") === "2" && !(E.ex && E.ex.aHauteurs)); });
    $("rtNiveau").querySelectorAll("button").forEach(function (b) { b.disabled = occupe; });
    $("rtCalibrer").textContent = etat === "calibrage" ? "Ferma" : "Misura";
    $("rtCalibLancer").textContent = etat === "calibrage" ? "■ Ferma" : dernierCalibrage ? "↺ Rifai la misura" : "▶ Comincia la regolazione";
    $("rtCalibEcran").classList.toggle("rt-en-mesure", etat === "calibrage");
    $("rtCalibFrappe").hidden = etat !== "calibrage" || !!(C && C.voix);
  }

  /** pendant le jeu, la partition prend toute la hauteur libre entre les battements et le bouton de frappe */
  function ajusteCadre() {
    var c = $("rtCadre");
    if (!$("rt").classList.contains("rt-joue")) { c.style.maxHeight = ""; return; }
    var vue = root.visualViewport && root.visualViewport.scale < 1.05 ? Math.min(root.innerHeight, root.visualViewport.height) : root.innerHeight;
    c.style.maxHeight = Math.max(120, vue - $("rtTableau").offsetHeight - $("rtPave").offsetHeight - 22) + "px";
  }

  /**
   * Met les battements tout en haut de l'écran, d'un coup. (Un défilement doux est arrêté net par un doigt posé sur l'écran : sur un
   * téléphone, la page restait alors à mi-chemin et le bas de la partition était caché par le bouton.)
   */
  function calePage() {
    if (E.etat !== "jeu") return;
    ajusteCadre();
    var h = $("rtTableau").getBoundingClientRect().top;
    if (h < -1 || h > 6) $("rtTableau").scrollIntoView({ behavior: "auto", block: "start" });
  }
  /** écran trop bas pour deux lignes : dessin plus petit, même si l'élève a choisi la taille (son choix reste gardé pour la suite) */
  function deuxLignesVisibles() {
    var libre = parseFloat($("rtCadre").style.maxHeight), faut = partition.deuxLignes();
    if (!(libre > 0) || !faut || faut <= libre) return;
    partition.redessine(Math.max(0.42, partition.zoom() * libre / faut * 0.98));
  }

  function prepareTemps(n, decompte) {
    var T = $("rtTemps");
    if (T.children.length !== n) { vide(T); for (var k = 1; k <= n; k++) T.appendChild(el("span", { class: "rt-t" }, String(k))); }
    T.classList.toggle("rt-decompte", !!decompte);
    T.querySelectorAll(".rt-actif").forEach(function (e) { e.classList.remove("rt-actif", "rt-fort"); });
  }
  function montreTemps(b) {
    prepareTemps(Math.max(b.total, b.n), b.decompte);
    var c = $("rtTemps").children[b.n - 1];
    if (c) { c.classList.add("rt-actif"); if (b.fort) c.classList.add("rt-fort"); }
    if (b.decompte) { dit("Conto: " + b.n, ""); if (J) J.enDecompte = true; }
    else if (J && J.enDecompte) { J.enDecompte = false; if (!J.aFrappe) dit(J.ecoute ? "Ascolta…" : "Tocca a te!", ""); }
  }

  // ------------------------------------------------------------------
  // 5. Jouer
  // ------------------------------------------------------------------
  function arreteSonsTenus() { if (J) { Object.keys(J.arrets).forEach(function (c) { try { J.arrets[c](); } catch (e) { /* déjà arrêté */ } }); J.arrets = {}; } }
  function videRobot() { minuteriesRobot.forEach(function (m) { root.clearTimeout(m); }); minuteriesRobot = []; }

  /** arrête tout (jeu, écoute, calibrage) sans résultat */
  function arrete(silencieux) {
    jetonDepart++;
    stoppeBoucle();
    videRobot();
    moteur.arrete(); arreteSonsTenus(); sons.coupe();
    var etait = E.etat;
    J = null; C = null;
    partition.surligne(-1); partition.lecture(null); partition.temoin(null); partition.guide(null); partition.regleDiscret(false);
    if (etait !== "repos" && E.ex) { partition.plage(E.de, E.a); if (dernier) partition.plages(dernier.run.plages); }
    if (E.etat !== "repos") regleEtat("repos");
    if (!silencieux && etait !== "repos") { dit(etait === "ecoute" ? "Ascolto interrotto." : etait === "calibrage" ? "Misura interrotta." : "Esercizio interrotto.", ""); dit2(""); }
    if (etait === "calibrage") { $("rtCalibSuivi").textContent = ""; if (!silencieux) $("rtCalibMsg").textContent = "Misura interrotta."; }
    if (E.ex) prepareTemps(nbTemps(E.ex.mesures[E.de] || E.ex.mesures[0]), false);
  }

  /** groupes de mesures voisines : [3, 4, 9] → [[3, 4], [9, 9]] */
  function groupes(indices) {
    var t = indices.slice().sort(function (a, b) { return a - b; }), g = [];
    t.forEach(function (m) { var d = g[g.length - 1]; if (d && m <= d[1] + 1) d[1] = Math.max(d[1], m); else g.push([m, m]); });
    return g;
  }

  /**
   * Lance un essai. plages : [[de, a], …] (index de mesures) ; rien = les mesures choisies.
   * ecoute = true : l'application joue le modèle, rien n'est jugé.
   */
  function commence(plages, ecoute) {
    var ex = E.ex;
    if (!ex || !ex.evenements.length) return false;
    // « dire les notes » : il faut d'abord le micro (le navigateur demande l'accord la première fois), puis on repart d'ici
    var parle = !ecoute && E.mode === 2 && ((robotAttente && robotAttente.voix) || parleVoulu());
    if (parle && !(robotAttente && robotAttente.voix) && !RT.voix.ecouteDeja()) {
      arrete(true); dit("Apertura del microfono…", "");
      var jetonMicro = ++jetonDepart;
      RT.voix.ecoute().then(function (ok) {
        if (jetonMicro !== jetonDepart) return;
        if (ok) commence(plages, ecoute);
        else { dit("Il microfono non è disponibile: " + RT.voix.raison(), "mauvais"); dit2("Puoi suonare con i pulsanti, o disattivare «Dire le note»."); }
      });
      return true;
    }
    var robot = robotAttente; robotAttente = null;
    arrete(true);
    var pl = (plages && plages.length ? plages : [[E.de, E.a]]).map(function (p) { return [borne(p[0], 0, ex.mesures.length - 1), borne(p[1], 0, ex.mesures.length - 1)]; })
      .sort(function (a, b) { return a[0] - b[0]; });
    function dans(m) { return pl.some(function (p) { return m >= p[0] && m <= p[1]; }); }
    var notes = ex.evenements.filter(function (e) { return dans(e.mesure); });
    if (!notes.length) { dit("Nessuna nota da battere in queste battute.", "mauvais"); return false; }
    var f = facteurDe(E.bpm), n = niveau();
    J = { ecoute: !!ecoute, plages: pl, iPlage: 0, notes: notes, niveau: n, facteur: f, mode: E.mode, bpm: E.bpm, vitesseChangee: false,
          complet: pl.length === 1 && pl[0][0] === 0 && pl[0][1] === ex.mesures.length - 1,
          ouvertes: {}, arrets: {}, reels: {}, fileTemps: [], iNote: 0, surlignee: -1, courant: null, juge: null, robot: robot, aFrappe: false, enDecompte: false, images: 0, retour: null,
          temoin: null, suivi: null, tDebut: horloge.maintenant(), source: "", parle: !!parle, retardVoix: parle ? retardVoixS() : 0,
          // son des notes pendant le jeu : pas au micro (il les entendrait à la place de la voix)
          sonNotes: !ecoute && !!reglages.sonNotes && !parle, sonnees: 0 };
    if (!ecoute) {
      J.juge = SC.juge({ notes: notes, silences: ex.silences.filter(function (s) { return dans(s.mesure); }), niveau: n, facteur: f, mode: E.mode,
                         // à la voix : on ne dit pas « dièse », et un mot n'a pas de « relâchement »
                         exigerAlterations: parle ? false : reglages.exigerAlterations, jugerDurees: E.mode === 2 && reglages.jugerDurees && !parle,
                         mesureDe: function (s) { return ex.mesureDe(ex.carte.qDe(s)); } });
      if (!parle && (!robot || robot.adapte)) J.suivi = SC.suiviDecalage(!!reglages.calibreLe);
      dernier = null; partition.efface(); $("rtResultats").hidden = true; $("rtLegende").hidden = true;
    }
    partition.plages(pl);
    partition.regleDiscret(!reglages.aideVisuelle);           // sans l'aide : ni barre, ni note surlignée, ni couleurs pendant le jeu
    regleEtat(ecoute ? "ecoute" : "jeu");
    deuxLignesVisibles();
    dit("Preparati…", ""); dit2(""); jauge(null);
    if (doc.activeElement && doc.activeElement.blur && doc.activeElement !== doc.body) doc.activeElement.blur();
    calePage();
    sons.regleVolume(reglages.volume);
    var jeton = ++jetonDepart;
    quandSonPret(function () { return jeton === jetonDepart && !!J; }, function () {
      sons.prepare(instrument());
      lancePlage(0, pl[0][0]);
      prochaine();
    });
    return true;
  }
  /**
   * Réveille le son et attend qu'il soit vraiment parti : la première fois, la sortie d'un appareil met parfois 2 à 3 secondes à
   * démarrer, et un clic programmé avant sortirait n'importe quand. encore() dit si la demande tient toujours ; puis suite(sonParti).
   */
  function quandSonPret(encore, suite) {
    var attente = root.setTimeout(function () { attente = null; if (encore()) dit("Preparazione del suono…", ""); }, 300);
    sons.pret().then(function (parti) {
      var tardif = attente === null;
      if (!tardif) root.clearTimeout(attente);
      if (!encore()) return;
      if (tardif) dit("Preparati…", "");
      suite(parti);
      if (!parti && encore()) dit2("Il suono non è partito su questo dispositivo: controlla il volume e l'uscita audio. L'esercizio continua senza il clic.");
    });
  }

  /** démarre le moteur sur la plage n° k, à partir de la mesure mDepart, après un décompte */
  function lancePlage(k, mDepart) {
    var ex = E.ex, b = J.plages[k][1], a = borne(mDepart, J.plages[k][0], b), plan = [];
    var dec = M.decompte(ex, a), sDeb = ex.mesures[a].s, sFin = finMesure(b), nA = nbTemps(ex.mesures[a]);
    dec.forEach(function (d) { plan.push({ s: d.s, type: "clic", n: d.n, fort: d.fort, decompte: true, total: nA }); });
    M.battements(ex, a, b).forEach(function (t) { plan.push({ s: t.s, type: "clic", n: t.n, fort: t.fort, decompte: false, total: nbTemps(ex.mesures[t.mesure]) }); });
    if (J.ecoute || J.sonNotes) J.notes.forEach(function (e) { if (e.mesure >= a && e.mesure <= b) plan.push({ s: e.s, type: "note", ev: e }); });
    var queue = J.ecoute ? 0.05 : ((J.niveau.fenetre + 220) / 1000 + Math.max(0, latS()) + J.retardVoix) * J.facteur;
    J.iPlage = k;
    J.courant = { a: a, b: b, sDeb: sDeb, sFin: sFin, sEntree: dec.length ? dec[0].s : sDeb };
    J.fileTemps = []; J.surlignee = -1; J.enDecompte = false; finMoteur = false;
    J.iNote = 0; while (J.iNote < J.notes.length && J.notes[J.iNote].mesure < a) J.iNote++;
    prepareTemps(nA, true);
    if (J.temoin) cacheTemoin();                              // nouveau passage (autres mesures, reprise) : on repart sans point
    calePage();
    partition.surligne(-1); partition.vaMesure(a);
    moteur.demarre({ sDepart: J.courant.sEntree, sFin: sFin + queue, plan: plan, facteur: J.facteur, delai: 0.35 });
    poseGuide();
    if (J.robot) planifieRobot(a, b);
  }
  /**
   * Donne d'avance à l'affichage l'heure de passage de l'anneau sous chaque note du passage en cours. Sous un silence et sous la suite
   * d'une note liée, il passe aussi, en GRIS : le regard garde la pulsation, et le gris dit « ici, on ne frappe pas » (30/12/2026).
   */
  function poseGuide() {
    if (!J || !J.courant || moteur.etat() !== "marche") return;
    if (!J.ecoute && !reglages.anneau) { partition.guide(null); return; }
    var c = J.courant, d = latImageS() - AVANCE_IMAGE, ex = E.ex;
    var l = J.notes.filter(function (e) { return e.mesure >= c.a && e.mesure <= c.b; })
      .map(function (e) { return { i: e.i, t: (moteur.tDe(e.s) + d) * 1000 }; });
    var qA = ex.mesures[c.a].q, qB = c.b + 1 < ex.mesures.length ? ex.mesures[c.b + 1].q : Infinity, prises = {};
    l.forEach(function (x) { prises[Math.round(ex.evenements[x.i].q * 1000)] = 1; });
    partition.repos().forEach(function (r) {
      if (r.q < qA - 1e-6 || r.q >= qB - 1e-6 || prises[Math.round(r.q * 1000)]) return;
      // un silence dessiné ne compte que s'il tombe dans un vrai trou de la voix jouée (pas le silence d'une autre voix pendant une note)
      if (r.sorte === "silence" && !ex.silences.some(function (z) { return r.q >= z.q - 1e-6 && r.q < z.q + z.dq - 1e-6; })) return;
      prises[Math.round(r.q * 1000)] = 1;
      l.push({ q: r.q, gris: true, t: (moteur.tDe(ex.carte.sDe(r.q)) + d) * 1000 });
    });
    l.sort(function (x, y) { return x.t - y.t; });
    partition.guide(l, J.ecoute);
  }

  /**
   * Passage suivant de la boucle. Pendant le jeu, rien ne bouge à l'écran par elle (l'anneau avance seul, le point suit la frappe) :
   * une trentaine de passages par seconde suffisent, et un réveil pile pour chaque battement. La page reste libre pour les frappes.
   */
  function prochaine() {
    if (raf) return;
    if (E.etat === "jeu" && !reglages.aideVisuelle && J) {
      var att = 0.033;
      if (J.fileTemps.length) att = Math.min(att, J.fileTemps[0].te + latImageS() - AVANCE_IMAGE - horloge.maintenant());
      raf = { m: root.setTimeout(boucle, Math.max(4, att * 1000)) };
    } else raf = { i: root.requestAnimationFrame(boucle) };
  }
  function stoppeBoucle() {
    if (!raf) return;
    if (raf.m != null) root.clearTimeout(raf.m); else root.cancelAnimationFrame(raf.i);
    raf = 0;
  }

  /** le moteur annonce, un peu à l'avance, chaque clic (et chaque note du modèle) avec son heure exacte */
  function surPlan(e, te) {
    if (C) {
      sons.clic(te, e.fort, 0.6); if (e.k >= CAL_ECOUTE) C.clics.push(te); C.file.push(te);
      if (C.robot && e.k >= CAL_ECOUTE) {                    // essai automatique : une frappe décalée de C.robot(k) ms
        var ms = C.robot(e.k - CAL_ECOUTE);
        if (ms != null) root.setTimeout(function () { if (C) surAppui({ cle: "c:" + e.k, t: te + ms / 1000, note: null, source: "robot" }); }, Math.max(0, (te - horloge.maintenant()) * 1000));
      }
      return;
    }
    if (!J) return;
    if (e.type === "clic") {
      if (e.decompte || J.ecoute || reglages.metronome) sons.clic(te, e.fort, 0.5);
      J.fileTemps.push({ te: te, n: e.n, fort: e.fort, decompte: e.decompte, total: e.total });
    } else if (e.type === "note" && !J.ecoute) {
      // pendant le jeu : la note ÉCRITE, à sa hauteur et pour sa durée, quel que soit le son choisi pour la frappe
      J.sonnees++;
      if (e.ev.midi != null) sons.note(te, e.ev.ds / moteur.facteur(), e.ev.midi + (E.ex.transpose || 0), 0.24);
      else sons.frappe(te, "piano", 0.45);
    } else if (e.type === "note") {
      if (J.mode === 2 && e.ev.midi != null) sons.note(te, e.ev.ds / moteur.facteur(), e.ev.midi + (E.ex.transpose || 0), 0.3);
      else sons.frappe(te, instrument(), 0.6);
    }
  }

  /** à chaque image : battements, note en cours, tête de lecture, notes manquées, fin */
  function boucle() {
    raf = 0;
    if (C) { boucleCalibrage(); return; }
    if (!J || (E.etat !== "jeu" && E.etat !== "ecoute")) return;
    var t = horloge.maintenant(), tv = t - latImageS() + AVANCE_IMAGE, tj = t - latS() - Math.max(0, biaisS()) - GRACE, ex = E.ex, c = J.courant;
    J.images++;
    if (J.retour && J.images > J.retour.image) ecritRetour();  // le texte de la frappe précédente : une image après le point
    moteur.tic();                                             // en plus du minuteur : si l'un des deux est ralenti par le navigateur, l'autre prépare les sons
    if (t - dernMesureSon > 0.12) { sons.mesure(); dernMesureSon = t; }
    while (J.fileTemps.length && J.fileTemps[0].te <= tv) montreTemps(J.fileTemps.shift());
    if (moteur.etat() === "marche") {
      var s = moteur.sA(tv);
      if (s >= c.sDeb) {
        while (J.iNote < J.notes.length && J.notes[J.iNote].s <= s + 1e-6 && J.notes[J.iNote].mesure <= c.b) J.iNote++;
        var n = J.iNote > 0 ? J.notes[J.iNote - 1] : null;
        var idx = n && n.mesure >= c.a && n.s + n.ds > s ? n.i : -1;
        if (idx !== J.surlignee) { J.surlignee = idx; partition.surligne(idx); }
        partition.lecture(ex.carte.qDe(Math.min(s, c.sFin - 1e-6)));
      } else partition.lecture(ex.mesures[c.a].q);
      // à la voix, un mot n'est reconnu qu'un peu après avoir été dit : le juge attend d'autant avant de déclarer une note oubliée
      if (J.juge && moteur.sA(tj) >= c.sDeb) { vitesseDuJuge(tj); J.juge.avance(moteur.sA(J.parle ? tj - J.retardVoix : tj)).forEach(noteOubliee); }
    }
    if (finMoteur) { finMoteur = false; finPlage(); if (!J) return; }
    prochaine();
  }
  /** le juge exprime les écarts en vraies millisecondes : il lui faut la vitesse en vigueur à l'heure t */
  function vitesseDuJuge(t) { if (J && J.juge && moteur.etat() === "marche") J.juge.regleFacteur(moteur.facteurA(t)); }
  function noteOubliee(p) {
    partition.colore(p.i, "oubli");
    if (E.etat !== "jeu" || !J) return;
    if (J.suivi) J.suivi.erreur();
    // la note n'a pas été frappée à temps : le point passe sous elle, en rouge. Jamais en arrière : si une frappe a déjà
    // amené le point sous une note plus loin (frappe en avance sur la suivante), il y reste.
    if (!J.temoin || E.ex.evenements[p.i].s > E.ex.evenements[J.temoin.i].s) poseTemoin(p.i, false);
    retourPlusTard({ texte: "Nota saltata", ton: "mauvais" }, null, null);
  }

  /**
   * Le point sous la note (demande de l'owner, 28/12/2026 au soir) : VERT seulement si la note a été frappée au bon moment
   * (et avec le bon nom en mode « Rythme + notes »), ROUGE sinon : trop tôt, trop tard, mauvaise note, note oubliée, frappe
   * qui ne tombe sur aucune note. Un seul point à la fois. Il RESTE sous sa note en attendant la suivante : c'est la frappe
   * suivante (ou la note suivante, si elle est oubliée) qui le fait passer sous la nouvelle note. Il ne s'éteint plus entre deux notes.
   */
  function poseTemoin(i, juste, q) {
    if (!J || !E.ex || !(i >= 0)) return;
    J.temoin = { i: i, juste: !!juste };
    partition.temoin(i, juste ? "juste" : "faux", q);
  }
  function cacheTemoin() { if (J) J.temoin = null; partition.temoin(null); }
  /**
   * Suite d'une note liée près de l'instant s : { q } ou null. On ne la refrappe pas, et beaucoup d'élèves le font (essai de l'owner
   * du 29/12/2026 : les mesures à liaisons étaient toutes rouges, sans explication).
   */
  function noteLiee(s) {
    var ex = E.ex, m = null, d = 0.2 * J.facteur;
    J.notes.forEach(function (e) {
      if (e.s > s + 0.01 || e.s + e.ds < s - d) return;
      (e.sources || []).forEach(function (o) {
        if (!o.suite) return;
        var q = ex.mesures[o.m].q + o.pos, x = Math.abs(ex.carte.sDe(q) - s);
        if (x < d) { d = x; m = { q: q }; }
      });
    });
    return m;
  }
  /** l'attaque la plus proche de l'instant s, parmi les mesures en cours de jeu (−1 : aucune) */
  function noteProche(s) {
    var c = J.courant, m = -1, d = Infinity;
    for (var k = 0; k < J.notes.length; k++) {
      var n = J.notes[k];
      if (c && (n.mesure < c.a || n.mesure > c.b)) continue;
      var e = Math.abs(n.s - s);
      if (e < d) { d = e; m = n.i; }
    }
    return m;
  }
  /**
   * Le texte (« Parfait », « Trop tôt »…) et la jauge ne sont pas écrits pendant la frappe mais à l'image d'après : l'image qui suit la
   * frappe ne contient que le point, que le navigateur déplace sans rien redessiner. Sur un téléphone lent, écrire le texte dans la
   * même image retardait le point (et la frappe suivante) de 50 à 100 ms. Une frappe plus récente remplace le texte en attente.
   */
  function retourPlusTard(phrase, ecartMs, seuils) { if (J) J.retour = { texte: phrase.texte, ton: phrase.ton, t2: "", ecartMs: ecartMs, seuils: seuils, image: J.images + 1 }; }
  function ecritRetour() {
    var r = J.retour; J.retour = null;
    dit(r.texte, r.ton); dit2(r.t2); jauge(r.ecartMs, r.seuils);
  }

  /** l'instrument choisi pour le son de la frappe (toujours un instrument connu) */
  function instrument() {
    var c = reglages.instrument;
    return RT.moteur.INSTRUMENTS.some(function (x) { return x.cle === c; }) ? c : "bois";
  }

  /** hauteur à faire entendre pour un nom de note : la plus proche de la note attendue à cet instant */
  function midiPour(note, s) {
    var avant = J.notes[J.iNote - 1], apres = J.notes[J.iNote], n = avant || apres;
    if (avant && apres && s != null && Math.abs(apres.s - s) < Math.abs(avant.s - s)) n = apres;
    var base = n && n.midi != null ? n.midi : 67;
    if (note.pc == null) return base + (E.ex.transpose || 0);
    return base + ((note.pc - (((base % 12) + 12) % 12) + 18) % 12) - 6 + (E.ex.transpose || 0);
  }

  function surAppui(a) {
    var voix = a.source === "voix";
    // réglage : celui de la voix n'écoute que la voix, celui des frappes que les frappes
    if (C) { if (a.source === "robot" || voix === !!C.voix) { C.frappes.push(a.t); if (C.passes >= CAL_ECOUTE) C.comptees++; } return; }
    if (E.etat !== "jeu" || !J || !J.juge) return;
    if (voix && !J.parle) return;
    J.source = a.source || J.source;
    var lat = voix ? reglages.latenceVoixMs / 1000 : latS() + biaisS();
    var enMarche = moteur.etat() === "marche", s = enMarche ? moteur.sA(a.t - lat) : null, c = J.courant;
    if (reglages.sonFrappes && !voix) {                       // pas de son pour un mot : il sortirait en retard et reviendrait dans le micro
      if (J.mode === 2 && a.note) J.arrets[a.cle] = sons.note(null, null, midiPour(a.note, s), 0.28); else sons.frappe(null, instrument(), 0.45);
    }
    if (reglages.vibration && a.source === "doigt" && root.navigator && root.navigator.vibrate) { try { root.navigator.vibrate(12); } catch (e) { /* refusé */ } }
    if (!enMarche || !c) return;
    vitesseDuJuge(a.t - lat);
    if (s < c.sDeb - J.niveau.fenetre / 1000 * moteur.facteurA(a.t - lat)) return;    // pendant le décompte : rien n'est jugé
    if (J.suivi) {
      suitDecalage(a.t - latS());
      s = moteur.sA(a.t - latS() - biaisS());               // décalage tenant compte de cette frappe
    }
    var r = J.juge.frappe({ s: s, nom: a.note ? a.note.nom : null, pc: a.note ? a.note.pc : null, etiquette: a.note ? a.note.etiquette : null });
    J.ouvertes[a.cle] = r.id; J.aFrappe = true;
    if (r.type === "note") {
      var ev = E.ex.evenements[r.i];
      J.reels[r.i] = { attendu: ev.s / moteur.facteurA(a.t - lat), ecartMs: r.ecartMs };
      poseTemoin(r.i, (r.classe === "parfait" || r.classe === "bon") && r.hauteur !== "fausse" && r.hauteur !== "alteration");
      if (r.large && J.suivi) J.suivi.erreur();               // frappe loin de sa note : une erreur de l'élève, pas un retard de l'appareil
      if (r.remplace) partition.marqueTrop(E.ex.carte.qDe(r.remplace.s));      // la frappe d'avant, trop loin, devient une frappe en trop
      partition.colore(r.i, r.hauteur === "fausse" ? "fausse" : r.hauteur === "alteration" ? "alteration" : r.classe);
      retourPlusTard(SC.phrase(r), r.ecartMs, J.juge.seuilsDe(r.k));
    } else {                                                  // frappe qui ne tombe sur aucune note à jouer : point rouge à SA place,
      var liee = noteLiee(s);                                 // jamais sous une note voisine, qui était peut-être juste
      r.liee = !!liee;
      if (J.suivi) J.suivi.erreur();
      poseTemoin(noteProche(s), false, liee ? liee.q : E.ex.carte.qDe(borne(s, c.sDeb, c.sFin - 1e-6)));
      partition.marqueTrop(E.ex.carte.qDe(s));
      retourPlusTard(SC.phrase(r), null, null);
    }
  }
  /** nourrit le suivi du décalage : écart brut avec la note la plus proche, si elle est assez isolée pour qu'il n'y ait pas de doute */
  function suitDecalage(t) {
    var s = moteur.sA(t), f = moteur.facteurA(t), N = J.notes, k = -1, d = Infinity;
    for (var j = Math.max(0, J.iNote - 6); j < N.length && N[j].s < s + 1; j++) { var e = Math.abs(N[j].s - s); if (e < d) { d = e; k = j; } }
    if (k < 0) return;
    var voisin = Math.min(k > 0 ? N[k].s - N[k - 1].s : Infinity, k + 1 < N.length ? N[k + 1].s - N[k].s : Infinity) / f, ec = (s - N[k].s) / f;
    if (voisin >= 0.3 && Math.abs(ec) <= Math.min(0.25, 0.5 * voisin)) J.suivi.ajoute(ec * 1000);
  }
  function surRelache(a) {
    if (J && J.arrets[a.cle]) { try { J.arrets[a.cle](); } catch (e) { /* déjà arrêté */ } delete J.arrets[a.cle]; }
    if (E.etat !== "jeu" || !J || !J.juge) return;
    var id = J.ouvertes[a.cle];
    if (id == null) return;
    delete J.ouvertes[a.cle];
    if (moteur.etat() !== "marche") return;
    var tr = a.t - latS() - biaisS();
    vitesseDuJuge(tr);
    var r = J.juge.relache(id, moteur.sA(tr));
    if (r && (r.duree === "courte" || r.duree === "longue")) {
      partition.marqueDuree(r.i, r.duree);
      var tenue = SC.phrase(r).texte + " (tenuta " + Math.round(r.tenueMs) + " ms, scritta " + Math.round(r.attenduMs) + " ms)";
      if (J.retour) J.retour.t2 = tenue; else dit2(tenue);    // le texte de la frappe n'est pas encore écrit : celui de la tenue part avec lui
    }
  }
  function surCommande(c) {
    if (!$("rtCalibEcran").hidden) {                          // fenêtre de réglage ouverte : Échap arrête la mesure, sinon ferme ; Entrée ne lance pas l'exercice
      if (c === "pause") { if (E.etat === "calibrage") arrete(); else { joueApresReglage = false; fermeCalibrage(); } }
      return;
    }
    if (c === "pause") { if (E.etat === "jeu") pause(); else if (E.etat === "calibrage") arrete(); }
    else if (c === "demarrer") { if (E.etat === "repos") veutCommencer(); else if (E.etat === "pause") reprend(); }
  }

  function finPlage() {
    if (J.iPlage + 1 < J.plages.length) { lancePlage(J.iPlage + 1, J.plages[J.iPlage + 1][0]); return; }
    if (J.ecoute) { arrete(true); dit("Ascolto finito. Tocca a te: «Comincia».", ""); return; }
    termine();
  }

  function pause() {
    if (E.etat !== "jeu" || !J || !J.courant) return;
    if (finMoteur || moteur.etat() === "fini") return;       // la dernière mesure vient de finir : le résultat arrive
    var c = J.courant, s = moteur.etat() === "marche" ? moteur.sA(horloge.maintenant() - latS()) : c.sDeb;
    moteur.pause(); videRobot(); arreteSonsTenus(); sons.coupe();
    stoppeBoucle();
    J.mPause = borne(E.ex.mesureDe(E.ex.carte.qDe(borne(s, c.sDeb, c.sFin - 1e-6))), c.a, c.b);
    regleEtat("pause");
    partition.lecture(null); partition.guide(null); cacheTemoin(); J.retour = null;
    dit("Pausa. Si riprenderà da: " + laMesure(J.mPause) + ", dopo un conto.", ""); dit2("");
  }
  function reprend() {
    if (E.etat !== "pause" || !J) return;
    if (J.parle && !(J.robot && J.robot.voix) && RT.voix && !RT.voix.ecouteDeja()) {      // le micro s'est fermé pendant la pause (page cachée) : on le rouvre
      dit("Apertura del microfono…", "");
      RT.voix.ecoute().then(function (ok) {
        if (E.etat !== "pause" || !J) return;
        if (ok) reprend(); else dit("Il microfono non è disponibile: " + RT.voix.raison(), "mauvais");
      });
      return;
    }
    var ex = E.ex, m = J.mPause, sM = ex.mesures[m].s;
    J.juge.reculeA(sM); J.ouvertes = {};
    partition.effaceDepuis(ex.mesures[m].q);
    J.notes.forEach(function (e, k) { if (e.s < sM - 1e-9 && J.juge.etatDe(k).etat === "oubliee") partition.colore(e.i, "oubli"); });
    regleEtat("jeu"); dit("Preparati…", ""); jauge(null);
    if (doc.activeElement && doc.activeElement.blur && doc.activeElement !== doc.body) doc.activeElement.blur();
    var jeton = ++jetonDepart;
    quandSonPret(function () { return jeton === jetonDepart && !!J; }, function () {
      lancePlage(J.iPlage, m);
      prochaine();
    });
  }

  function termine() {
    var run = J;
    run.juge.termine(run.courant.sFin).forEach(noteOubliee);
    arreteSonsTenus(); videRobot();
    var res = run.juge.resultats();
    J = null;
    stoppeBoucle();
    partition.surligne(-1); partition.lecture(null); partition.temoin(null); partition.guide(null); partition.regleDiscret(false);
    prepareTemps(nbTemps(E.ex.mesures[run.plages[0][0]]), false); jauge(null);
    dernier = { run: run, res: res, enregistre: false };
    regleEtat("repos");
    montreResultats(dernier); majDiag();
  }

  // ------------------------------------------------------------------
  // 6. Réglage du décalage de l'appareil (latence)
  //    L'élève frappe avec 12 clics : la médiane de ses écarts devient le décalage. Pendant la mesure, RIEN à l'écran ne bat
  //    la mesure : sur un téléphone l'image arrive avant le son, et c'est le son qu'il faut suivre.
  //    La toute première fois, « Commencer » ouvre d'abord cette fenêtre (comme le font les applications de rythme).
  // ------------------------------------------------------------------
  var CAL_PERIODE = 0.6, CAL_ECOUTE = 4, CAL_FRAPPES = 12;
  var dernierCalibrage = null, robotCalibrage = null, joueApresReglage = false;
  var calibVoix = false;     // la fenêtre de réglage sert à la voix (on dit « DO » avec chaque clic) et non aux frappes
  function aujourdHui() { var d = new Date(); function z(v) { return (v < 10 ? "0" : "") + v; } return d.getFullYear() + "-" + z(d.getMonth() + 1) + "-" + z(d.getDate()); }
  function jourFr(iso) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || ""); return m ? m[3] + "/" + m[2] + "/" + m[1] : ""; }

  /** l'avis « appareil pas réglé » sous les boutons, et la ligne d'état dans les réglages */
  function majAvisCalib() {
    $("rtAvisCalib").hidden = !!reglages.calibreLe;
    $("rtCalibEtat").textContent = reglages.calibreLe ? "Ultima regolazione su questo dispositivo: il " + jourFr(reglages.calibreLe) + "." : "Non ancora regolato su questo dispositivo.";
  }
  /** ce que le navigateur dit de sa sortie audio : à lire à voix haute pour un dépannage à distance */
  function majDiag() {
    var d = sons.diag(), t;
    if (d.etat === "absent") t = "Diagnosi del suono: non ancora partito (parte al primo «Comincia»).";
    else if (!d.avance) t = "Diagnosi del suono: il suono non è ancora partito su questo dispositivo (stato « " + d.etat + " »).";
    else t = "Diagnosi del suono: ritardo dichiarato dal browser " + (d.sortieMs != null ? d.sortieMs + " ms" : d.baseMs != null ? d.baseMs + " ms (valore di base)" : "sconosciuto") +
             " · orologio del suono: " + (d.exact ? "lettura diretta" : "lettura approssimata") + (d.dispersionMs != null ? ", variazione " + d.dispersionMs + " ms" : "") +
             " · ritardo massimo di preparazione: " + Math.max(0, Math.round(moteur.retardMax() * 1000)) + " ms · dispositivo " + (magasin.tactile() ? "tattile" : "non tattile") + " · versione " + RT.suivi.VERSION + ".";
    $("rtDiag").textContent = t;
  }
  /** quel bouton de la fenêtre est mis en avant : « commencer le réglage » au départ, « c'est bon » une fois la mesure enregistrée */
  function boutonsCalibrage(fini) {
    $("rtCalibLancer").classList.toggle("rt-principal", !fini); $("rtCalibFermer").classList.toggle("rt-principal", !!fini);
  }
  function ouvreCalibrage(pourVoix) {
    if (E.etat !== "repos" && E.etat !== "calibrage") arrete(true);
    if (E.etat !== "calibrage") { $("rtCalibMsg").textContent = ""; $("rtCalibSuivi").textContent = ""; }
    if (pourVoix === true || pourVoix === false) calibVoix = pourVoix;
    $("rtCalibEcran").classList.toggle("rt-pour-voix", calibVoix);
    $("rtCalibTitre").textContent = calibVoix ? "Regolazione del ritardo del microfono" : "Regolazione del tuo dispositivo";
    $("rtCalibFermer").textContent = calibVoix ? "Chiudi" : reglages.calibreLe ? "Chiudi" : "Più tardi";
    boutonsCalibrage(false);
    $("rtCalibEcran").hidden = false; doc.body.classList.add("rt-voile-ouvert");
  }
  function fermeCalibrage() {
    if (E.etat === "calibrage") arrete(true);
    $("rtCalibEcran").hidden = true; doc.body.classList.remove("rt-voile-ouvert");
    if (calibVoix) { calibVoix = false; joueApresReglage = false; if (RT.voix && RT.voix.ouvre) RT.voix.ouvre(); return; }    // on revient à la fenêtre « Ma voix »
    if (!reglages.calibreLe && !reglages.calibrageVu) { reglages.calibrageVu = true; magasin.enregistreReglages(reglages); }    // « plus tard » : on ne redemande pas tout seul
    majAvisCalib(); majDiag();
    if (joueApresReglage) { joueApresReglage = false; if (E.etat === "repos") commence(); }
  }
  /** « Commencer » demandé par l'élève : la toute première fois, on propose d'abord de régler l'appareil */
  function veutCommencer() {
    if (!reglages.calibreLe && !reglages.calibrageVu) { joueApresReglage = true; ouvreCalibrage(false); return; }
    commence();
  }
  function calibre() {
    if (E.etat === "calibrage") { arrete(); return; }
    arrete(true);
    ouvreCalibrage();
    if (calibVoix && !robotCalibrage && RT.voix && !RT.voix.ecouteDeja()) {      // la voix : il faut d'abord le micro
      $("rtCalibSuivi").textContent = "Apertura del microfono…";
      var jetonMicro = ++jetonDepart;
      RT.voix.ecoute().then(function (ok) {
        if (jetonMicro !== jetonDepart) return;
        $("rtCalibSuivi").textContent = "";
        if (ok) calibre(); else $("rtCalibMsg").textContent = "Il microfono non è disponibile: " + RT.voix.raison();
      });
      return;
    }
    C = { clics: [], frappes: [], file: [], robot: robotCalibrage, passes: 0, comptees: 0, txt: "", voix: calibVoix };
    robotCalibrage = null;
    regleEtat("calibrage");
    $("rtCalibMsg").textContent = "";
    var plan = [];
    for (var k = 0; k < CAL_ECOUTE + CAL_FRAPPES; k++) plan.push({ s: k * CAL_PERIODE, type: "cal", k: k, fort: k < CAL_ECOUTE });
    if (doc.activeElement && doc.activeElement.blur && doc.activeElement !== doc.body) doc.activeElement.blur();
    sons.regleVolume(reglages.volume);
    var jeton = ++jetonDepart;
    $("rtCalibSuivi").textContent = "Preparazione del suono…";
    sons.pret().then(function (parti) {
      if (jeton !== jetonDepart || !C) return;
      if (!parti) {                                           // sans son, pas de mesure possible
        arrete(true);
        $("rtCalibMsg").textContent = "Il suono non è partito su questo dispositivo: controlla il volume e l'uscita audio, poi ricomincia. Non è stato cambiato nulla.";
        return;
      }
      finMoteur = false;
      // à la voix, le dernier mot est reconnu un peu après avoir été dit : on attend plus longtemps avant de conclure
      moteur.demarre({ sDepart: 0, sFin: (CAL_ECOUTE + CAL_FRAPPES) * CAL_PERIODE + (C.voix ? 0.9 : 0.35), plan: plan, facteur: 1, delai: 0.4 });
      prochaine();
    });
  }
  function boucleCalibrage() {
    var t = horloge.maintenant();
    moteur.tic();
    if (t - dernMesureSon > 0.12) { sons.mesure(); dernMesureSon = t; }
    while (C.file.length && C.file[0] <= t) { C.file.shift(); C.passes++; }
    var txt = C.passes < CAL_ECOUTE ? "Ascolta i " + CAL_ECOUTE + " primi clic…"
      : C.voix ? "Tocca a te: di' «DO» con ogni clic. Parole sentite: " + Math.min(C.comptees, CAL_FRAPPES) + " su " + CAL_FRAPPES
      : "Tocca a te: batti con ogni clic. Battiti: " + Math.min(C.comptees, CAL_FRAPPES) + " su " + CAL_FRAPPES;
    if (txt !== C.txt) { C.txt = txt; $("rtCalibSuivi").textContent = txt; }
    if (finMoteur) { finMoteur = false; finCalibrage(); return; }
    prochaine();
  }
  function finCalibrage() {
    var r = SC.calibrage(C.frappes, C.clics), msg, voix = !!C.voix;
    r.voix = voix;
    dernierCalibrage = r;
    C = null; moteur.arrete(); regleEtat("repos");
    $("rtCalibSuivi").textContent = "";
    if (r.n >= 8 && voix) {
      reglages.latenceVoixMs = borne(r.medianeMs, -150, 700); reglages.voixRegleLe = aujourdHui();
      magasin.enregistreReglages(reglages);
      msg = "Ritardo della voce misurato: " + r.medianeMs + " ms su " + r.n + " parole (regolarità: ± " + r.dispersionMs + " ms). È memorizzato." +
            (r.dispersionMs > 40 ? " Le tue parole erano irregolari: rifai la misura per essere sicuro." : "");
      $("rtCalibFermer").textContent = "Va bene";
      boutonsCalibrage(true);
    } else if (r.n >= 8) {
      reglages.latenceMs = reglages.latenceSonMs = borne(r.medianeMs, -150, 500); reglages.calibreLe = aujourdHui(); reglages.calibrageVu = true;
      magasin.enregistreReglages(reglages); $("rtLatence").value = reglages.latenceMs;
      msg = "Ritardo misurato: " + r.medianeMs + " ms su " + r.n + " battiti (regolarità: ± " + r.dispersionMs + " ms). È memorizzato." +
            (r.dispersionMs > 40 ? " I tuoi battiti erano irregolari: rifai la misura per essere sicuro." : "");
      $("rtCalibFermer").textContent = joueApresReglage ? "Va bene, suono" : "Va bene";
      boutonsCalibrage(true);
    } else if (voix) msg = "Solo " + r.n + " parola/e sentita/e vicino a un clic su " + CAL_FRAPPES + ": ricomincia dicendo «DO» ben forte, insieme a ogni clic. Non è stato cambiato nulla.";
    else msg = "Solo " + r.n + " battito/i riconosciuto/i su " + CAL_FRAPPES + ": ricomincia battendo insieme a ogni clic. Non è stato cambiato nulla.";
    $("rtCalibMsg").textContent = msg;
    majAvisCalib(); majDiag();
  }

  /**
   * Après un essai : si presque toutes les frappes sont décalées du même côté, et régulièrement, c'est l'appareil et non l'élève.
   * On le dit, et on propose de corriger d'un geste.
   */
  function gardeRetardSon() { if (reglages.latenceSonMs == null) reglages.latenceSonMs = reglages.latenceMs; }
  function avisDecalage(d) {
    var hote = $("rtAvisDecalage"), N = d.res.notes.length, corr = null, txt = "", voix = !!(d.run.parle && d.run.source === "voix");
    vide(hote); hote.hidden = true;
    // décalage suivi pendant l'essai : on le garde pour les prochaines fois, et on le dit
    var suivi = d.run.suivi, b = suivi ? Math.round(suivi.valeur()) : 0;
    if (suivi && !d.run.decalageGarde && suivi.fiable() && Math.abs(b) >= 15) {
      d.run.decalageGarde = true; gardeRetardSon();
      reglages.latenceMs = borne(reglages.latenceMs + b, -150, 500); magasin.enregistreReglages(reglages); $("rtLatence").value = reglages.latenceMs;
      hote.appendChild(el("p", null, "I tuoi battiti arrivavano regolarmente " + Math.abs(b) + " ms " + (b > 0 ? "in ritardo" : "in anticipo") + " rispetto al clic. L'applicazione si è regolata da sola: non devi fare nulla."));
      hote.hidden = false; return;
    }
    // les frappes loin de leur note comptent ici : toutes au même endroit (150 à 330 ms), c'est un appareil jamais réglé, et l'on sait de combien
    var ec = d.res.notes.filter(function (r) { return r.etat === "jouee" && r.ecartMs != null; }).map(function (r) { return r.ecartMs; });
    if (ec.length >= 6) {
      var med = SC.mediane(ec), disp = SC.mediane(ec.map(function (e) { return Math.abs(e - med); }));
      if (Math.abs(med) >= 45 && disp <= 40) {
        corr = Math.round(med);
        txt = voix ? "Quasi tutte le tue parole sono " + (corr > 0 ? "in ritardo" : "in anticipo") + " di circa " + Math.abs(corr) + " ms, in modo regolare. " +
                     "Se dicevi bene le note con il clic, non sei tu: è il ritardo del microfono, che non è ancora ben regolato."
            : "Quasi tutti i tuoi battiti sono " + (corr > 0 ? "in ritardo" : "in anticipo") + " di circa " + Math.abs(corr) + " ms, in modo regolare. " +
              "Se battevi bene con il clic, non sei tu: è il ritardo del tuo dispositivo (suono, schermo tattile, cuffia senza fili).";
      }
    }
    if (!txt && N >= 6 && ec.length <= 0.4 * N && d.res.enTrop.length >= 0.5 * N)
      txt = voix ? "Quasi nessuna delle tue parole è caduta vicino a una nota. Se le dicevi bene a tempo, il ritardo del microfono non è regolato: fai la regolazione."
                 : "Quasi nessuno dei tuoi battiti è caduto vicino a una nota. Se battevi bene a tempo, il tuo dispositivo ha probabilmente un grande ritardo: fai la regolazione.";
    if (!txt) return;
    hote.appendChild(el("p", null, txt));
    if (corr != null) {
      var b = el("button", { type: "button", class: "rt-btn rt-petit", id: "rtCorrigerDecalage" }, "Correggi di " + Math.abs(corr) + " ms");
      b.addEventListener("click", function () {
        if (voix) {
          reglages.latenceVoixMs = borne(reglages.latenceVoixMs + corr, -150, 700); reglages.voixRegleLe = aujourdHui();
          magasin.enregistreReglages(reglages);
          vide(hote); hote.appendChild(el("p", null, "Corretto (ritardo della voce: " + reglages.latenceVoixMs + " ms). Rifai l'esercizio per vedere."));
          if (RT.voix && RT.voix.maj) RT.voix.maj();
          return;
        }
        gardeRetardSon();
        reglages.latenceMs = borne(reglages.latenceMs + corr, -150, 500); reglages.calibreLe = aujourdHui(); reglages.calibrageVu = true;
        magasin.enregistreReglages(reglages); $("rtLatence").value = reglages.latenceMs;
        vide(hote); hote.appendChild(el("p", null, "Corretto (ritardo del dispositivo: " + reglages.latenceMs + " ms). Rifai l'esercizio per vedere."));
        majAvisCalib();
      });
      hote.appendChild(b);
    }
    var b2 = el("button", { type: "button", class: "rt-btn rt-petit" }, ((voix ? reglages.voixRegleLe : reglages.calibreLe) ? "Rifai" : "Fai") + " la regolazione (10 secondi)");
    b2.addEventListener("click", function () { ouvreCalibrage(voix); });
    hote.appendChild(b2);
    hote.hidden = false;
  }

  // ------------------------------------------------------------------
  // 7. Résultats
  // ------------------------------------------------------------------
  function chiffre(titre, valeur, detail) {
    return el("div", { class: "rt-chiffre" }, [el("span", null, titre), el("b", null, String(valeur)), detail ? el("small", null, detail) : null]);
  }
  function classeDe(r) { return r.etat !== "jouee" ? "oubli" : r.hauteur === "fausse" ? "fausse" : r.hauteur === "alteration" ? "alteration" : r.classe; }

  /** remet sur la partition les couleurs d'un essai terminé (après un nouveau dessin) */
  function recolore(d) {
    partition.efface(); partition.plages(d.run.plages);
    d.res.notes.forEach(function (r, k) {
      var i = d.run.notes[k].i;
      if (r.etat === "attente") return;
      partition.colore(i, classeDe(r));
      if (r.duree === "courte" || r.duree === "longue") partition.marqueDuree(i, r.duree);
    });
    d.res.enTrop.forEach(function (x) { partition.marqueTrop(E.ex.carte.qDe(x.s)); });
    d.res.synthese.difficiles.forEach(function (m) { partition.teinte(m.mesure, "difficile"); });
  }

  function montreResultats(d) {
    var y = d.res.synthese, run = d.run, N = y.notes;
    recolore(d);
    if (!d.enregistre) {
      d.enregistre = true;
      var partiel = run.complet ? null : run.plages.map(function (p) { return nomMesure(p[0]) + (p[1] > p[0] ? "–" + nomMesure(p[1]) : ""); }).join(", ");
      d.record = magasin.ajouteScore(E.fiche.id, run.mode, { score: y.score, etoiles: y.etoiles, precision: y.precisionRythme, notes: y.pctNotes, bpm: run.bpm,
        niveau: run.niveau.cle, partiel: partiel });
      // suivi : la fiche de l'essai (les essais du robot des tests ne comptent pas, sauf demande)
      if (RT.suivi && RT.suivi.note && (!run.robot || RT.suivi.avecRobot)) {
        RT.suivi.note({ fiche: E.fiche, run: run, synthese: y, source: run.robot ? "robot" : run.source, duree: Math.round(horloge.maintenant() - run.tDebut),
          bpmDepart: E.ex.bpmDepart, plage: partiel || "", mesuresDifficiles: y.difficiles.map(function (m) { return nomMesure(m.mesure); }) });
      }
    }
    $("rtScore").textContent = y.score;
    var et = $("rtEtoiles"); vide(et);
    for (var k = 0; k < 3; k++) et.appendChild(el("span", { class: k < y.etoiles ? null : "rt-vide" }, "★"));
    var ph = y.score >= 92 ? "Excellent !" : y.score >= 80 ? "Molto bene." : y.score >= 60 ? "Bene. Ancora un po' di lavoro sulle battute segnate in rosso."
      : "Da ripassare: prova più lentamente (50 % o 75 %), battuta per battuta.";
    if (y.parfaits + y.bons + y.rates >= 4 && Math.abs(y.ecartMoyenMs) >= 15) ph += " In media batti " + Math.abs(Math.round(y.ecartMoyenMs)) + " ms troppo " + (y.ecartMoyenMs < 0 ? "presto." : "tardi.");
    if (!run.complet) ph += " (Prova su una parte dell'esercizio: non conta per il punteggio migliore.)";
    $("rtResPhrase").textContent = ph;
    var rr = $("rtResRecord"); vide(rr);
    if (d.record && d.record.record) rr.appendChild(el("b", null, d.record.precedent ? "Nuovo record! (prima: " + d.record.precedent.score + ")" : "Primo punteggio registrato."));
    else if (d.record && d.record.meilleur) rr.textContent = "Punteggio migliore: " + d.record.meilleur.score + " / 100";

    var G = $("rtChiffres"); vide(G);
    G.appendChild(chiffre("Precisione del ritmo", fr(y.precisionRythme) + " %", "scarto medio: " + Math.round(y.ecartAbsMoyenMs) + " ms"));
    if (run.mode === 2) G.appendChild(chiffre("Note riconosciute", fr(y.pctNotes) + " %", y.notesJustes + " su " + y.notesNommees + (y.notesNommees < N ? " (" + (N - y.notesNommees) + " senza nome leggibile, non richieste" + ")" : "")));
    G.appendChild(chiffre("Perfetto", y.parfaits, "su " + N + " note"));
    G.appendChild(chiffre("Bene", y.bons, "un po' in anticipo o in ritardo"));
    G.appendChild(chiffre("In anticipo / in ritardo", y.avance + " / " + y.retard, "battiti fuori dalla zona «perfetto»"));
    G.appendChild(chiffre("Troppo presto o troppo tardi", y.rates, "battiti sbagliati"));
    G.appendChild(chiffre("Note saltate", y.oubliees));
    G.appendChild(chiffre("Battiti in più", y.enTrop));
    if (y.silences) G.appendChild(chiffre("Pause rispettate", y.silencesRespectes + " / " + y.silences));
    if (run.mode === 2) G.appendChild(chiffre("Errori di solfeggio", y.notesFausses + y.alterationsOubliees, y.notesFausses + " mauvaise(s) note(s), " + y.alterationsOubliees + " ♯/♭ dimenticati"));
    if (y.dureesJugees) G.appendChild(chiffre("Durate sbagliate", y.dureesFausses + " / " + y.dureesJugees, y.courtes + " troppo corte, " + y.longues + " troppo lunghe"));

    avisDecalage(d);
    $("rtResultats").hidden = false; $("rtLegende").hidden = false;      // visible d'abord : le graphique prend la largeur du bloc
    dessineEcarts(d);
    var D = $("rtDifficiles"); vide(D);
    if (!y.difficiles.length) D.appendChild(el("p", { class: "rt-note" }, "Nessuna battuta sotto il 75 %: niente da segnalare."));
    y.difficiles.forEach(function (m) {
      var b = el("button", { type: "button", class: "rt-btn rt-petit" }, laMesure(m.mesure, true) + " · " + fr(m.score) + " % · rifai");
      b.addEventListener("click", function () { commence([[m.mesure, m.mesure]]); });
      D.appendChild(b);
    });
    $("rtRejouerDifficiles").disabled = !y.difficiles.length;
    dessineHistorique(run.mode);
    majRecord(); dessineListes();
    dit("Finito: " + y.score + " / 100. Gli errori sono segnati sullo spartito.", y.score >= 80 ? "ok" : y.score >= 60 ? "moyen" : "mauvais"); dit2("");
    $("rtResultats").scrollIntoView({ behavior: "smooth", block: "start" });
  }

  /** petit graphique : l'écart de chaque frappe (haut = en retard, bas = en avance) */
  function dessineEcarts(d) {
    var hote = $("rtEcarts"), notes = d.res.notes, n = notes.length, F = d.run.niveau.fenetre, NS = "http://www.w3.org/2000/svg";
    vide(hote);
    $("rtEcartsBloc").hidden = n < 2;
    if (n < 2) return;
    var W = Math.max(300, hote.clientWidth || 600), H = 120, y0 = 52, amp = 44;
    function s(nom, attrs) { var e = doc.createElementNS(NS, nom); for (var k in attrs) e.setAttribute(k, attrs[k]); return e; }
    var svg = s("svg", { viewBox: "0 0 " + W + " " + H, role: "img", "aria-label": "Scarto di ogni battito rispetto al momento previsto" });
    svg.appendChild(s("rect", { x: 0, y: y0 - amp * d.run.niveau.bon / F, width: W, height: 2 * amp * d.run.niveau.bon / F, fill: "var(--rt-bon)", opacity: 0.13 }));
    svg.appendChild(s("rect", { x: 0, y: y0 - amp * d.run.niveau.parfait / F, width: W, height: 2 * amp * d.run.niveau.parfait / F, fill: "var(--rt-parfait)", opacity: 0.2 }));
    svg.appendChild(s("line", { x1: 0, x2: W, y1: y0, y2: y0, stroke: "var(--muted)", "stroke-width": 1 }));
    var mesPrec = null;
    notes.forEach(function (r, k) {
      var x = (k + 0.5) / n * W, ev = d.run.notes[k];
      if (mesPrec !== null && ev.mesure !== mesPrec) svg.appendChild(s("line", { x1: (k / n) * W, x2: (k / n) * W, y1: 4, y2: H - 4, stroke: "var(--line)", "stroke-width": 1 }));
      mesPrec = ev.mesure;
      if (r.etat !== "jouee") { svg.appendChild(s("rect", { x: x - 1.5, y: H - 16, width: 3, height: 12, fill: "var(--rt-oubli)" })); return; }
      svg.appendChild(s("circle", { cx: x, cy: y0 - amp * borne(r.ecartMs / F, -1.15, 1.15), r: Math.max(2.2, Math.min(4.5, W / n / 3)), fill: "var(--rt-" + (r.classe === "rate" ? "rate" : r.classe) + ")" }));
    });
    hote.appendChild(svg);
  }

  function dessineHistorique(mode) {
    var H = $("rtHistorique"), h = magasin.scores(E.fiche.id, mode).historique.slice(0, 8);
    vide(H);
    if (!h.length) { H.appendChild(el("p", { class: "rt-note" }, "Ancora nessuna prova registrata.")); return; }
    var t = el("table", { class: "rt-histo" }), tete = el("tr");
    ["Data", "Punteggio", "Ritmo", mode === 2 ? "Note" : null, "Velocità", "Tolleranza", "Battute"].forEach(function (c) { if (c) tete.appendChild(el("th", null, c)); });
    t.appendChild(tete);
    h.forEach(function (e) {
      var l = el("tr");
      [dateCourte(e.date), e.score + " " + etoilesTxt(e.etoiles || 0), (e.precision != null ? fr(e.precision) + " %" : ""), mode === 2 ? (e.notes != null ? fr(e.notes) + " %" : "") : null,
       (e.bpm || "") + " al minuto", SC.NIVEAUX[e.niveau] ? SC.NIVEAUX[e.niveau].nom : "", e.partiel ? String(e.partiel) : "tout"].forEach(function (c) { if (c !== null) l.appendChild(el("td", null, String(c))); });
      t.appendChild(l);
    });
    H.appendChild(el("div", { class: "rt-histo-cadre" }, t));
  }

  /** clic sur la partition : détail d'une note après un essai */
  function surClicPartition(c) {
    if (c.type !== "note" || !dernier || E.etat !== "repos") { partition.fermeBulle(); return; }
    var k = -1;
    dernier.run.notes.forEach(function (e, j) { if (e.i === c.i) k = j; });
    if (k < 0) { partition.fermeBulle(); return; }
    var r = dernier.res.notes[k], ev = dernier.run.notes[k], reel = dernier.run.reels[ev.i], L = [];
    function sec(v) { return (Math.round(v * 100) / 100).toFixed(2).replace(".", ",") + " s"; }
    if (r.etat === "jouee" && reel) {
      L.push("Prevista a " + sec(reel.attendu) + " · suonata a " + sec(reel.attendu + reel.ecartMs / 1000) + " (dall'inizio del brano, a questa velocità)");
    }
    SC.detail(r, dernier.run.mode).forEach(function (l) { L.push(l); });
    partition.montreBulle(ev.i, laMesure(ev.mesure, true) + (ev.etiquette && dernier.run.mode === 2 ? " · " + ev.etiquette : "") + " · " +
      (r.etat !== "jouee" ? "saltata" : r.classe === "parfait" ? "perfetto" : r.classe === "bon" ? "bene" : r.sens === "avance" ? "troppo presto" : "troppo tardi"), L);
  }

  // ------------------------------------------------------------------
  // 8. Robot d'essai (tests automatiques) : envoie des frappes avec des écarts connus
  // ------------------------------------------------------------------
  /**
   * o : { ecart(ev, k) → ms ou null (pas de frappe), note(ev, k) → { nom, pc, etiquette } (mode solfège),
   *       tenue(ev, k) → part de la durée écrite (défaut 0,9), enTrop : [positions en noires] }
   * Les frappes passent par le même chemin que celles du clavier (surAppui / surRelache), avec leur heure exacte.
   */
  function planifieRobot(a, b) {
    var o = J.robot, maintenant = horloge.maintenant();
    function plus(fn, t, avance) { minuteriesRobot.push(root.setTimeout(fn, Math.max(0, (t - maintenant) * 1000 - avance))); }
    J.notes.forEach(function (ev, k) {
      if (ev.mesure < a || ev.mesure > b) return;
      var ecart = o.ecart ? o.ecart(ev, k) : 0;
      if (ecart == null) return;
      if (o.voix) {                                           // mot « dit » à l'heure tV, reçu o.voix.retard secondes plus tard
        var tV = moteur.tDe(ev.s) + reglages.latenceVoixMs / 1000 + ecart / 1000, nomDit = o.note ? o.note(ev, k).nom : ev.nom;
        if (J.juge && J.juge.etatDe(k).etat !== "attente") return;
        if (tV < maintenant - 0.01) return;
        plus(function () { surAppui({ cle: "v:" + nomDit, t: tV, note: RT.entrees.noteNaturelle(nomDit), source: "voix" }); }, tV + (o.voix.retard == null ? 0.2 : o.voix.retard), 0);
        return;
      }
      var tF = moteur.tDe(ev.s) + latS() + ecart / 1000;
      if (J.juge && J.juge.etatDe(k).etat !== "attente") return;                       // déjà jouée (nouveau plan après un changement de vitesse)
      if (tF < maintenant - 0.01) return;
      var note = J.mode === 2 ? (o.note ? o.note(ev, k) : { nom: ev.nom, pc: ev.pc, etiquette: ev.etiquette }) : null;
      var tR = tF + (o.tenue ? o.tenue(ev, k) : 0.9) * ev.ds / moteur.facteur();
      plus(function () { surAppui({ cle: "r:" + k, t: tF, note: note, source: "robot" }); }, tF, 25);
      plus(function () { surRelache({ cle: "r:" + k, t: tR }); }, tR, 5);
    });
    (o.enTrop || []).forEach(function (q, n) {
      var m = E.ex.mesureDe(q);
      if (m < a || m > b) return;
      var tF = moteur.tDe(E.ex.carte.sDe(q)) + latS();
      if (tF < maintenant - 0.01) return;
      plus(function () { surAppui({ cle: "x:" + n, t: tF, note: J.mode === 2 ? RT.entrees.noteNaturelle(0) : null, source: "robot" }); }, tF, 25);
      plus(function () { surRelache({ cle: "x:" + n, t: tF + 0.05 }); }, tF + 0.05, 5);
    });
  }

  // ------------------------------------------------------------------
  // 9. Branchements
  // ------------------------------------------------------------------
  function branche() {
    $("rtOngletLivre").addEventListener("click", function () { onglet(false); });
    $("rtOngletMes").addEventListener("click", function () { onglet(true); });
    $("rtFichier").addEventListener("change", function () { var f = this.files && this.files[0]; this.value = ""; importe(f); });
    var depot = $("rtDepot");
    root.addEventListener("dragover", function (e) { if (e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], "Files") >= 0) { e.preventDefault(); depot.classList.add("rt-survol"); } });
    root.addEventListener("dragleave", function (e) { if (!e.relatedTarget) depot.classList.remove("rt-survol"); });
    root.addEventListener("drop", function (e) {
      depot.classList.remove("rt-survol");
      if (!e.dataTransfer || !e.dataTransfer.files || !e.dataTransfer.files.length) return;
      e.preventDefault(); onglet(true); importe(e.dataTransfer.files[0]);
    });

    $("rtPartie").addEventListener("change", function () { E.partie = +this.value; E.selection = null; E.modeVoulu = E.mode; E.bpmVoulu = E.bpm; construitEx(); sauvePrefs(); });
    $("rtVoix").addEventListener("change", function () {
      var v = this.value;
      E.selection = v === "tout" ? { type: "tout" } : v.charAt(0) === "p" ? { type: "portee", n: +v.slice(2) } : { type: "voix", id: v.slice(2) };
      E.modeVoulu = E.mode; E.bpmVoulu = E.bpm; construitEx(); sauvePrefs();
    });
    $("rtMode").addEventListener("click", function (e) {
      var b = e.target.closest("button"); if (!b || b.disabled) return;
      regleMode(+b.getAttribute("data-v")); sauvePrefs();
    });
    $("rtModeGamme").addEventListener("click", function () {
      var g = magasin.gammes();
      if (g.length && E.etat === "repos") ouvre(g[0].id, { mode: 2 });
    });
    $("rtNiveau").addEventListener("click", function (e) {
      var b = e.target.closest("button"); if (!b || b.disabled) return;
      reglages.niveau = b.getAttribute("data-v"); magasin.enregistreReglages(reglages); majMode();
    });
    $("rtBpm").addEventListener("change", function () { regleBpm(this.value); });
    $("rtMoins").addEventListener("click", function () { regleBpm(E.bpm - (E.bpm > 100 ? 4 : 2)); });
    $("rtPlus").addEventListener("click", function () { regleBpm(E.bpm + (E.bpm >= 100 ? 4 : 2)); });
    $("rtPcts").addEventListener("click", function (e) { var b = e.target.closest("button"); if (b && E.ex) regleBpm(E.ex.bpmDepart * (+b.getAttribute("data-p")) / 100); });
    $("rtDe").addEventListener("change", function () { reglePlage(+this.value, Math.max(+this.value, E.a)); });
    $("rtA").addEventListener("change", function () { reglePlage(Math.min(E.de, +this.value), +this.value); });
    $("rtTout").addEventListener("click", function () { reglePlage(0, E.ex.mesures.length - 1); });

    $("rtCommencer").addEventListener("click", function () { if (E.etat === "jeu" || E.etat === "pause") arrete(); else veutCommencer(); });
    $("rtPause").addEventListener("click", function () { if (E.etat === "pause") reprend(); else pause(); });
    $("rtRecommencer").addEventListener("click", function () { commence(J ? J.plages : dernier ? dernier.run.plages : null); });
    $("rtEcouter").addEventListener("click", function () { if (E.etat === "ecoute") arrete(); else commence(null, true); });
    // les mêmes commandes, en haut de l'écran pendant le jeu : sur un téléphone, la rangée du dessus n'est plus visible à ce moment-là
    $("rtJeuPause").addEventListener("click", function () { if (E.etat === "pause") reprend(); else pause(); });
    $("rtJeuRecommencer").addEventListener("click", function () { if (J && (E.etat === "jeu" || E.etat === "pause")) commence(J.plages); });
    $("rtJeuArreter").addEventListener("click", function () { if (E.etat === "jeu" || E.etat === "pause") arrete(); });

    $("rtAffichage").addEventListener("change", function () { reglages.affichage = this.value; magasin.enregistreReglages(reglages); dessinePartition(); });
    function zoome(d) {
      var z = borne(Math.round((partition.zoom() + d) * 100) / 100, 0.45, 1.8);
      reglages.zoom = z; magasin.enregistreReglages(reglages); partition.redessine(z);
    }
    $("rtZoomMoins").addEventListener("click", function () { zoome(-0.1); });
    $("rtZoomPlus").addEventListener("click", function () { zoome(0.1); });

    $("rtRejouerDifficiles").addEventListener("click", function () { if (dernier) commence(groupes(dernier.res.synthese.difficiles.map(function (m) { return m.mesure; }))); });
    $("rtRejouerTout").addEventListener("click", function () { commence(dernier ? dernier.run.plages : null); });
    $("rtVoirPartition").addEventListener("click", function () { $("rtCadre").scrollIntoView({ behavior: "smooth", block: "center" }); });

    // réglages
    $("rtLatence").value = reglages.latenceMs; $("rtExiger").checked = !!reglages.exigerAlterations; $("rtDurees").checked = !!reglages.jugerDurees;
    $("rtMetronome").checked = !!reglages.metronome; $("rtAideVisuelle").checked = !!reglages.aideVisuelle; $("rtAnneau").checked = !!reglages.anneau; $("rtSonNotes").checked = !!reglages.sonNotes; $("rtVolume").value = Math.round(reglages.volume * 100);
    // son de la frappe : « Aucun son » ou un instrument ; le bouton à côté le fait entendre
    var choixInstr = $("rtInstrument");
    [{ cle: "aucun", nom: "Nessun suono" }].concat(RT.moteur.INSTRUMENTS).forEach(function (x) {
      var o = doc.createElement("option"); o.value = x.cle; o.textContent = x.nom; choixInstr.appendChild(o);
    });
    reglages.instrument = instrument();
    choixInstr.value = reglages.sonFrappes ? reglages.instrument : "aucun";
    function essaieInstrument() { sons.regleVolume(reglages.volume); sons.frappe(null, instrument(), 0.6); }
    choixInstr.addEventListener("change", function () {
      if (this.value === "aucun") reglages.sonFrappes = false;
      else { reglages.instrument = this.value; reglages.sonFrappes = true; essaieInstrument(); }
      $("rtInstrumentEssai").disabled = !reglages.sonFrappes;
      magasin.enregistreReglages(reglages);
    });
    $("rtInstrumentEssai").disabled = !reglages.sonFrappes;
    $("rtInstrumentEssai").addEventListener("click", essaieInstrument);
    $("rtVibration").checked = !!reglages.vibration; $("rtVibrationBloc").hidden = !(root.navigator && root.navigator.vibrate && magasin.tactile());
    $("rtLatence").addEventListener("change", function () { reglages.latenceMs = reglages.latenceSonMs = borne(Math.round(+this.value) || 0, -150, 500); this.value = reglages.latenceMs; magasin.enregistreReglages(reglages); });
    [["rtExiger", "exigerAlterations"], ["rtDurees", "jugerDurees"], ["rtMetronome", "metronome"], ["rtAideVisuelle", "aideVisuelle"], ["rtAnneau", "anneau"], ["rtVibration", "vibration"], ["rtSonNotes", "sonNotes"]].forEach(function (p) {
      $(p[0]).addEventListener("change", function () { reglages[p[1]] = this.checked; magasin.enregistreReglages(reglages); });
    });
    $("rtVolume").addEventListener("input", function () { reglages.volume = borne(+this.value / 100, 0, 1); sons.regleVolume(reglages.volume); magasin.enregistreReglages(reglages); });
    $("rtCalibrer").addEventListener("click", function () { if (E.etat !== "calibrage") calibVoix = false; calibre(); });
    $("rtCalibLancer").addEventListener("click", function () { calibre(); });
    $("rtCalibFermer").addEventListener("click", fermeCalibrage);
    doc.addEventListener("keydown", function (ev) {           // Échap, fenêtre de réglage ouverte et pas de mesure en cours : on ferme, sans lancer l'exercice
      if (ev.key === "Escape" && !$("rtCalibEcran").hidden && E.etat !== "calibrage") { joueApresReglage = false; fermeCalibrage(); }
    });
    $("rtAvisCalibBtn").addEventListener("click", function () { joueApresReglage = false; ouvreCalibrage(false); });
    $("rtReglages").addEventListener("toggle", majDiag);
    // Le son est réveillé dès le premier geste sur la page : au moment de « Commencer », la sortie du téléphone est déjà partie.
    ["pointerup", "mousedown", "touchend", "keydown"].forEach(function (type) {
      doc.addEventListener(type, function reveil() {
        var c = sons.contexte();
        if (!c || c.state === "running") doc.removeEventListener(type, reveil, true);
      }, true);
    });
    majAvisCalib(); majDiag();

    // frappes : clavier + boutons
    entrees.brancheClavier(root);
    entrees.pave($("rtFrappe"), "frappe", null);
    // Écran tactile, mode « Rythme » : toute la partition est aussi une zone de frappe. Un doigt posé un peu au-dessus du bouton
    // comptait pour rien (note « oubliée ») et pouvait même faire défiler la partition en plein jeu.
    entrees.pave($("rtCadre"), "cadre", null, { sansAspect: true, si: function (ev) { return E.etat === "jeu" && E.mode === 1 && ev.pointerType !== "mouse"; } });
    entrees.pave($("rtCalibFrappe"), "calibrage", null);
    RT.entrees.libellesTouches().then(function (l) {
      libelles = l;
      $("rtAideBlanches").textContent = RT.entrees.TOUCHE_DE_BLANCHE.map(function (c) { return l[c]; }).join(" ");
      $("rtAideNoires").textContent = ["KeyW", "KeyE", "KeyT", "KeyY", "KeyU"].map(function (c) { return l[c]; }).join(" ");
      if (E.ex) majClavier();
    });

    // onglet caché : pause ; fenêtre redimensionnée : nouveau dessin
    doc.addEventListener("visibilitychange", function () { if (doc.hidden) { if (E.etat === "jeu") pause(); else if (E.etat === "ecoute" || E.etat === "calibrage") arrete(); } });
    doc.addEventListener("visibilitychange", function () { if (!doc.hidden) chercheVersion(); });
    var attente = 0;
    root.addEventListener("resize", function () {
      if (E.etat === "jeu") calePage(); else ajusteCadre();
      root.clearTimeout(attente);
      attente = root.setTimeout(function () {
        if (!partition.largeurChangee()) return;
        partition.redessine(reglages.zoom || RT.partition.zoomPour($("rtPartition").clientWidth || 800));
        if (E.etat === "jeu" || E.etat === "pause") deuxLignesVisibles();
        if (dernier) dessineEcarts(dernier);
      }, 300);
    });
  }

  /**
   * Page restée ouverte sur un téléphone : elle garde l'ancienne version pendant des jours. En revenant dessus (et à l'ouverture), on
   * demande au site quelle version il a ; si elle est plus récente et que rien n'est en cours, la page se recharge sur le même exercice.
   */
  function chercheVersion() {
    if (!/^https?:$/.test(root.location.protocol) || !root.fetch || E.etat !== "repos") return Promise.resolve(null);
    return root.fetch(root.location.pathname + "?maj=" + Date.now(), { cache: "no-store" }).then(function (r) { return r.ok ? r.text() : ""; }).then(function (t) {
      var m = /rt-app\.js\?v=(\w+)/.exec(t), v = m ? m[1] : "", deja = "";
      if (!v || v <= RT.suivi.VERSION) return v;               // jamais vers une version plus ancienne (copie gardée en route)
      try { deja = root.sessionStorage.getItem("rt.maj") || ""; if (deja === v) return v; root.sessionStorage.setItem("rt.maj", v); } catch (e) { return v; }
      if (E.etat === "repos" && $("rtResultats").hidden && $("rtCalibEcran").hidden && !doc.body.classList.contains("rt-voile-ouvert"))
        root.location.replace(root.location.pathname + "?" + (E.fiche && E.fiche.id ? "exo=" + encodeURIComponent(E.fiche.id) + "&" : "") + "v=" + v);
      else { try { root.sessionStorage.removeItem("rt.maj"); } catch (e2) { /* rien */ } }
      return v;
    }).catch(function () { return null; });
  }

  function demarre() {
    branche();
    dessineListes();
    var params = null, voulu = null, mode = 0;
    try { params = new root.URLSearchParams(root.location.search); voulu = params.get("exo"); mode = +params.get("mode") || 0; } catch (e) { /* vieux navigateur */ }
    var der = magasin.prefs("_dernier").id, livre = magasin.livre();
    if (!(voulu && ouvre(voulu, { mode: mode })) && !(der && ouvre(der)) && livre.length) ouvre(livre.slice().sort(function (a, b) { return a.num - b.num; })[0].id);
    if (E.fiche && E.fiche.type === "import") onglet(true);
    if (/^#mes-partitions/.test(root.location.hash || "")) { onglet(true); $("rtChoix").scrollIntoView({ block: "start" }); }
    if (RT.suivi && RT.suivi.branche) {
      RT.suivi.branche({ magasin: magasin, ouvre: ouvre, sons: sons, horloge: horloge, etat: function () { return E.etat; },
        reglePct: function (p) { if (E.ex) regleBpm(Math.round(E.ex.bpmDepart * p / 100)); } });
    }
    if (RT.voix && RT.voix.branche) {
      RT.voix.branche({ sons: sons, reglages: reglages, magasin: magasin, surAppui: surAppui, arrete: arrete, majMode: majMode,
        etat: function () { return E.etat; }, mode: function () { return E.mode; }, enReglage: function () { return !!(C && C.voix); },
        regleRetard: function () { ouvreCalibrage(true); } });
    }
    chercheVersion();
  }

  // accès pour les essais automatiques (et pour le dépannage dans la console)
  RT.app = {
    chercheVersion: chercheVersion, ouvre: ouvre, commence: commence, pause: pause, reprend: reprend, arrete: arrete, calibre: calibre, importeOctets: importeOctets,
    ouvreCalibrage: ouvreCalibrage, fermeCalibrage: fermeCalibrage, veutCommencer: veutCommencer, reglages: function () { return reglages; },
    regleBpm: regleBpm, reglePlage: reglePlage,
    regleMode: regleMode,
    regleNiveau: function (n) { if (SC.NIVEAUX[n]) { reglages.niveau = n; majMode(); } },
    regleReglage: function (k, v) { reglages[k] = v; },
    robot: function (o) { robotAttente = o || {}; },
    robotCalibrage: function (fn) { robotCalibrage = fn; },
    ouvreCalibrageVoix: function () { ouvreCalibrage(true); },
    etat: function () {
      return { etat: E.etat, id: E.fiche ? E.fiche.id : null, mode: E.mode, bpm: E.bpm, de: E.de, a: E.a, vue: E.vue, partie: E.partie, selection: E.selection,
               notes: E.ex ? E.ex.evenements.length : 0, mesures: E.ex ? E.ex.mesures.length : 0, aHauteurs: E.ex ? E.ex.aHauteurs : false,
               sonNotes: J ? J.sonNotes : null, sonnees: J ? J.sonnees : null,
               facteur: J ? J.facteur : null, plage: J && J.courant ? [J.courant.a, J.courant.b] : null, mPause: J ? J.mPause : null,
               sons: sons.etat(), retardMax: moteur.retardMax(), partition: partition.etat(), refusDessin: E.refusDessin || [], ligne: !!E.xmlLigne };
    },
    resultats: function () { return dernier ? { synthese: dernier.res.synthese, notes: dernier.res.notes, enTrop: dernier.res.enTrop, complet: dernier.run.complet, record: dernier.record } : null; },
    calibrage: function () { return dernierCalibrage; },
    exercice: function () { return E.ex; },
    _interne: { moteur: moteur, sons: sons, partition: partition, entrees: entrees, magasin: magasin, juge: function () { return J ? J.juge : null; }, essai: function () { return J; } }
  };

  if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", demarre); else demarre();
})(typeof window !== "undefined" ? window : globalThis);
