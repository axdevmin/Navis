# Navis — Roadmap

> Dernière mise à jour : 2026-12-30

---

## ✅ Fait

- **Plusieurs tables de jeu** — chaque MJ a la sienne sur le même Navis, sans effet sur les autres :
  - **Accueil** : on choisit sa table, l'aiguille de la boussole montre celle qu'on survole ; une table en train de jouer passe en tête
  - **Une table = un espace fermé** : cartes, personnages, notes, chat, sons, séances, sauvegardes, wiki Outline et Nextcloud ; des tests essaient de lire et de modifier une table depuis l'autre
  - **Adresses** : `/table-boussole` et `/table-boussole/mj` ; les anciennes (`/mj`, `/?map_only`) mènent à La Boussole, et changer l'adresse d'une table garde les liens déjà partagés
  - **Mots de passe** : le MJ gère ceux de sa table, l'administrateur ceux de toutes ; en changer un coupe les écrans qui utilisaient l'ancien
  - **Administration** (`/admin`) : créer, régler, archiver et rouvrir une table, avec ses chiffres
  - **Boîte à idées** sur l'accueil : tout le monde y ajoute, l'administrateur la met en ordre ; c'est un simple fichier texte, `idees.txt`
  - La Boussole garde ses données à leur place : [mise en production](docs/MISE-EN-PROD-TABLES.md)
- **Écran du MJ allégé** — la carte prend toute la place, chaque chose n'a plus qu'un endroit :
  - **Écran des joueurs** en haut à droite : vignette en direct et état (« À jour, 2 joueurs ») ; « Envoyer » ne paraît que si le brouillard a changé, « Retirer » que si une image ou une page recouvre leur carte ; un clic ouvre l'aperçu (à garder sur la carte ou à agrandir), l'envoi direct ou manuel, les connectés et l'adresse
  - **Panneau de droite** fermé tant que rien n'est ouvert, puis une seule chose à la fois : le token choisi, le carnet, l'ordre du tour ou le chat (icône en haut, avec un point pour les messages non lus)
  - **Token choisi** : nom, visibilité, PV (montrés ou cachés aux joueurs, d'habitude montrés pour les personnages seulement), états et parole, avec la durée de la bulle ; puis « Dans le combat » et « Réglages du token », dépliés ; tout le reste (apparence, lumière, vision, position) dans « Plus de réglages ». Ce que l'on plie le reste d'un token à l'autre. Un combattant sans token ouvre le même volet, sans la parole ni les réglages de la carte
  - **Combat** depuis son bandeau : « Suivant » (→) passe la main, et des réglages ouverts passent à celui qui joue ; le bouton « … » ajoute un participant, change l'ordre du tour, passe en liste ou en bande, montre les PV des ennemis, termine le combat
  - **Une seule recherche** (Ctrl/⌘ K ou « Chercher ») : tokens, personnages, wiki, cartes, images, sons et actions, avec les portraits et les dernières actions en tête ; elle s'ouvre aussi depuis le carnet
  - **Transparence** : la carte occupe toute la fenêtre et se devine derrière les barres et le panneau de droite, floue et assombrie pour garder les textes lisibles (surfaces pleines si le système demande moins de transparence)
  - **Brouillard pas envoyé** : le serveur retient si les joueurs ont le dernier brouillard, l'état affiché reste juste après un rechargement
  - **Échap** ferme le panneau de droite ; un panneau en panne n'emporte plus tout l'écran
  - **Barre du haut** : le logo et sa version, puis la table où l'on est (un clic pour revenir aux tables, la régler ou se déconnecter), puis la carte ouverte
  - **Changer de carte**, à côté du nom de la carte en haut à gauche, ouvre la fenêtre Cartes : en projeter une autre sur la table, ou l'ouvrir sans la projeter ; **Ajouter** ouvre les personnages et les modèles à poser ; **Carnet** réunit les notes de la carte, celles de la séance, le wiki et les images à montrer ; la grille, le repos, les sauvegardes sont dans le menu « … » en haut à droite
- **Emblème et écrans d'attente** — la boussole des capes est le logo partout (écrans, onglet, écran d'accueil, Android), dans un dessin simplifié en petit :
  - **Chargement** : l'aiguille cherche le nord, puis un cercle s'ouvre sur la carte ; sans connexion elle s'affole et Navis réessaie tout seul
  - **En attente d'une carte** : les illustrations de tous les récits du wiki, tirées au hasard, chacune avec la date de sa séance et le titre de sa scène (une image sans l'un des deux n'est pas montrée) ; les joueurs voient aussi qui est déjà à la table. Sans wiki, une rose des vents dont le message se lit des quatre côtés de la table
  - **« Que fait cet écran ? »** : l'aiguille hésite, puis montre le choix qu'on regarde
  - **Connexion et choix du personnage** : la même boussole à côté du formulaire ; elle s'affole si le mot de passe est faux
