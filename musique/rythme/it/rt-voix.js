// GÉNÉRÉ par traduction/traduire.cjs à partir de rythme/js/rt-voix.js : ne pas modifier à la main.
/* ==========================================================================
   Rhythm Trainer — rt-voix.js  (10/10 : dire le nom des notes à voix haute)
   Tout se passe DANS LA PAGE : aucun son n'est envoyé nulle part, aucun service
   de reconnaissance n'est appelé. L'élève dit d'abord chaque nom de note
   (apprentissage) ; ensuite chaque mot dit est comparé à ces modèles.

   1. noyau()  : analyse du son, sans navigateur (aussi lancée dans le fil du
                 son et dans les essais node). Repère le début de chaque mot et
                 rend ses traits (tranches de 10 ms autour du début de la voyelle).
   2. modèles  : comparaison d'un mot aux modèles (alignement souple), contrôle
                 des modèles entre eux.
   3. micro    : prise du son (getUserMedia, sans filtre ni correction de volume)
                 et envoi au noyau.
   4. écran    : la fenêtre « Ma voix » (apprentissage, essai, réglage du retard).
   Limites connues : essayé avec des voix de synthèse seulement ; voir RAPPORT_APPLI.md § 15.
   ========================================================================== */
(function (root) {
  "use strict";
  var RT = root.RT = root.RT || {};

  // ------------------------------------------------------------------
  // 1. Le noyau : ne se sert de RIEN en dehors de lui-même (il est recopié tel quel dans le fil du son)
  // ------------------------------------------------------------------
  function noyau() {
    var NB = 26, NC = 13, AVANT = 5, APRES = 8, K = 128;       // bandes, coefficients, tranches gardées avant / après le début de la voyelle
    var CLICS = [1175, 1760];                                  // les deux sons du métronome (rt-moteur.js, clic) : leurs bandes sont ignorées

    function prepareFft(N) {
      var rev = new Uint16Array(N), bits = Math.round(Math.log(N) / Math.LN2), i, j, c = new Float32Array(N / 2), s = new Float32Array(N / 2);
      for (i = 0; i < N; i++) { var r = 0; for (j = 0; j < bits; j++) if (i & (1 << j)) r |= 1 << (bits - 1 - j); rev[i] = r; }
      for (i = 0; i < N / 2; i++) { c[i] = Math.cos(2 * Math.PI * i / N); s[i] = -Math.sin(2 * Math.PI * i / N); }
      return { N: N, rev: rev, cos: c, sin: s };
    }
    function fft(P, re, im) {
      var N = P.N, i, j, k, pas, demi, tr, ti, ur, ui, w;
      for (i = 0; i < N; i++) { j = P.rev[i]; if (j > i) { tr = re[i]; re[i] = re[j]; re[j] = tr; } }
      for (i = 0; i < N; i++) im[i] = 0;
      for (pas = 2; pas <= N; pas <<= 1) {
        demi = pas >> 1; w = N / pas;
        for (i = 0; i < N; i += pas) {
          for (j = 0, k = 0; j < demi; j++, k += w) {
            ur = P.cos[k]; ui = P.sin[k];
            tr = re[i + j + demi] * ur - im[i + j + demi] * ui; ti = re[i + j + demi] * ui + im[i + j + demi] * ur;
            re[i + j + demi] = re[i + j] - tr; im[i + j + demi] = im[i + j] - ti;
            re[i + j] += tr; im[i + j] += ti;
          }
        }
      }
    }
    function mel(f) { return 2595 * Math.log(1 + f / 700) / Math.LN10; }
    function hz(m) { return 700 * (Math.pow(10, m / 2595) - 1); }

    /**
     * fe : fréquence d'échantillonnage. Rend un analyseur :
     *   pousse(x, t0) : x = Float32Array d'échantillons, t0 = heure (s) du premier → liste d'événements
     *     { type: "mot",  t, traits, niveau }    un mot : t = heure du début de la voyelle, traits = 13 × 13 nombres
     *     { type: "rien", t, cause }             un son qui n'est pas un mot (trop bref, trop faible, sifflement)
     *   regleNiveau(dB | null) : le niveau habituel de la voix (appris pendant l'apprentissage) ; les sons bien plus faibles sont ignorés
     */
    function cree(fe) {
      var N = fe >= 30000 ? 1024 : 512, pas = Math.round(fe * 0.010), P = prepareFft(N);
      var fen = new Float32Array(N), anneau = new Float32Array(N), re = new Float32Array(N), im = new Float32Array(N), ecr = 0, total = 0, i, b;
      for (i = 0; i < N; i++) fen[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (N - 1));
      // bancs de filtres en triangle, de 100 Hz à 7600 Hz (ou presque la moitié de fe)
      var fmax = Math.min(7600, fe * 0.475), m0 = mel(100), m1 = mel(fmax), bords = [], filtres = [], graves = 0, clic = [], S = [];
      for (b = 0; b < NB + 2; b++) bords.push(hz(m0 + (m1 - m0) * b / (NB + 1)) * N / fe);
      for (b = 0; b < NB; b++) {
        var g = bords[b], c = bords[b + 1], d = bords[b + 2], k0 = Math.max(1, Math.ceil(g)), k1 = Math.min(N / 2 - 1, Math.floor(d)), poids = [];
        for (i = k0; i <= k1; i++) poids.push(i <= c ? (i - g) / (c - g || 1) : (d - i) / (d - c || 1));
        if (!poids.length) { k0 = Math.max(1, Math.round(c)); poids = [1]; }
        filtres.push({ k0: k0, poids: poids });
        if (c * fe / N < 900) graves = b + 1;                   // bandes « graves » : là où toute voyelle est forte, et où « s », « f » et le clic n'ont presque rien
        clic.push(CLICS.some(function (f) { var q = f * N / fe; return q > g - 3 && q < d + 3; }));   // 3 cases de marge : la fenêtre d'analyse étale un son pur
        if (c * fe / N < 4000 && !clic[b]) S.push(b);           // bandes où l'on guette l'arrivée d'une voyelle
      }
      // une bande du métronome prend la valeur de ses voisines : rang des deux voisines libres et poids
      var pont = [];
      for (b = 0; b < NB; b++) {
        if (!clic[b]) { pont.push(null); continue; }
        var a1 = b - 1, a2 = b + 1; while (a1 >= 0 && clic[a1]) a1--; while (a2 < NB && clic[a2]) a2++;
        pont.push(a1 < 0 ? [a2, a2, 0] : a2 >= NB ? [a1, a1, 0] : [a1, a2, (b - a1) / (a2 - a1)]);
      }
      var cosDct = new Float32Array(NC * NB);
      for (i = 0; i < NC; i++) for (b = 0; b < NB; b++) cosDct[i * NB + b] = Math.cos(Math.PI * i * (b + 0.5) / NB);

      var L = new Float32Array(K * NB), Ll = new Float32Array(K * NB), nivG = new Float32Array(K), nivT = new Float32Array(K),
          flux = new Float32Array(K), nbM = new Float32Array(K), tps = new Float64Array(K), brut = new Float32Array(NB);
      var it = -1, creteB = new Float32Array(NB), fondB = new Float32Array(NB), bruit = null, ref = null, dernier = -1000, attente = null, ev = [], espion = null;
      var niveauMot = -200, creux = 200;                        // niveau du dernier mot, et niveau le plus bas entendu depuis
      for (b = 0; b < NB; b++) { creteB[b] = -200; fondB[b] = 200; }
      function ix(t) { return ((t % K) + K) % K; }

      function trame(tFin) {
        var j, k, e, f, sG = 0, sT = 0;
        it++;
        var o = ix(it) * NB;
        for (j = 0; j < N; j++) re[j] = anneau[(ecr + j) % N] * fen[j];
        fft(P, re, im);
        for (b = 0; b < NB; b++) {
          f = filtres[b]; e = 0;
          for (j = 0; j < f.poids.length; j++) { k = f.k0 + j; e += f.poids[j] * (re[k] * re[k] + im[k] * im[k]); }
          brut[b] = 10 * Math.log(e + 1e-9) / Math.LN10;
          if (!clic[b]) { sT += e; if (b < graves) sG += e; }
        }
        for (b = 0; b < NB; b++) L[o + b] = pont[b] ? brut[pont[b][0]] + (brut[pont[b][1]] - brut[pont[b][0]]) * pont[b][2] : brut[b];
        for (b = 0; b < NB; b++) {
          var l = (L[o + Math.max(0, b - 1)] + L[o + b] + L[o + Math.min(NB - 1, b + 1)]) / 3;   // lissé : la hauteur de la voix ne fait pas « bouger » les bandes
          Ll[o + b] = l;
          creteB[b] = Math.max(l, creteB[b] - 0.06);            // le plus fort entendu récemment dans cette bande (redescend de 6 dB par seconde)
          fondB[b] = Math.min(l, fondB[b] + 0.02);              // son bruit de fond (remonte de 2 dB par seconde)
        }
        var nG = 10 * Math.log(sG + 1e-9) / Math.LN10, nT = 10 * Math.log(sT + 1e-9) / Math.LN10;
        nivG[ix(it)] = nG; nivT[ix(it)] = nT; tps[ix(it)] = tFin - N / (2 * fe);
        bruit = bruit === null ? nG : Math.min(bruit + 0.02, nG);
        if (ref !== null) ref -= 0.005;                         // sans mot, le niveau de référence redescend doucement (0,5 dB par seconde)
        if (nG < creux) creux = nG;
        // arrivée d'un son : montée, en 30 ms, des bandes au-dessous de 4 kHz. Chaque bande a son plancher : 25 dB sous ce qu'elle a
        // eu de plus fort récemment, et jamais moins de 6 dB au-dessus de son bruit de fond.
        var o3 = ix(it - 3) * NB, s = 0, nb = 0, F;
        if (it >= 3) for (j = 0; j < S.length; j++) {
          b = S[j]; F = Math.max(creteB[b] - 25, fondB[b] + 6);
          var dd = Math.max(Ll[o + b], F) - Math.max(Ll[o3 + b], F);
          if (dd >= 6) nb++;
          if (dd > 12) dd = 12;
          if (dd > 0) s += dd;
        }
        flux[ix(it)] = s / S.length; nbM[ix(it)] = nb;
        if (espion) espion({ it: it, t: tps[ix(it)], graves: nG, tout: nT, montee: flux[ix(it)], bandes: nb, ref: ref, bruit: bruit });
        if (it < 8) return;
        var cc = it - 3;                                        // on juge la tranche d'il y a 30 ms : il faut voir ce qui la suit
        if (!attente && cc - dernier >= 15 && flux[ix(cc)] >= 2.5 && nbM[ix(cc)] >= 4) {
          var sommet = true;
          for (j = 1; j <= 3; j++) if (flux[ix(cc - j)] > flux[ix(cc)] || flux[ix(cc + j)] >= flux[ix(cc)]) sommet = false;
          // moins de 250 ms après un mot, sans que la voix soit retombée : c'est le même mot qui continue (« lll… a »), pas un nouveau
          if (sommet && !(cc - dernier < 25 && creux > niveauMot - 8)) attente = { f: cc, g: null };
        }
        if (!attente) return;
        var age = it - attente.f;
        if (attente.g === null) {
          // on attend la voyelle : graves forts et qui ne montent plus (après un long « sss », elle peut venir 300 ms plus tard)
          var seuil = Math.max(bruit + 15, ref === null ? -200 : ref - 22);
          // (niveau : le plus fort des 4 dernières tranches, car une voyelle très brève est déjà en train de retomber)
          var fortG = Math.max(nG, nivG[ix(it - 1)], nivG[ix(it - 2)], nivG[ix(it - 3)]);
          var voyelle = age >= 8 && fortG >= seuil && nG - nivG[ix(it - 3)] < 4 && flux[ix(it)] < 2 && flux[ix(it - 1)] < 2;   // et plus rien n'arrive
          if (!voyelle && age < 30) return;
          if (!voyelle) { ev.push({ type: "rien", t: tps[ix(attente.f)], cause: "nessuna vocale" }); attente = null; return; }
          // début de la voyelle : la première tranche où 6 bandes sur 10 sont arrivées à 8 dB de leur plus haut niveau
          var debut = attente.f - 3, n, maxs = [], avantN = 0, gg = -1, part = 1;
          for (j = 0; j < S.length; j++) { var mx = -200; for (k = debut; k <= it; k++) mx = Math.max(mx, Ll[ix(k) * NB + S[j]]); maxs.push(mx); }
          for (k = debut; k <= it && gg < 0; k++) {
            n = 0; for (j = 0; j < S.length; j++) if (Ll[ix(k) * NB + S[j]] >= maxs[j] - 8) n++;
            if (n >= 0.6 * S.length) { gg = k; if (k > debut && n > avantN) part = Math.min(1, Math.max(0, (0.6 * S.length - avantN) / (n - avantN))); }
            avantN = n;
          }
          if (gg < 0) gg = attente.f;
          attente.g = gg; attente.t = tps[ix(gg - 1)] + part * (tps[ix(gg)] - tps[ix(gg - 1)]);
        }
        if (it < attente.g + APRES - 1) return;
        // un mot dure, et sa voyelle est forte dans les graves (un claquement, un clic, un sifflement ne passent pas)
        var maxG = -200, maxT = -200;
        for (k = attente.g; k < attente.g + APRES; k++) { maxG = Math.max(maxG, nivG[ix(k)]); maxT = Math.max(maxT, nivT[ix(k)]); }
        var tenu = nivG[ix(attente.g + APRES - 1)] >= maxG - 20 && nivG[ix(attente.g + APRES - 2)] >= maxG - 20;   // encore là 70 ms après son début
        var cause = !tenu ? "troppo breve" : maxG < maxT - 15 ? "non è una voce" : ref !== null && maxG < ref - 25 ? "troppo debole" : "";
        if (cause) ev.push({ type: "rien", t: attente.t, cause: cause });
        else {
          // creux : le niveau le plus bas depuis le mot d'avant (un vrai silence, ou seulement un léger creux dans une voix qui continue)
          ev.push({ type: "mot", t: attente.t, traits: traits(attente.g), niveau: Math.round(maxG * 10) / 10, creux: Math.round(creux * 10) / 10 });
          ref = ref === null || maxG > ref ? maxG : ref + 0.3 * (maxG - ref);
          dernier = attente.g; niveauMot = maxG; creux = nG;
        }
        attente = null;
      }
      /** les traits d'un mot : pour chaque tranche de [g − 5, g + 8[, 13 coefficients de la forme du spectre (niveau ramené au plus fort du mot) */
      function traits(g) {
        var T = new Array((AVANT + APRES) * NC), max = -200, j, k, x;
        for (j = -AVANT; j < APRES; j++) { var o = ix(g + j) * NB; for (b = 0; b < NB; b++) if (L[o + b] > max) max = L[o + b]; }
        for (j = -AVANT; j < APRES; j++) {
          var oo = ix(g + j) * NB;
          for (k = 0; k < NC; k++) {
            x = 0;
            for (b = 0; b < NB; b++) x += Math.max(L[oo + b] - max, -50) / 10 * cosDct[k * NB + b];
            T[(j + AVANT) * NC + k] = Math.round((k === 0 ? 0.25 : 1) * x * 100) / 100;
          }
        }
        return T;
      }
      function pousse(x, t0) {
        for (var j = 0; j < x.length; j++) {
          anneau[ecr] = x[j]; ecr = (ecr + 1) % N; total++;
          if (total >= N && (total - N) % pas === 0) trame(t0 + (j + 1) / fe);
        }
        if (!ev.length) return ev;
        var r = ev; ev = []; return r;
      }
      return { pousse: pousse, espion: function (f) { espion = f; },
               regleNiveau: function (v) { ref = typeof v === "number" && isFinite(v) ? v : null; }, niveau: function () { return ref; },
               infos: function () { return { fe: fe, N: N, pas: pas, bandes: NB, graves: graves, guet: S.slice(), clics: clic.map(function (c, k) { return c ? k : -1; }).filter(function (k) { return k >= 0; }) }; } };
    }
    return { cree: cree, TRANCHES: AVANT + APRES, AVANT: AVANT, COEFS: NC, RETARD_MAX: 0.30 + 0.03 + APRES * 0.010 };
  }
  var NOYAU = noyau(), NT = NOYAU.TRANCHES, NC = NOYAU.COEFS;

  // ------------------------------------------------------------------
  // 2. Modèles : comparer un mot à ceux que l'élève a dits pendant l'apprentissage
  // ------------------------------------------------------------------
  /**
   * écart entre deux mots sur les tranches [i0, i1[ : alignement souple (chaque tranche peut glisser de `bande` places au plus).
   * Un mot = AVANT tranches avant le début de la voyelle (la consonne), puis APRES tranches (la voyelle).
   */
  function ecart(a, b, i0, i1, bande) {
    if (i0 == null) { i0 = 0; i1 = NT; }
    var n = i1 - i0, BANDE = bande == null ? 3 : bande, INF = 1e9, prec = new Float64Array(n + 1), cour = new Float64Array(n + 1), i, j, k;
    for (j = 0; j <= n; j++) prec[j] = INF;
    prec[0] = 0;
    for (i = 1; i <= n; i++) {
      for (j = 0; j <= n; j++) cour[j] = INF;
      var j0 = Math.max(1, i - BANDE), j1 = Math.min(n, i + BANDE);
      for (j = j0; j <= j1; j++) {
        var d = 0, oa = (i0 + i - 1) * NC, ob = (i0 + j - 1) * NC;
        for (k = 0; k < NC; k++) { var x = a[oa + k] - b[ob + k]; d += x * x; }
        d = Math.sqrt(d);
        var m = prec[j - 1]; if (prec[j] < m) m = prec[j]; if (cour[j - 1] < m) m = cour[j - 1];
        cour[j] = d + m;
      }
      var t = prec; prec = cour; cour = t;
    }
    return prec[n] / (2 * n);
  }
  // Les sept noms, par voyelle : DO et SOL (o), RÉ (é), MI et SI (i), FA et LA (a).
  var FAMILLES = [[0, 4], [1], [2, 6], [3, 5]];
  /**
   * gabarits : { 0: [traits, traits…], …, 6: […] }  (0 = DO … 6 = SI)
   * En deux temps, pour que le mot d'avant ne trompe pas (les notes dites à la suite) :
   *   1. la VOYELLE (les tranches après son début) choisit la famille : o, é, i ou a ;
   *   2. dans la famille, la CONSONNE (les tranches d'avant) départage : DO / SOL, MI / SI, FA / LA.
   * → { nom : 0…6, d, marge : avance sur la 2e famille (0 = à égalité), marge2 : avance sur l'autre nom de la famille, parNom } ; null sans modèle
   */
  function reconnait(traits, gabarits) {
    var AV = NOYAU.AVANT, voy = [], cons = [], n, k, vu = false;
    for (n = 0; n < 7; n++) {
      var l = gabarits && gabarits[n] ? gabarits[n] : [], dv = Infinity, dc = Infinity;
      for (k = 0; k < l.length; k++) {
        if (!l[k] || l[k].length !== traits.length) continue;
        var e = ecart(traits, l[k], AV + 1, NT, 2); if (e < dv) dv = e;
        e = ecart(traits, l[k], 0, AV + 1, 2); if (e < dc) dc = e;
        vu = true;
      }
      voy.push(dv); cons.push(dc);
    }
    if (!vu) return null;
    var fam = -1, f1 = Infinity, f2 = Infinity;
    FAMILLES.forEach(function (F, i) {
      var d = Math.min.apply(null, F.map(function (x) { return voy[x]; }));
      if (d < f1) { f2 = f1; f1 = d; fam = i; } else if (d < f2) f2 = d;
    });
    var F = FAMILLES[fam].filter(function (x) { return voy[x] < Infinity; }), nom = F[0], autre = null;
    // dans la famille : la consonne surtout, la voyelle un peu (le « o » de SOL n'est pas tout à fait celui de DO)
    function note(x) { return cons[x] + 0.5 * voy[x]; }
    if (F.length > 1) { nom = note(F[0]) <= note(F[1]) ? F[0] : F[1]; autre = nom === F[0] ? F[1] : F[0]; }
    return { nom: nom, d: Math.round(f1 * 1000) / 1000, marge: f2 === Infinity ? null : Math.round((f2 - f1) / (f1 || 1e-6) * 100) / 100,
             marge2: autre === null ? null : Math.round((note(autre) - note(nom)) / (note(nom) || 1e-6) * 100) / 100,
             parNom: voy.map(function (v, i) { return v === Infinity ? null : Math.round((v + cons[i]) * 500) / 1000; }) };
  }
  /** chaque modèle est-il reconnu par les AUTRES modèles ? → { bons, total, confusions : [{ dit, entendu }] } (il faut 2 modèles par nom) */
  function controle(gabarits) {
    var bons = 0, total = 0, confusions = [];
    for (var n = 0; n < 7; n++) (gabarits[n] || []).forEach(function (t, k) {
      var sans = {}; for (var m = 0; m < 7; m++) sans[m] = (gabarits[m] || []).filter(function (x, i) { return !(m === n && i === k); });
      var r = reconnait(t, sans); if (!r) return;
      total++; if (r.nom === n) bons++; else confusions.push({ dit: n, entendu: r.nom });
    });
    return { bons: bons, total: total, confusions: confusions };
  }

  // ------------------------------------------------------------------
  // 3. Ce qui est appris : gardé sur l'appareil (clé rt.voix), jamais envoyé
  //    { v, forme, gabarits : { 0 : [traits, traits], … 6 }, niveau : niveau habituel de la voix (dB), le : jour, fe }
  // ------------------------------------------------------------------
  var CLE = "rt.voix", FORME = 2, NOMS = ["DO", "RE", "MI", "FA", "SOL", "LA", "SI"], TOURS = 2;
  function mediane(l) { var s = l.slice().sort(function (a, b) { return a - b; }); return s.length ? s[s.length >> 1] : null; }
  function bonsTraits(x) { return Array.isArray(x) && x.length === NT * NC && x.every(function (v) { return typeof v === "number" && isFinite(v); }); }
  /** → { gabarits, niveau, le, fe } ou null (rien d'appris, ou appris avec une ancienne forme des traits) */
  function litAppris(stockage) {
    try {
      var o = JSON.parse(stockage.getItem(CLE) || "null"), g = {}, n;
      if (!o || o.forme !== FORME || !o.gabarits) return null;
      for (n = 0; n < 7; n++) { g[n] = (Array.isArray(o.gabarits[n]) ? o.gabarits[n] : []).filter(bonsTraits).slice(0, 4); if (!g[n].length) return null; }
      return { gabarits: g, niveau: typeof o.niveau === "number" && isFinite(o.niveau) ? o.niveau : null, le: typeof o.le === "string" ? o.le : "", fe: +o.fe || 0 };
    } catch (e) { return null; }
  }
  function ecritAppris(stockage, a) {
    try { stockage.setItem(CLE, JSON.stringify({ v: 1, forme: FORME, gabarits: a.gabarits, niveau: a.niveau, le: a.le, fe: a.fe })); return true; } catch (e) { return false; }
  }
  function oublieAppris(stockage) { try { stockage.removeItem(CLE); } catch (e) { /* rien à effacer */ } }

  /** un son en fichier WAV (16 bits, une voie) : pour l'enregistrement de dépannage, qui reste sur l'appareil */
  function wav(blocs, fe) {
    var n = 0, i, k = 0; blocs.forEach(function (b) { n += b.length; });
    var o = new DataView(new ArrayBuffer(44 + 2 * n));
    function txt(p, s) { for (var j = 0; j < s.length; j++) o.setUint8(p + j, s.charCodeAt(j)); }
    txt(0, "RIFF"); o.setUint32(4, 36 + 2 * n, true); txt(8, "WAVEfmt "); o.setUint32(16, 16, true); o.setUint16(20, 1, true); o.setUint16(22, 1, true);
    o.setUint32(24, fe, true); o.setUint32(28, 2 * fe, true); o.setUint16(32, 2, true); o.setUint16(34, 16, true); txt(36, "data"); o.setUint32(40, 2 * n, true);
    blocs.forEach(function (b) { for (i = 0; i < b.length; i++, k++) o.setInt16(44 + 2 * k, Math.max(-32768, Math.min(32767, Math.round(b[i] * 32767))), true); });
    return o.buffer;
  }

  // ------------------------------------------------------------------
  // 4. Le micro
  //    sons : RT.moteur.sons(). Le micro passe par le MÊME contexte audio que le métronome : une seule horloge du son.
  //    surMot reçoit { t : heure du mot à l'horloge de la page (s), traits, niveau } ou { rien : cause }.
  // ------------------------------------------------------------------
  function micro(sons) {
    var flux = null, source = null, noeud = null, muet = null, ac = null, sur = null, pourquoi = "", ouverture = null, local = null, prise = null,
        niveauVoulu = null, moduleCharge = false;
    function possible() {
      return !!(root.navigator && root.navigator.mediaDevices && root.navigator.mediaDevices.getUserMedia && (root.AudioContext || root.webkitAudioContext));
    }
    // Passer d'une heure du contexte audio à une heure de la page : K = currentTime − horloge de la page, lu ici même, tant que le micro est ouvert
    // (et non l'écart tenu par le métronome : il n'est mis à jour que pendant un exercice, et dépend du retard de SORTIE annoncé par le navigateur).
    // currentTime avance par à-coups, un tampon de son à la fois : la plus grande des lectures des 2 dernières secondes est la bonne.
    var lecturesK = [], minuterieK = 0;
    function lisK() {
      if (!ac || ac.state !== "running") return;
      lecturesK.push(ac.currentTime - root.performance.now() / 1000);
      if (lecturesK.length > 25) lecturesK.shift();
    }
    function ecartK() { lisK(); return lecturesK.length ? Math.max.apply(null, lecturesK) : 0; }
    function suisK(oui) {
      if (minuterieK) { root.clearInterval(minuterieK); minuterieK = 0; }
      lecturesK = [];
      if (oui) { lisK(); minuterieK = root.setInterval(lisK, 80); }
    }
    function recoit(liste) {
      if (!sur || !liste.length) return;
      // e.t est l'heure du contexte audio du bloc où la voyelle commence ; le contexte traite ce bloc à l'heure e.t − K de la page.
      // Reste le retard d'entrée du micro (le son a été capté un peu avant d'être traité) : c'est le réglage « retard du micro ».
      var k = ecartK();
      liste.forEach(function (e) { if (e.type === "mot") sur({ t: e.t - k, traits: e.traits, niveau: e.niveau, creux: e.creux }); else sur({ rien: e.cause }); });
    }
    /** le programme du fil du son : le noyau, recopié tel quel */
    function code() {
      return "var NOYAU = (" + noyau.toString() + ")();\n" +
        "class RtVoix extends AudioWorkletProcessor {\n" +
        "  constructor() { super(); var moi = this; this.a = NOYAU.cree(sampleRate); this.brut = false; this.fini = false;\n" +
        "    this.port.onmessage = function (m) { var d = m.data || {}; if (d.niveau !== undefined) moi.a.regleNiveau(d.niveau); if (d.brut !== undefined) moi.brut = !!d.brut; if (d.fin) moi.fini = true; }; }\n" +
        "  process(entrees) {\n" +
        "    var x = entrees[0] && entrees[0][0];\n" +
        "    if (x && x.length) { var ev = this.a.pousse(x, currentTime); if (ev.length) this.port.postMessage({ ev: ev }); if (this.brut) this.port.postMessage({ brut: x.slice(0) }); }\n" +
        "    return !this.fini;\n" +
        "  }\n" +
        "}\nregisterProcessor('rt-voix', RtVoix);\n";
    }
    function message(err) {
      var n = err && err.name || "";
      if (n === "NotAllowedError" || n === "SecurityError" || n === "PermissionDeniedError") return "l'accesso al microfono è stato rifiutato. Autorizzalo nel browser (il lucchetto, accanto all'indirizzo), poi ricomincia.";
      if (n === "NotFoundError" || n === "DevicesNotFoundError" || n === "OverconstrainedError") return "nessun microfono trovato su questo dispositivo.";
      if (n === "NotReadableError" || n === "TrackStartError" || n === "AbortError") return "il microfono è usato da un'altra applicazione, o non risponde.";
      return "il microfono non si è aperto" + (n ? " (" + n + ")" : "") + ".";
    }
    function coupe() {
      try { if (noeud && noeud.port) { noeud.port.postMessage({ fin: true }); noeud.port.onmessage = null; } } catch (e0) { /* déjà fermé */ }
      try { if (source) source.disconnect(); } catch (e1) { /* idem */ }
      try { if (noeud) { noeud.onaudioprocess = null; noeud.disconnect(); } } catch (e2) { /* idem */ }
      try { if (muet) muet.disconnect(); } catch (e3) { /* idem */ }
      if (flux) flux.getTracks().forEach(function (p) { try { p.onended = null; p.stop(); } catch (e4) { /* idem */ } });
      flux = source = noeud = muet = local = prise = null;
      suisK(false);
    }
    function actif() { return !!(noeud && flux && flux.getAudioTracks().some(function (p) { return p.readyState === "live"; })); }
    /** vieux navigateur sans fil du son : l'analyse se fait dans la page (heures moins précises) */
    function parScript() {
      if (!ac.createScriptProcessor) { pourquoi = "questo browser non sa analizzare il suono del microfono."; return false; }
      local = NOYAU.cree(ac.sampleRate); local.regleNiveau(niveauVoulu);
      noeud = ac.createScriptProcessor(1024, 1, 1);
      noeud.onaudioprocess = function (e) {
        var x = e.inputBuffer.getChannelData(0), fe = ac.sampleRate;
        recoit(local.pousse(x, e.playbackTime != null ? e.playbackTime - 2 * x.length / fe : ac.currentTime - x.length / fe));
        if (prise) prise.blocs.push(new Float32Array(x));
      };
      source.connect(noeud); noeud.connect(muet);
      return true;
    }
    function parFil() {
      noeud = new root.AudioWorkletNode(ac, "rt-voix", { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 1, channelCountMode: "explicit", channelInterpretation: "speakers" });
      noeud.port.onmessage = function (m) { var d = m.data || {}; if (d.ev) recoit(d.ev); if (d.brut && prise) prise.blocs.push(d.brut); };
      noeud.port.postMessage({ niveau: niveauVoulu });
      source.connect(noeud); noeud.connect(muet);
      return true;
    }
    /** ouvre le micro (le navigateur demande l'accord la première fois) → Promise<true | false> ; false : voir raison() */
    function demarre() {
      if (actif()) return Promise.resolve(true);
      if (ouverture) return ouverture;
      coupe();
      if (!possible()) { pourquoi = "questo browser non dà il microfono a questa pagina (serve l'indirizzo online, in https)."; return Promise.resolve(false); }
      ac = sons.contexte();
      if (!ac) { pourquoi = "il suono non è disponibile su questo browser."; return Promise.resolve(false); }
      // ni suppression d'écho, ni réduction de bruit, ni volume automatique : ces traitements déforment les débuts de mots et ajoutent du retard
      ouverture = root.navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 }, video: false })
        .then(function (f) {
          flux = f;
          f.getAudioTracks().forEach(function (p) { p.onended = function () { coupe(); }; });
          source = ac.createMediaStreamSource(f);
          muet = ac.createGain(); muet.gain.value = 0; muet.connect(ac.destination);   // rien ne ressort dans le haut-parleur
          if (!(ac.audioWorklet && root.AudioWorkletNode && root.Blob && root.URL && root.URL.createObjectURL)) return parScript();
          if (moduleCharge) return parFil();
          var url = root.URL.createObjectURL(new root.Blob([code()], { type: "application/javascript" }));
          return ac.audioWorklet.addModule(url).then(function () { moduleCharge = true; root.URL.revokeObjectURL(url); return parFil(); },
                                                      function () { try { root.URL.revokeObjectURL(url); } catch (e) { /* sans importance */ } return parScript(); });
        })
        .then(function (ok) { ouverture = null; if (!ok) coupe(); else { pourquoi = ""; suisK(true); } return !!ok; },
              function (err) { ouverture = null; coupe(); pourquoi = message(err); return false; });
      return ouverture;
    }
    function regleNiveau(v) { niveauVoulu = typeof v === "number" && isFinite(v) ? v : null; if (noeud && noeud.port) noeud.port.postMessage({ niveau: niveauVoulu }); if (local) local.regleNiveau(niveauVoulu); }
    /** garde le son du micro pendant `secondes` → Promise<ArrayBuffer WAV | null>. Rien ne quitte l'appareil. */
    function enregistre(secondes) {
      if (!actif()) return Promise.resolve(null);
      prise = { blocs: [] };
      if (noeud.port) noeud.port.postMessage({ brut: true });
      return new Promise(function (ok) {
        root.setTimeout(function () {
          var p = prise; prise = null;
          try { if (noeud && noeud.port) noeud.port.postMessage({ brut: false }); } catch (e) { /* micro fermé entre-temps */ }
          ok(p && p.blocs.length && ac ? wav(p.blocs, ac.sampleRate) : null);
        }, secondes * 1000);
      });
    }
    return { possible: possible, demarre: demarre, arrete: coupe, actif: actif, raison: function () { return pourquoi; }, surMot: function (f) { sur = f; },
             regleNiveau: regleNiveau, enregistre: enregistre, frequence: function () { return ac ? ac.sampleRate : 0; },
             parFil: function () { return !!(noeud && noeud.port); } };
  }

  // ------------------------------------------------------------------
  // 5. La page : la ligne « Dire les notes » sous les boutons, et la fenêtre « Ma voix »
  //    (apprentissage des 7 noms, essai libre, réglage du retard du micro, enregistrement de dépannage)
  // ------------------------------------------------------------------
  var doc = root.document, A = null, M = null, appris = null, vue = null, stock = null, entendus = [];
  function $(id) { return doc.getElementById(id); }
  function jourFr(iso) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || ""); return m ? m[3] + "/" + m[2] + "/" + m[1] : ""; }
  function aujourdHui() { var d = new Date(); function z(v) { return (v < 10 ? "0" : "") + v; } return d.getFullYear() + "-" + z(d.getMonth() + 1) + "-" + z(d.getDate()); }
  function ouverte() { return !!($("rtParleEcran") && !$("rtParleEcran").hidden); }

  /** l'élève veut DIRE les notes, et sa voix a été apprise */
  function veut() { return !!(A && A.reglages.voix && appris); }
  function ecouteDeja() { return !!(M && M.actif()); }
  function ecoute() { if (!M) return Promise.resolve(false); if (appris && !vue) M.regleNiveau(appris.niveau); return M.demarre(); }

  /**
   * « SOL » est le seul des sept noms qui finit par une consonne : son « l » final, tenu, peut être pris pour un nouveau mot.
   * On l'écarte quand le mot d'avant était SOL, moins de 450 ms plus tôt, que la voix n'est pas retombée entre les deux
   * (creux à moins de 20 dB du SOL) et que ce « mot » est plus faible que le SOL d'au moins 3 dB.
   * prec : { nom, t, niveau } du dernier mot gardé ; m : le mot qui arrive ({ t, niveau, creux }).
   */
  function finDeSol(prec, m) {
    return !!prec && prec.nom === 4 && m.t - prec.t < 0.45 && typeof m.creux === "number" && m.creux > prec.niveau - 20 && m.niveau < prec.niveau - 3;
  }
  var precedent = null;

  /** un mot vient d'être entendu par le micro */
  function surMot(m) {
    if (vue && vue.mode === "apprend") { if (!m.rien) apprendMot(m); return; }
    if (m.rien) return;
    if (A.enReglage()) { A.surAppui({ cle: "v:reglage", t: m.t, note: null, source: "voix" }); return; }   // réglage du retard : seul l'instant compte
    var r = appris ? reconnait(m.traits, appris.gabarits) : null;
    if (!r) return;
    if (finDeSol(precedent, m)) return;
    precedent = { nom: r.nom, t: m.t, niveau: m.niveau };
    if (vue && vue.mode === "essai") { montreEntendu(r); return; }
    if (A.etat() === "jeu") A.surAppui({ cle: "v:" + r.nom, t: m.t, note: RT.entrees.noteNaturelle(r.nom), source: "voix" });
  }

  function dessineNoms() {
    var h = $("rtParleNoms"); while (h.firstChild) h.removeChild(h.firstChild);
    NOMS.forEach(function (nom, n) {
      var fait = vue && vue.mode === "apprend" ? vue.gab[n].length : appris ? Math.min(TOURS, appris.gabarits[n].length) : 0;
      var c = doc.createElement("span"), s = doc.createElement("small");
      c.className = "rt-parle-nom" + (vue && vue.mode === "apprend" && vue.k % 7 === n ? " rt-la" : "") + (fait >= TOURS ? " rt-fait" : "");
      c.textContent = nom; s.textContent = fait + " / " + TOURS; c.appendChild(s); h.appendChild(c);
    });
  }
  function msg(t) { $("rtParleMsg").textContent = t || ""; }
  function suivi(t) { $("rtParleSuivi").textContent = t || ""; }

  /** l'état de la fenêtre et de la ligne sous les boutons */
  function maj() {
    if (!A || !$("rtParle")) return;
    var possible = M.possible(), case_ = $("rtParler"), etat = $("rtParleEtat"), R = A.reglages;
    case_.checked = veut();
    if ($("rtClavierAide")) $("rtClavierAide").textContent = veut() ? "Di' il nome di ogni nota nel momento in cui comincia. Funzionano anche i pulsanti."
                                                                    : "Premi all'inizio della nota sul suo nome, rilascia alla fine.";
    if (!possible) { case_.disabled = true; $("rtParleRegler").disabled = true; }
    etat.textContent = !possible ? "Il microfono non è accessibile da questa pagina: apri l'applicazione dal suo indirizzo online."
      : !appris ? "Per dire le note invece di premere: «La mia voce…», poi dici le 7 note due volte. Non viene inviato nulla: tutto resta sul dispositivo."
      : "Voce imparata il " + jourFr(appris.le) + " · ritardo del microfono: " + R.latenceVoixMs + " ms (" + (R.voixRegleLe ? "regolato il " + jourFr(R.voixRegleLe) : "non ancora regolato: «La mia voce…», passo 3") + ").";
    if (A.mode() !== 2 && !ouverte() && !A.enReglage() && M.actif()) M.arrete();          // on a quitté « Rythme + notes » : le micro se ferme
    if (!ouverte()) return;
    var enApp = !!(vue && vue.mode === "apprend"), enEssai = !!(vue && vue.mode === "essai");
    dessineNoms();
    $("rtParleApprendre").textContent = enApp ? "■ Ferma" : appris ? "↺ Impara di nuovo la mia voce" : "▶ Comincia";
    $("rtParleApprendre").classList.toggle("rt-principal", !appris || enApp);
    $("rtParleOublier").hidden = !appris || enApp;
    $("rtParleSuite").hidden = !appris || enApp;
    $("rtParleEssai").textContent = enEssai ? "■ Ferma la prova" : "🎤 Prova";
    $("rtParleRetard").textContent = "Ritardo del microfono: " + R.latenceVoixMs + " ms" + (R.voixRegleLe ? ", regolato il " + jourFr(R.voixRegleLe) + "." : " (valore di partenza, non ancora misurato). Senza questa regolazione, le tue note possono sembrare in ritardo anche se sono giuste.");
    $("rtParleFermer").classList.toggle("rt-principal", !!appris && !enApp);
  }

  // ---- apprentissage : les 7 noms dans l'ordre, TOURS fois
  function consigne() {
    var n = vue.k % 7, tour = Math.floor(vue.k / 7) + 1;
    suivi("Di': " + NOMS[n] + (TOURS > 1 ? "   (" + (tour === 1 ? "primo" : "secondo") + " giro)" : ""));
  }
  function arreteApprentissage(texte) {
    if (vue && vue.minuterie) root.clearTimeout(vue.minuterie);
    vue = null; suivi(""); msg(texte || ""); if (appris) M.regleNiveau(appris.niveau);
    maj();
  }
  function apprend() {
    if (vue && vue.mode === "apprend") { arreteApprentissage("Apprendimento interrotto. Non è stato cambiato nulla."); return; }
    vue = null; msg(""); suivi("Apertura del microfono…");
    M.demarre().then(function (ok) {
      if (!ouverte()) return;
      if (!ok) { suivi(""); msg("Il microfono non è disponibile: " + M.raison()); return; }
      M.regleNiveau(null);
      vue = { mode: "apprend", k: 0, gab: { 0: [], 1: [], 2: [], 3: [], 4: [], 5: [], 6: [] }, niveaux: [], cand: null, minuterie: 0 };
      msg("Di' le note una dopo l'altra, con voce normale, lasciando un secondo tra l'una e l'altra.");
      consigne(); maj();
    });
  }
  function apprendMot(m) {
    var v = vue;
    if (v.niveaux.length >= 2 && m.niveau < mediane(v.niveaux) - 18) return;                 // bien plus faible que les autres mots : un bruit
    // un mot peut être entendu en deux morceaux (« sss », puis « ol ») : on attend un instant et on garde le plus fort
    if (!v.cand || m.niveau > v.cand.niveau) v.cand = m;
    if (v.minuterie) return;
    v.minuterie = root.setTimeout(function () {
      v.minuterie = 0;
      if (vue !== v) return;
      var c = v.cand; v.cand = null;
      v.gab[v.k % 7].push(c.traits); v.niveaux.push(c.niveau); v.k++;
      if (v.k >= 7 * TOURS) finApprentissage(); else { consigne(); dessineNoms(); }
    }, 450);
  }
  function finApprentissage() {
    var v = vue, c = controle(v.gab);
    appris = { gabarits: v.gab, niveau: mediane(v.niveaux), le: aujourdHui(), fe: M.frequence() };
    var garde = ecritAppris(stock, appris);
    A.reglages.voix = true; A.magasin.enregistreReglages(A.reglages);
    var texte = c.bons === c.total ? "Imparato: le tue " + c.total + " parole si distinguono bene."
      : "Imparato, ma alcune parole si somigliano ancora: " + c.confusions.map(function (x) { return NOMS[x.dit] + " preso per " + NOMS[x.entendu]; }).join(", ") +
        ". Verifica al passo 2; se queste note sono riconosciute male, ricomincia articolando bene.";
    if (!garde) texte += " Attenzione: il dispositivo ha rifiutato di conservare la tua voce (memoria piena o navigazione privata): andrà persa chiudendo la pagina.";
    arreteApprentissage(texte);
    A.majMode();
  }
  function oublie() {
    arreteEssai();
    oublieAppris(stock); appris = null;
    A.reglages.voix = false; A.magasin.enregistreReglages(A.reglages);
    msg("La tua voce è cancellata da questo dispositivo."); maj(); A.majMode();
  }

  // ---- essai libre : on dit une note, la page écrit ce qu'elle a compris
  function montreEntendu(r) {
    entendus.push(NOMS[r.nom]); if (entendus.length > 8) entendus.shift();
    $("rtParleEntendu").textContent = entendus.join("  ·  ");
  }
  function arreteEssai() { if (vue && vue.mode === "essai") { vue = null; maj(); } }
  function essai() {
    if (vue && vue.mode === "essai") { arreteEssai(); return; }
    entendus = []; $("rtParleEntendu").textContent = "…";
    ecoute().then(function (ok) {
      if (!ouverte()) return;
      if (!ok) { msg("Il microfono non è disponibile: " + M.raison()); return; }
      vue = { mode: "essai" }; msg(""); maj();
    });
  }

  // ---- enregistrement de dépannage : 15 secondes du micro, en fichier sur l'appareil
  function depannage() {
    var b = $("rtParleDiag"), m = $("rtParleDiagMsg");
    ecoute().then(function (ok) {
      if (!ok) { m.textContent = "Il microfono non è disponibile: " + M.raison(); return; }
      b.disabled = true; m.textContent = "Registro 15 secondi: di' le 7 note, lentamente, due volte…";
      M.enregistre(15).then(function (octets) {
        b.disabled = false;
        if (!octets) { m.textContent = "Non è stato registrato nulla (il microfono si è chiuso)."; return; }
        var a = doc.createElement("a");
        a.href = root.URL.createObjectURL(new root.Blob([octets], { type: "audio/wav" })); a.download = "ma-voix-" + aujourdHui() + ".wav";
        doc.body.appendChild(a); a.click(); a.remove();
        m.textContent = "Il file « " + a.download + " » è nei download di questo dispositivo. Non è stato inviato da nessuna parte.";
      });
    });
  }

  function ouvre() {
    if (!A || A.etat() !== "repos") { if (A) A.arrete(true); }
    vue = null; entendus = []; $("rtParleEntendu").textContent = "…"; suivi("");
    $("rtParleEcran").hidden = false; doc.body.classList.add("rt-voile-ouvert");
    maj();
  }
  function ferme() {
    if (vue && vue.minuterie) root.clearTimeout(vue.minuterie);
    vue = null;
    $("rtParleEcran").hidden = true; doc.body.classList.remove("rt-voile-ouvert");
    if (M.actif() && !(veut() && A.mode() === 2)) M.arrete();      // on ne garde le micro ouvert que si l'on va s'en servir
    maj();
  }

  /** appelée par rt-app.js une fois la page prête */
  function branche(app) {
    if (!doc || !$("rtParle")) return;
    A = app; M = micro(app.sons); M.surMot(surMot);
    try { stock = root.localStorage; stock.getItem(CLE); } catch (e) { stock = { getItem: function () { return null; }, setItem: function () { throw new Error("nessuna memoria"); }, removeItem: function () {} }; }
    appris = litAppris(stock);
    if (appris) M.regleNiveau(appris.niveau);
    $("rtParler").addEventListener("change", function () {
      if (this.checked && !appris) { this.checked = false; ouvre(); return; }
      A.reglages.voix = !!this.checked; A.magasin.enregistreReglages(A.reglages);
      if (!this.checked && M.actif()) M.arrete();
      A.majMode();
    });
    $("rtParleRegler").addEventListener("click", ouvre);
    $("rtParleApprendre").addEventListener("click", apprend);
    $("rtParleOublier").addEventListener("click", oublie);
    $("rtParleEssai").addEventListener("click", essai);
    $("rtParleRetardBtn").addEventListener("click", function () { ferme(); A.regleRetard(); });
    $("rtParleDiag").addEventListener("click", depannage);
    $("rtParleFermer").addEventListener("click", ferme);
    doc.addEventListener("keydown", function (ev) { if (ev.key === "Escape" && ouverte()) ferme(); });
    // page cachée (autre onglet, écran éteint) : le micro se ferme ; il se rouvrira au prochain « Commencer »
    doc.addEventListener("visibilitychange", function () { if (doc.hidden && M.actif()) { if (ouverte()) ferme(); else M.arrete(); } });
    root.addEventListener("pagehide", function () { M.arrete(); });
    maj();
  }

  RT.voix = { noyau: noyau, cree: NOYAU.cree, ecart: ecart, reconnait: reconnait, controle: controle, TRANCHES: NT, COEFS: NC, RETARD_MAX: NOYAU.RETARD_MAX,
              NOMS: NOMS, litAppris: litAppris, ecritAppris: ecritAppris, wav: wav, micro: micro, finDeSol: finDeSol,
              branche: branche, veut: veut, ecoute: ecoute, ecouteDeja: ecouteDeja, raison: function () { return M ? M.raison() : ""; }, maj: maj, ouvre: ouvre, ferme: ferme,
              /** pour les essais automatiques */
              _essais: { mot: function (m) { surMot(m); }, appris: function () { return appris; }, vue: function () { return vue; }, micro: function () { return M; },
                         regleAppris: function (a) { appris = a; if (a && stock) ecritAppris(stock, a); maj(); } } };
  if (typeof module !== "undefined" && module.exports) module.exports = RT.voix;
})(typeof window !== "undefined" ? window : globalThis);
