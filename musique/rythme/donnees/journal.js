/* Rhythm Trainer — nouveautés et idées (écrit à la main ; à compléter à chaque mise à jour de l'application).
   type "nouveau" : { date, titre, texte }  → « Quoi de neuf ».
   type "idee"    : { id, titre, texte }    → proposition ; le bouton « Ça m'intéresse » envoie « vote : <id> » dans la base en ligne.
   Les plus récentes en premier ; la page montre les 8 premières lignes. Changer ?v= dans index.html après une modification. */
window.RT_JOURNAL = [
  { date: "2026-12-30", type: "nouveau", titre: "Ton compte", texte: "En haut de « Mon suivi » : un nom et un mot de passe, et chacun retrouve son parcours sur tous ses appareils." },
  { date: "2026-12-30", type: "nouveau", titre: "Pause, Recommencer, Arrêter", texte: "Ces trois boutons restent en haut de l'écran pendant tout l'exercice." },
  { date: "2026-12-30", type: "nouveau", titre: "On entend chaque note", texte: "Pendant le jeu, chaque note de la partition sonne à son heure. Case « Entendre chaque note » pour l'enlever." },
  { date: "2026-12-30", type: "nouveau", titre: "Anneau gris sous les silences", texte: "Bleu sous une note à frapper, gris sous un silence ou la suite d'une note liée : là, on ne frappe pas." },
  { date: "2026-12-30", type: "nouveau", titre: "Une erreur compte une seule fois", texte: "Une frappe un peu trop loin de sa note : « trop tôt » ou « trop tard », au lieu de deux fautes. Et tu peux frapper sur la partition." },
  { date: "2026-12-29", type: "nouveau", titre: "Une erreur ne dérègle plus la suite", texte: "Après une faute, tes notes justes redeviennent vertes tout de suite. La page se met aussi à jour toute seule." },
  { date: "2026-12-29", type: "nouveau", titre: "La ligne suivante toujours visible", texte: "Dès que tu entres dans une ligne, elle monte en haut : tu vois déjà la suivante dessous et tu peux la préparer." },
  { date: "2026-12-29", type: "nouveau", titre: "Un anneau qui suit le rythme", texte: "L'anneau bleu passe sous chaque note à son heure. Ta frappe y pose un point : vert si elle est juste, rouge sinon." },
  { date: "2026-12-29", type: "nouveau", titre: "Dire les notes à voix haute", texte: "En « Rythme + notes » : coche « 🎤 Dire les notes », puis « Ma voix… ». Détache bien les notes." },
  { date: "2026-12-28", type: "nouveau", titre: "Mon suivi", texte: "Tes essais sont gardés : courbes, conseil du jour, fiches de théorie à découvrir." },
  { date: "2026-12-28", type: "nouveau", titre: "Point vert ou rouge", texte: "Il reste sous la note jusqu'à ta frappe suivante." },
  { date: "2026-12-28", type: "nouveau", titre: "Gammes", texte: "Cinq gammes avec de vraies notes, pour le mode « Rythme + notes »." },
  { type: "idee", id: "objectif-semaine", titre: "Un objectif par semaine", texte: "Choisir un nombre de jours ou d'exercices à atteindre." },
  { type: "idee", id: "dictee-rythme", titre: "Dictée de rythme", texte: "L'application joue un rythme, tu le refrappes sans voir la partition." },
  { type: "idee", id: "lecture-notes", titre: "Jeu de lecture de notes", texte: "Reconnaître vite les notes, en clé de sol et en clé de fa." }
];