- **Séances** — préparer, clôturer, relire ; notes de séance et de carte ; une carte rejouée reprend où elle en était ou repart de la préparation ; les PV suivent les héros ; repos de groupe
- **Combat** — initiative tirée pour tous au lancement (en option, les joueurs lancent la leur) ; ennemis du même nom réunis dans un seul tour ; états avec une durée
- **Plateau et joueurs séparés** — à l'arrivée, chaque écran choisit ; le plateau s'ouvre en plein écran et ses boutons ne paraissent que si la souris bouge. L'ordre du tour, lui, reste affiché en combat ; chaque joueur peut recentrer sa carte et masquer sa barre d'outils
- **Son** — tout se passe dans une **barre toujours visible en bas de l'écran du MJ**, préparation comprise, avec trois parties, qu'un clic sur la carte referme : **Ambiances** (ambiances prêtes en un clic, « Garder cette ambiance » pour créer les siennes, volumes compris, puis nature et météo, lieux, voix, tension à superposer ; chaque partie se replie et dit ce qu'elle contient), **Musique** (vidéos et playlists YouTube collées par leur lien, fichiers importés, favoris, titres jouables un par un, musiques liées aux cartes ou au combat, proposées et jamais lancées seules) et **Bruitages** (combat, créatures, exploration, coups de théâtre, voix) ; une ambiance dure jusqu'à ce qu'on l'arrête ; **les ambiances suivent la carte projetée** : chaque carte garde les siennes, volumes compris, et les retrouve quand on la projette de nouveau (la musique, elle, continue d'une carte à l'autre ; « Tout arrêter » fait taire la table sans rien oublier, « Reprendre » les relance) ; un bruitage se joue une fois et remplit son bouton jusqu'à la fin du son, avec une croix pour l'arrêter avant ; à droite des sons, « En cours » donne à chacun son volume et de quoi l'arrêter ; un champ de recherche retrouve un son par son nom ou un mot voisin (« grenouille » donne Marais), la recherche (Ctrl/⌘ K) les lance aussi ; dans la barre aussi : pause, titre suivant, ce qui joue, **où sort le son** (ce PC et l'enceinte de son choix, le plateau, ou tous les écrans), volume général (son icône coupe tout) et par type ; la musique de YouTube est **récupérée et diffusée par le serveur** : aucun lecteur YouTube au plateau ni chez les joueurs (si YouTube refuse le serveur, la vidéo donne le son sur le PC du MJ seulement) ; la vidéo reste cachée, un bouton à côté du titre la montre dans une fenêtre à déplacer ; 30 ambiances et 36 bruitages fournis, tous de **vrais enregistrements libres de droits** sauf le cœur qui bat (sources dans `public/sounds/CREDITS.md`), réglés au même niveau et bouclés sans raccord audible ; plusieurs prises par bruitage, la même sur tous les écrans ; la météo de la carte projetée s'entend, d'un interrupteur dans le panneau Météo ; la musique baisse pendant un bruitage ; chaque joueur règle ou coupe son propre écran
- **Pièces** — tracées d'un seul geste (rectangle) ou coin par coin, révélées d'un clic, abritées de la météo, éclairées, avec une porte qui arrête la vision
- **Cartes en dossiers** — chaque carte se range par campagne ou par lieu ; filtre par dossier dans la fenêtre Cartes et au choix des scènes ; la liste, triée par nom, indique le nombre de tokens, le brouillard et le type de média
- **Effets sur la carte** — outil « Effets » (touche 6) : feu, explosion, foudre, eau et sceau magique animés ; l'effet choisi suit la souris jusqu'au clic qui le pose (ou se dessine en glissant depuis le centre), puis ses réglages s'ouvrent ; il se déplace à la souris, et un clic à côté referme l'outil ; taille, intensité, couleur du sceau, visible ou non par les joueurs ; gardés avec la carte (40 au plus) ; tout sauf l'eau éclaire la nuit. Pas sur une carte vidéo YouTube
- **Bulles de dialogue** — dans le panneau d'un token : un texte court affiché au-dessus de lui sur tous les écrans, 5, 10, 20 s ou jusqu'à effacement ; rien chez les joueurs si le token est masqué ou sous le brouillard
- **Lumières** portées par les tokens ; **PV, états et portraits** ; personnage à terre
- **Sauvegarde et restauration** depuis l'écran du MJ
- **Images** du carnet, rangées en dossiers ; **enregistrement audio** des séances ; **wiki** Outline
- **Combat au tour par tour** — le MJ prépare le combat (liste pré-remplie depuis les tokens de la carte + drag & drop depuis la bibliothèque + ajout manuel), tirage d'initiative 1-20 avec retirage des ex-aequo, tracker rétractable transparent partagé MJ/joueurs (surbrillance du tour en cours, compteur de round, navigation tour suivant/précédent au clavier ← →, scroll si beaucoup de participants, drag & drop ou ajout au clic pour réordonner/ajouter en cours de combat), sync DM→joueurs via GraphQL live. Chat masqué par défaut (togglable).
- **Bibliothèque de personnages** — personnages persistés en base (nom, camp, couleur, portrait via le système de token image existant), créés/supprimés depuis « Token », réutilisables par drag & drop sur la carte ou dans le combat (actif ou en préparation), ou en un clic "Ajouter sur la carte" / "Depuis la bibliothèque". Un token déjà placé peut aussi être enregistré comme personnage ("💾 Enregistrer comme personnage" dans ses propriétés). Bouton "Bibliothèque" (ex-Médias) et "Cartes" (ex-Bibliothèque) renommés en conséquence. Renommage inline des participants de combat au clic.
- **Fix : clic droit sur un token → "Afficher les propriétés"** — le clic droit ouvrait le menu contextuel sans sélectionner le token, rendant l'action invisible ; corrigé (sélection automatique au clic droit, comme au clic gauche).
- **Fix : icônes de tokens noires sur la carte** — les 24 SVG de la bibliothèque de tokens n'avaient pas d'attributs `width`/`height` (seulement `viewBox`), ce qui faisait échouer leur rendu en texture Three.js (rendu noir). Ajout de `width="512" height="512"` sur chaque SVG.
- **Roulement de dé visible aux joueurs** — le bouton "Dés" de la toolbar MJ diffuse le résultat à tous les viewers de la carte (`diceRoll` subscription, `DiceRollRenderer` partagé dans `MapView`, animation 3D visible MJ + joueurs).
- **Météo** — pluie, orage, neige, soleil. Intensité + angle vent. Sync DM→joueurs via GraphQL live.
- **Brouillard de guerre organique** — shader GLSL avec FBM + domain warping. Vue DM et joueurs séparées.
- **UI transparente unifiée** — glassmorphism (backdrop-filter blur) sur tous les toolbars DM et joueur, boutons chat. Prop `transparent` dans `Toolbar`. Badge version masqué côté joueur.
- **Toolbar joueur rétractable** — chevron indicateur, clic sur logo, drag & drop.
- **Simplification UI joueur** — suppression Notes et Recherche (DM uniquement). Recherche masquée côté joueur via `useViewerRole()`.
- **Sécurité** — express, socket.io, vite 8, Node 20 LTS. Vulnérabilités : 47 → 13 (−72%).

