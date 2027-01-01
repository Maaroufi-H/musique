# Rhythm Trainer : suivi, gestion et améliorations

Ce fichier est fait pour **la session qui gère l'application** (celle-ci ou une autre). Il dit ce que l'application
garde, où, comment lire les résultats de l'élève, comment faire évoluer le parcours et comment publier.
Il est tenu à jour à chaque changement important. Dernière mise à jour : 30/12/2026.

**Adresse à donner à l'élève pour s'exercer : https://marof-technologies.pages.dev/rythme/** (ses résultats y sont gardés en ligne).
Depuis le 29/12/2026 c'est l'adresse commune du jeu Pizzica, des partitions et du rythme (demande de l'élève). L'ancienne,
https://marof-music-rythm.pages.dev, marche toujours et écrit dans la même base.

Ce dépôt est **public** : on n'y écrit ni code de suivi, ni clé, ni mot de passe, ni nom de compte.
Les détails du compte Cloudflare sont dans le dépôt privé `mes-outils-infra` (fiche de l'application et `cloudflare.md`).

## 1. Ce que l'élève a demandé (28/12/2026)

1. Garder ses résultats (« persister mes performances »).
2. Lui montrer ses courbes de progression et le guider.
3. Que la session qui gère l'application **suive ses résultats**, améliore le site en continu, propose de
   nouvelles fonctions et adapte son parcours.
4. De la théorie au fil de sa progression : des rubriques belles, courtes, faites pour motiver.

## 2. Où est quoi

| Quoi | Où |
|---|---|
| Source de l'application (écrite à la main) | ordinateur de l'élève : `Documents\MonSite\musique\rythme\` (`index.html`, `rythme.css`, `js/rt-*.js`) |
| Copie en ligne, GitHub Pages | ce dépôt, dossier `musique/rythme/` ; fabriquée par `musique/publier_en_ligne.py`, **jamais modifiée à la main** |
| Adresse GitHub Pages | https://maaroufi-h.github.io/musique/musique/rythme/index.html (résultats gardés sur l'appareil seulement) |
| Adresse Cloudflare (résultats gardés aussi en ligne) | **https://marof-music-rythm.pages.dev** (projet Pages `marof-music-rythm`, base D1 `marof-music-rythm-db`, liaison `DB`) ; en ligne depuis le 28/12/2026 |
| Adresse commune (jeu, partitions, rythme) | **https://marof-technologies.pages.dev** : le rythme est à `/musique/rythme/` (raccourci `/rythme/`), son serveur à `/api/rythme/…`, même base D1 (liaison `DB_RYTHME`) ; assemblée par `Documents\MonSite\marof-technologies\build.py`, guide : `GESTION.md` du même dossier (sur l'ordinateur) |
| Petit serveur des résultats | `rythme/cloudflare/_worker.js` (sur l'ordinateur ; pas dans ce dépôt) |
| Dossier envoyé à Cloudflare | `rythme/cloudflare/dist/`, refait par `python -I -X utf8 cloudflare/build.py` |
| Rapport technique complet | `rythme/RAPPORT_APPLI.md` (sur l'ordinateur) |

Fichiers du suivi :

| Fichier | Rôle |
|---|---|
| `js/rt-suivi.js` | fiche d'un essai, calculs (tuiles, conseil, théorie, courbes), garde sur l'appareil, envoi en ligne, écran « Mon suivi » |
| `js/rt-voix.js` | dire les notes à voix haute : écoute du micro, apprentissage des 7 noms, reconnaissance. Tout reste sur l'appareil (clé `rt.voix`), rien n'est envoyé |
| `donnees/theorie.js` | les fiches de théorie (écrites à la main) |
| `donnees/journal.js` | « Quoi de neuf » et idées proposées à l'élève (écrit à la main) |
| `donnees/gammes.js` | gammes avec de vraies notes pour « Rythme + notes » ; GÉNÉRÉ par `maj_gammes.py` |
| `donnees/pozzoli.js` | exercices du livre ; GÉNÉRÉ par `maj_exercices.py` |

## 3. Ce qui est gardé pour chaque essai

Un essai terminé (pas un essai interrompu, pas le robot des tests) devient une petite fiche :

| Clé | Colonne en ligne | Sens |
|---|---|---|
| `u` | `u` | identifiant de l'essai, tiré au hasard (sert à ne jamais compter deux fois le même) |
| `d` | `date`, `jour` | date et heure (UTC) ; `jour` = les 10 premiers signes |
| `x`, `t`, `n`, `ti` | `exo`, `type`, `num`, `titre` | exercice : identifiant, type (`livre`, `gamme`, `import`), numéro, titre (partitions importées) |
| `m` | `mode` | 1 = rythme, 2 = rythme + notes |
| `e` | `entree` | comment l'élève a joué (clavier, doigt…) |
| `s`, `et` | `score`, `etoiles` | score sur 100, étoiles (0 à 3) |
| `p`, `pn` | `precision`, `notes_pct` | précision du rythme (%), part de notes bien nommées (%) |
| `bpm`, `pct` | `bpm`, `pct` | vitesse jouée, et en % de la vitesse de l'exercice |
| `niv` | `niveau` | tolérance : `facile`, `normal`, `strict` |
| `c`, `pl` | `complet`, `plage` | 1 = exercice entier ; sinon les mesures travaillées |
| `nb`, `pa`, `bo`, `ra`, `ou`, `tr` | `nb`, `parfaits`, `bons`, `rates`, `oubliees`, `en_trop` | nombre de notes et détail |
| `ec`, `ea` | `ecart`, `ecart_abs` | écart moyen en ms (signé : + = en retard) et écart moyen sans le signe |
| `dif` | `difficiles` | mesures les plus difficiles de l'essai |
| `du` | `duree` | durée de l'essai en secondes |
| `v` | `version` | version de l'application |

**Sur l'appareil** : stockage du navigateur, clé `rt.suivi` (1500 essais au plus, fiches de théorie lues, code de suivi).
**En ligne** (adresse Cloudflare seulement) : base D1, tables `essais`, `messages` (idées et soucis écrits par l'élève, votes
« Ça m'intéresse » sous la forme `vote : <id>`), `compteurs` (plafonds).

Aucun nom, aucune adresse e-mail, aucune adresse IP n'est gardé. Chaque appareil tire un **code de suivi** de 20 signes au
hasard ; pour réunir téléphone et ordinateur, l'élève recopie le code de l'un dans l'autre (bloc « Nouveautés, idées et données »).

« Exercice réussi » = 80 au moins, sur l'exercice entier, à 95 % de la vitesse ou plus (`REUSSI`, `VITESSE_PLEINE` dans `rt-suivi.js`).

## 4. Le petit serveur (Cloudflare)

| Adresse | Effet |
|---|---|
| `GET /api/sante` | `{ ok, base, version }` : la base répond-elle ? |
| `POST /api/essais` `{ cle, essais }` | garde 50 essais au plus par appel ; un essai déjà reçu est ignoré |
| `GET /api/essais?cle=…&apres=N` | rend les essais de ce code après la rangée N (500 par lecture, `reste` dit s'il en reste) |
| `POST /api/messages` `{ cle, texte }` | garde une idée ou un souci (1000 signes au plus) |
| `POST /api/compte/creer` `{ nom, preuve, cle }` | crée un compte ; il reprend le code de l'appareil, donc ses essais |
| `POST /api/compte/entrer` `{ nom, preuve }` | rend le code du compte et un jeton de session (180 jours) |
| `POST /api/compte/sortir`, `GET /api/compte/moi`, `POST /api/compte/mdp` | avec le jeton : fermer la session, « qui suis-je ? », changer son mot de passe |
| `GET /api/admin/eleves`, `GET /api/admin/essais?compte=N`, `POST /api/admin/mdp` | administrateur seulement : les élèves, les essais d'un élève, un nouveau mot de passe |

**Comptes (30/12/2026, demande de l'élève).** Chacun peut créer un compte, nom d'utilisateur et mot de passe, en haut de « Mon suivi » :
il retrouve son parcours sur tous ses appareils. Ni adresse e-mail, ni vrai nom : le nom d'utilisateur est un pseudonyme.
Le mot de passe ne quitte pas l'appareil (la page envoie une preuve calculée) ; la base ne garde qu'une empreinte.
Un compte est une porte vers un code de suivi : les essais restent rangés par code, comme avant, et tout marche aussi sans compte.
L'administrateur est le compte créé depuis l'appareil de l'élève-propriétaire (reconnu par l'empreinte de son code, écrite dans le serveur,
jamais ici) ; la variable `ADMIN_NOMS` du projet Pages peut en désigner d'autres. Lui seul voit tous les élèves (panneau « Les élèves »).
Mot de passe oublié : pas d'e-mail, donc l'administrateur en donne un nouveau depuis la fiche de l'élève.
Plafonds : 25 comptes par jour, 2000 en tout, 30 mots de passe faux par compte et par jour.

Protection sans compte, dite franchement : on ne lit que les essais d'un code que l'on connaît ;
seul l'administrateur voit l'ensemble. N'importe qui peut écrire sous un code inventé : des plafonds bornent les dégâts
(64 Ko et 50 essais par envoi, 6000 essais par code, 3000 essais par jour pour tout le monde, 150 000 en tout,
60 messages par jour). Pour fermer l'écriture aux inconnus : variable `CODES_AUTORISES` du projet Pages
(les codes acceptés, séparés par des virgules) ; c'est l'élève qui décide de la poser.

## 5. Suivre les résultats (travail de la session qui gère l'application)

À faire au début de chaque session de travail sur l'application, puis en dire deux ou trois phrases simples à l'élève.

Lecture : console D1 du tableau de bord Cloudflare (onglet de la session, lecture seule, **seulement des SELECT**).
Aucune écriture dans la base sans l'accord de l'élève.

```sql
-- activité des 14 derniers jours
select jour, count(*) essais, round(avg(score)) moyenne, max(score) meilleur, sum(duree) / 60 minutes
from essais where jour >= date('now', '-14 days') group by jour order by jour;

-- où il en est, exercice par exercice
select exo, count(*) essais, max(case when complet = 1 then score end) meilleur_entier,
       max(case when complet = 1 and score >= 80 and pct >= 95 then 1 else 0 end) reussi, max(jour) dernier_jour
from essais group by exo order by dernier_jour desc;

-- exercices où il bute : beaucoup d'essais, pas encore réussis
select exo, count(*) essais, round(avg(score)) moyenne, round(avg(pct)) vitesse_moyenne
from essais group by exo having max(case when complet = 1 and score >= 80 and pct >= 95 then 1 else 0 end) = 0
order by essais desc limit 10;

-- avance ou retard habituel (ms), sur les 30 derniers essais
select round(avg(ecart)) biais, round(avg(ecart_abs)) ecart_moyen from (select ecart, ecart_abs from essais order by id desc limit 30);

-- mesures qui reviennent comme difficiles
select exo, difficiles, count(*) fois from essais where difficiles <> '' group by exo, difficiles order by fois desc limit 15;

-- idées, soucis et votes de l'élève
select recu, texte from messages order by id desc limit 30;

-- les comptes : qui s'entraîne, combien, quand (ne jamais afficher les colonnes preuve, sel, cle, ni la table sessions)
select c.id, c.nom, c.admin, c.cree, count(e.id) essais, max(e.jour) dernier_jour, round(avg(e.score)) moyenne
from comptes c left join essais e on e.cle = c.cle group by c.id order by dernier_jour desc;

-- les essais d'un élève (mettre son numéro de compte à la place de 1)
select e.jour, e.exo, e.mode, e.score, e.bpm, e.rates, e.oubliees, e.en_trop, e.version
from essais e join comptes c on c.cle = e.cle where c.id = 1 order by e.id desc limit 30;
```
Les requêtes plus haut portent sur tous les essais ; pour un seul élève, ajouter `join comptes c on c.cle = essais.cle` et `where c.id = …`.
L'administrateur voit la même chose dans la page, sans passer par la console : « Mon suivi » → « Les élèves ».

Sans la base en ligne (ou en plus) : l'élève peut envoyer le fichier du bouton « Télécharger mes résultats ».

Que regarder, et quoi en faire :

| Constat | Geste possible |
|---|---|
| Un exercice rejoué souvent sans réussite | fiche de théorie sur sa difficulté, exercice préparatoire (gamme ou rythme simple), conseil plus précis dans `conseil()` |
| Écart moyen qui ne baisse plus, biais constant de plus de 25 ms | lui proposer de refaire le réglage de l'appareil ; vérifier le téléphone |
| Beaucoup de notes oubliées ou de frappes en trop | insister sur « Écouter », silences, liaisons (fiches correspondantes) |
| Plusieurs jours sans essai | un mot d'encouragement dans `journal.js`, une séance plus courte proposée |
| Un vote « Ça m'intéresse » | faire la fonction, puis l'annoncer dans `journal.js` |
| Le mode « Rythme + notes » jamais essayé | le proposer, ajouter des gammes ou des petits airs faciles |

## 6. Faire évoluer le parcours

- **Conseil du jour** : fonction `conseil()` de `rt-suivi.js`, par règles simples. Chaque règle a son essai dans `tests/t_suivi.js` :
  ajouter l'essai avec la règle.
- **Théorie** : ajouter un objet dans `donnees/theorie.js` (`id`, `titre`, `accroche`, `texte` court, `astuce`, et `mots` =
  sujets ou chiffrages d'exercices qui ouvrent la fiche ; `grille` = rythme à compter que le bouton « Écouter » fait entendre).
  Une fiche s'ouvre quand l'élève joue, ou se voit conseiller, un exercice de ce sujet. Rester court : une idée, un truc.
- **Nouveautés et idées** : `donnees/journal.js`. Une ligne « nouveau » à chaque fonction livrée ; deux ou trois « idée » au plus,
  avec un `id` (le vote arrive dans la table `messages`).
- **Gammes et exercices à moi** (vraies notes, écrits par nous) : `maj_gammes.py`, puis `python -I -X utf8 maj_gammes.py`.
- **Exercices du livre** : jamais à la main ; voir `RAPPORT_APPLI.md`.
- À chaque changement d'un script ou du style : changer `?v=` dans `index.html` (et `VERSION` dans `rt-suivi.js`).

Idées en attente (à proposer, pas décidées) : objectif de la semaine, dictée de rythme, jeu de lecture de notes,
reconnaissance de la voix pour dire le nom des notes, exercices préparatoires avant les numéros difficiles.

## 7. Essais avant toute publication

```
node tests/lance.js                                   calculs (groupes « suivi » et « comptes » compris)
python -u -X utf8 tests/navigateur.py <groupes>       navigateur sans fenêtre, un lot à la fois (machine à petite mémoire)
python -u -X utf8 tests/outils/essai_comptes.py       les comptes dans la page, contre le serveur LOCAL seulement (voir plus bas)
```
Le groupe « comptes » fait tourner le vrai `cloudflare/_worker.js` sur une base SQLite en mémoire (Node 22.5 ou plus récent) : rien ne part en ligne.
Lots : `chargement livre robot`, puis `pause solfege clavier calibrage`, puis `appareil telephone sombre`, puis `point lignes`, puis `erreurs jeu android`, puis `suivi`, puis `voix`
(ce dernier lit une bande de voix de synthèse à la place du micro ; il lui faut le serveur local du site pour essayer l'écoute comme en ligne).

Serveur des résultats, sur l'ordinateur et sans compte : voir `cloudflare/build.py` puis `wrangler pages dev cloudflare/dist --d1 DB`
(commande complète dans le dépôt privé). Essayer chaque adresse avec `curl` ; arrêter le serveur à la fin.
Pour les comptes : lancer ce serveur local avec `--binding ADMIN_NOMS=chef --port 8792`, puis `tests/outils/essai_comptes.py`
(il crée ses propres comptes dans la base locale ; il refuse toute adresse qui n'est pas locale).

## 8. Publier

1. **GitHub Pages** (durablement autorisé par l'élève) : depuis `Documents\MonSite`, `python -I -X utf8 musique/publier_en_ligne.py`,
   contrôle `python -X utf8 musique/rythme/tests/copie_en_ligne.py`, puis commit et push dans `Documents\MusiqueEnLigne`.
2. **Cloudflare** : `python -I -X utf8 cloudflare/build.py`, puis dépôt du dossier `cloudflare/dist` dans le tableau de bord
   (procédure : `prompts/deployer-app-cloudflare.md` du dépôt privé). Gratuit seulement ; pas de données d'essai en ligne ;
   ne rien créer ni supprimer sur le compte sans l'accord de l'élève.
3. **Adresse commune** (depuis le 29/12/2026) : après l'étape 1, `python -I -X utf8 build.py` dans `Documents\MonSite\marof-technologies`,
   essai local, dépôt de son dossier `dist` dans le projet `marof-technologies`, puis contrôle en ligne sans écriture
   (`tests/navigateur.py <adresse> --sans-ecriture`). Tout est décrit dans le `GESTION.md` de ce dossier.

Les réglages, la voix apprise et le code de suivi sont gardés par adresse dans le navigateur : à une nouvelle adresse,
l'élève retrouve ses résultats en tapant son ancien code dans « Mon suivi » → « Nouveautés, idées et données ».

## 9. Règles à ne pas oublier

- **Droits du livre** : en ligne, seulement les 14 exercices « rythme seul » (n° 20 à 33). Les exercices complets ne partent que
  si l'élève le demande en toutes lettres (option `--livre-complet` des deux scripts de publication).
- Aucune donnée personnelle dans ce dépôt ni dans la base ; aucun code de suivi écrit dans un fichier publié.
- Comptes : jamais de compte d'essai en ligne, jamais de mot de passe tapé par la session ; c'est chaque personne qui crée le sien.
  En ligne, on contrôle seulement les refus (mauvais nom → 401, liste des élèves sans jeton → 401), qui n'écrivent rien dans la base.
  Ne jamais écrire dans ce fichier un nom de compte, ni l'empreinte qui désigne l'administrateur.
- Dire à l'élève ce qui a été essayé et ce qui ne l'a pas été. Ne jamais présenter une estimation comme une certitude.
- Lui écrire en français simple, sans jargon ; une question à la fois.

## 10. Journal de la gestion

| Date | Fait |
|---|---|
| 28/12/2026 | Création du suivi : fiche par essai, « Mon suivi » (conseil, 4 tuiles, 2 courbes, 21 fiches de théorie, nouveautés et idées), 5 gammes pour « Rythme + notes », serveur des résultats écrit et essayé sur l'ordinateur. En ligne sur GitHub Pages (résultats sur l'appareil). |
| 28/12/2026 | Mise en ligne sur Cloudflare, nom choisi par l'élève : `marof-music-rythm`. Base créée vide et liée, 22 fichiers envoyés. Contrôlé par `curl` : accueil, fichiers, `/api/sante` (base liée), lecture d'un code inconnu (vide), envois faux refusés, page inconnue 404. **Aucune écriture d'essai en ligne** : le premier vrai essai de l'élève sera la première rangée ; à contrôler alors par un SELECT dans la console. Variable `CODES_AUTORISES` : pas posée. |
| 29/12/2026 | Dire les notes à voix haute (demande de l'élève) : case « 🎤 Dire les notes » en mode « Rythme + notes », fenêtre « Ma voix » (les 7 noms dits deux fois, essai libre, réglage du retard du micro). Reconnaissance faite dans la page, sans service extérieur. Essayée avec des voix de synthèse et un faux micro seulement ; les essais d'un élève à la voix portent `e: "voix"` dans leur fiche. |

Pas encore essayé : un vrai téléphone ; la page de Cloudflare ouverte dans un navigateur (seulement `curl`) ; une écriture dans la
vraie base (essayée sur l'ordinateur seulement) ; plusieurs semaines de vrais résultats (les règles du conseil ont été réglées sur
des essais d'exemple).
Depuis le 29/12/2026, pas encore essayé non plus : dire les notes avec une vraie voix, un vrai micro, un téléphone. Si l'élève dit que
ses notes sont mal reconnues : lui demander le fichier du bouton « Enregistrer 15 secondes pour le dépannage » (fenêtre « Ma voix »),
qui reste sur son appareil tant qu'il ne le donne pas, et l'étudier sur l'ordinateur.
| 29/12/2026 | Adresse commune demandée par l'élève : le jeu Pizzica, les partitions et le rythme à https://marof-technologies.pages.dev (nom choisi par lui). Le rythme y est servi à `/musique/rythme/`, avec le même serveur et la même base ; les anciennes adresses restent en service. Essayé sur l'ordinateur (bases d'essai) puis contrôlé en ligne sans rien écrire. |

- 29/12/2026 : serveur corrigé (ouverture de la base jamais partagée entre deux visites) et remis en ligne aux deux adresses Cloudflare.

- 29/12/2026 (soir), version 20261229b : anneau bleu qui passe sous chaque note à son heure ; recalage automatique quand les frappes sont
  régulièrement décalées ; note liée refrappée expliquée et rouge à sa place ; page bien moins occupée pendant le jeu. Parti du premier vrai
  essai de l'élève (n° 20, score 39, erreurs surtout sur les mesures à notes liées). À regarder au prochain essai : `ecart`, `oubliees`, `en_trop`.

- 29/12/2026 (soir), version 20261229c : la ligne suivante de la partition est toujours visible pendant le jeu (demande de l'élève).
  Au prochain essai du n° 20, regarder si les notes oubliées baissent (25 à l'essai précédent) : c'est ce que ce changement doit améliorer.

- 29/12/2026 (nuit), version 20261229d : le recalage automatique n'est plus trompé par les erreurs ; deux lignes visibles sur téléphone même
  avec des notes agrandies ; page ancienne rechargée toute seule. Au prochain essai au doigt, vérifier d'abord la colonne `version`.

- 30/12/2026, version 20261230a (six demandes de l'élève). Ses essais du jour, au doigt, version 20261229d : n° 20 à 60, score 62
  (8 ratées, 7 oubliées, 14 frappes en trop, écart moyen 45 ms) ; n° 21 à 80, score 53 (4 ratées, 15 oubliées, 12 en trop). Pas de décalage
  régulier : ce sont les erreurs comptées deux fois et les doigts posés à côté du bouton qui pesaient. Fait : commandes Pause / Recommencer /
  Arrêter toujours à l'écran ; son de chaque note ; anneau gris sous les silences ; frappe loin de sa note comptée une fois ; partition
  touchable et qui ne défile plus sous le doigt ; comptes (nom + mot de passe) et panneau « Les élèves » pour l'administrateur.
  Au prochain essai au doigt : regarder `en_trop` et `oubliees` (elles doivent baisser nettement), et la table `comptes`.
  « Rythme + notes » reste gris sur les n° 20 à 33 (une seule hauteur) : la mise en ligne des vrais exercices attend sa réponse.

- 01/01/2027 : version italienne (`index.it.html`, `it/`), générée par `musique/traduction/traduire.cjs`, sur l'adresse commune et GitHub Pages (pas sur marof-music-rythm). Mêmes comptes et mêmes résultats que la page française. Ne rien corriger à la main dans `it/`.