---

## 📋 À faire

Mis à jour le 2026-12-30, dans l'ordre conseillé.

### 1. Résumé de la dernière séance

Au début d'une partie, rappeler à la table où l'on s'était arrêté.

Déjà là : les résumés arrivent dans le wiki après l'enregistrement d'une séance, et le MJ les retrouve dans **Carnet → Wiki**, d'où il peut les projeter.

- [ ] **Lancer le résumé en un geste** à l'ouverture de la séance, sans le chercher dans le wiki
- [ ] **Le suivre à la table** : le texte avance sur le plateau, avec les images de la séance

À trancher avant de commencer :

- « lecture » : affiché et lu par le MJ, ou lu à voix haute par Navis ?
- le résumé entier, ou une version courte d'une ou deux minutes ?
- sur le plateau seulement, ou aussi chez les joueurs ?

### 2. Mode préparation : carte simple ou séance

Distinguer deux gestes : lancer une carte seule, ou lancer une séance qui en enchaîne plusieurs. À préciser ensemble avant de commencer.

### 3. Son : à essayer à la vraie table

- [ ] **Écouter les bruitages ajoutés le 29 décembre** : arc, flèche plantée, volée de flèches, bouclier, boule de feu, squelettes, cheval, éboulement, pas, chaînes, craquement
- [ ] **Essayer** sur le vrai projecteur, un vrai téléphone et un iPhone
- [ ] **Enregistrement de la séance** : vérifier si le micro capte trop la musique

Limites connues, imposées par YouTube ou les navigateurs :

- récupérer la piste audio de YouTube sort de ses conditions d'utilisation : à garder pour sa propre table ;
- la première écoute attend que le serveur ait récupéré la piste ; il en garde ensuite 3 Go, les moins écoutées partent d'abord ;
- si le serveur n'y arrive pas, la vidéo donne le son, chez le MJ seulement ;
- les directs YouTube ne passent pas par le serveur ;
- choisir une autre enceinte demande Chrome ou Edge, et https ;
- un écran doit recevoir un clic avant de jouer du son.

---

## 💤 En attente

Mis de côté, ou proposé sans être retenu : à reprendre si le besoin revient.

- **YouTube au plateau quand YouTube refuse le serveur** : relayer le son de l'onglet du MJ (conseillé, partage à accepter dans Chrome à chaque séance), ou un petit lecteur YouTube dans un coin du plateau. D'ici là : le son sur le PC du MJ, ou un fichier audio importé
- **Proposé, non retenu** : bestiaire et fiches ; liste des pièces, révélation automatique, murs libres ; pièces aimantées à la grille, enchaînées ou copiées ; tests avant déploiement, surveillance du serveur, retour arrière
- **Jeu** : nom du joueur sur le pointeur ; bruits et onomatopées sur la carte (« BANG ! ») ; son déclenché par une phrase
- **Tables** : lien d'invitation pour les joueurs ; transcription des séances des autres tables (seul le dossier `DnD` de La Boussole est traité aujourd'hui) ; limite de place par table ; suppression définitive d'une table archivée ; comptes MJ ; audit de sécurité complet
- **Technique** : stockage S3, Docker Compose, application Android, guide d'hébergement, historique complet d'une carte (aujourd'hui : annuler et point de départ)

## 🚫 Écarté

- **Mesure** : règle, gabarits de sorts, taille réelle des cases

---

## 🔒 Dettes techniques

| Problème                          | Impact     | Notes                                           |
| --------------------------------- | ---------- | ----------------------------------------------- |
| `immutable@3` (relay-compiler@10) | Build only | Bloqué — nécessite migration relay complète     |
| `relay-compiler@10` → v13+        | Build only | Migration majeure (TypeScript natif, types)     |
| React 17 → 18                     | Perf       | Breaking: react-three-fiber v5→v8, Chakra v1→v3 |
| Three.js 0.126 → 0.184            | Perf + API | 58 versions, nombreuses API dépréciées          |
| `react-showdown` MODERATE         | Dev only   | Aucun fix upstream                              |

**Vulnérabilités restantes : 13** — HIGH×2 (immutable@3, dev uniquement) · MODERATE×2 (showdown ReDoS) · LOW×9 (jest@27, morgan)

---

## 🏗 Architecture

- **Relay + GraphQL** live queries via `invalidateResourcesRT()`
- **react-three-fiber v5** — Canvas isolé, `ContextBridge`
- **Three.js 0.126** — `DynamicDrawUsage` + particle systems
- **GLSL** — fog avec `noise2D` + fbm + domain warping
- **SQLite3 6** + 5 migrations versionnées (`server/migrations/`)
- **patch-package** — patches engine.io, react-spring/three, relay-compiler, use-sound

```bash
npm install
npm run setup                 # write-schema + relay-compiler
npm run start:server:dev      # port 3000
npm run start:frontend:dev    # port 4000
npm run build
```
