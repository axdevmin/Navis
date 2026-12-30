<div align="center">
  <img src="public/images/icons/android-chrome-512x512.png" alt="Navis" width="120" />
  <h1>Navis</h1>
  <p><em>Application de table virtuelle (VTT) pour jeux de rôle</em></p>
</div>

<p align="center">
  <a href="#-features">Fonctionnalités</a> •
  <a href="#-tech-stack">Stack technique</a> •
  <a href="#-quick-start">Quick start</a> •
  <a href="#-configuration">Configuration</a> •
  <a href="#-deployment">Déploiement</a> •
  <a href="#-docker">Docker</a>
</p>

Navis est un **fork** de [dungeon-revealer](https://github.com/dungeon-revealer/dungeon-revealer), adapté et enrichi pour les besoins d'une campagne Donjons & Dragons. Il permet au Maître du Jeu (MJ) de partager une carte de jeu avec les joueurs et de révéler progressivement des zones via un système de brouillard de guerre — le tout en temps réel, sur desktop, tablette et mobile.

---

## ✨ Fonctionnalités

### 🆕 Spécifiques à Navis

| Fonctionnalité                      | Description                                                                                                                                                                                                                                                                                                                                                                                |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Plusieurs tables de jeu**         | Un Navis pour plusieurs parties : chaque table a son adresse, ses mots de passe, ses cartes, son wiki et son Nextcloud, sans rien voir des autres ; page `/admin` pour les gérer toutes ; boîte à idées sur l'accueil                                                                                                                                                                      |
| **Brouillard de guerre animé**      | Shader GLSL personnalisé avec FBM + _domain warping_ pour un effet organique et dynamique                                                                                                                                                                                                                                                                                                  |
| **Système météo**                   | Pluie, tempête, neige, soleil — intensité et angle du vent réglables, synchronisés en direct via **GraphQL live queries**                                                                                                                                                                                                                                                                  |
| **Maps YouTube**                    | URL YouTube comme fond de carte (lecture en boucle, sans son, sans contrôles)                                                                                                                                                                                                                                                                                                              |
| **Maps animées**                    | GIF, MP4, WebM, OGG — détection automatique du type de média                                                                                                                                                                                                                                                                                                                               |
| **UI transparente (glassmorphism)** | _Backdrop-filter_ blur unifié sur toutes les barres d'outils                                                                                                                                                                                                                                                                                                                               |
| **Toolbar joueur rétractable**      | Pliage/dépliage, drag & drop                                                                                                                                                                                                                                                                                                                                                               |
| **Enregistrement de séance**        | Le MJ enregistre la table avec son micro USB (pause, alerte « Micro coupé »), capture la vue des joueurs, puis publie dans Nextcloud pour transcription et résumés                                                                                                                                                                                                                         |
| **Sauvegardes**                     | Menu ⋯ du MJ : sauvegarder, télécharger, importer et restaurer cartes, notes, personnages et images (sans l'audio des séances)                                                                                                                                                                                                                                                             |
| **Wiki Outline**                    | Le MJ cherche dans le wiki et projette aux joueurs une section ou un paragraphe, pose sur la carte les personnages du wiki ; espace « Navis » dans Outline, copie lisible et automatique des données ; images du wiki dans la recherche, à projeter ; liens directs vers Outline pour le MJ et les joueurs ; sans carte diffusée, les joueurs revoient les illustrations des récits passés |
| **Interface en français**           | Traduction complète de l'interface                                                                                                                                                                                                                                                                                                                                                         |
| **Sécurité renforcée**              | Express, Socket.io, Vite 8, Node 20 LTS — dépendances durcies                                                                                                                                                                                                                                                                                                                              |
| **CI/CD**                           | Build & déploiement automatique via GitHub Actions + Docker Hub + VPS                                                                                                                                                                                                                                                                                                                      |

### 🧩 De base (dungeon-revealer)

- **Fog of war** — révélation/masquage par pinceau ou zone, snap to grid
- **Tokens** — formes colorées, label, verrouillage, visibilité, lien vers note
- **Grille** — configurable (taille, couleur, transparence, alignement)
- **Chat** — temps réel avec lancers de dés intégrés (`[1d20]`, `[3d6]`, …)
- **Macros de dés** — simples, template, avancées (Liquid)
- **Notes de carte** — un bloc de texte par carte, enregistré automatiquement
- **Authentification** — mot de passe optionnel MJ et/ou joueurs
- **Multi-plateforme** — desktop, tablette, mobile ; local ou internet

### 📋 Roadmap

| Ordre | Chantier                                                     |
| ----- | ------------------------------------------------------------ |
| 1     | Résumé de la dernière séance, à lancer au début d'une partie |
| 2     | Son : derniers essais à la vraie table                       |

Détails complets : [`FEATURES.md`](FEATURES.md)

---

## 🛠 Stack technique

| Couche           | Technologie                                                        |
| ---------------- | ------------------------------------------------------------------ |
| **Runtime**      | Node.js 20                                                         |
| **Backend**      | Express.js + Socket.io                                             |
| **API**          | GraphQL (v15, gqtx, `@n1ru4l/socket-io-graphql-server`)            |
| **Live queries** | `@n1ru4l/graphql-live-query`, `@n1ru4l/in-memory-live-query-store` |
| **Frontend**     | React 17 + Relay 10                                                |
| **Build**        | Vite 8                                                             |
| **UI**           | Chakra UI v1 + Emotion                                             |
| **3D**           | Three.js 0.126 + react-three-fiber v5                              |
| **BDD**          | SQLite3 v6                                                         |
| **Templating**   | LiquidJS (macros de dés)                                           |
| **Audio**        | Howler.js                                                          |
| **Docker**       | Multi-stage (Node 20-bookworm)                                     |

---

## 🚀 Quick start

```bash
git clone https://github.com/axdevmin/Navis.git
cd Navis
nvm use               # Node 20 (ou assurez-vous d'utiliser Node 20+)
npm install
npm run setup         # génère le schéma GraphQL + types Relay
```

### Développement (deux terminaux)

```bash
# Terminal 1 — Backend (port 3000, auto-reload)
npm run start:server:dev

# Terminal 2 — Frontend (port 4000, proxy → 3000)
npm run start:frontend:dev
```

Puis :

- Accueil, avec toutes les tables : `http://localhost:4000`
- Joueurs : `http://localhost:4000/table-boussole`
- MJ : `http://localhost:4000/table-boussole/mj`
- Administration : `http://localhost:4000/admin` (demande `ADMIN_PASSWORD`)

### Production

```bash
npm run build
npm start
```

Serveur sur `http://0.0.0.0:3000`.

---

## ⚙️ Configuration

Variables d'environnement :

| Variable                   | Défaut      | Description                                                                                                                                                            |
| -------------------------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PORT`                     | `3000`      | Port d'écoute                                                                                                                                                          |
| `HOST`                     | `0.0.0.0`   | Adresse de bind                                                                                                                                                        |
| `ADMIN_PASSWORD`           | —           | Mot de passe de la page `/admin`, où se gèrent toutes les tables (page fermée si vide)                                                                                 |
| `PROXY_DE_CONFIANCE`       | —           | Adresse du proxy placé devant Navis, ou `uniquelocal` pour tout réseau privé. Sans elle, derrière un proxy, tous les visiteurs partagent la même limite d'essais       |
| `DM_PASSWORD` ¹            | —           | Mot de passe MJ de la première table. **Vide, tout visiteur y est MJ**                                                                                                 |
| `PC_PASSWORD` ¹            | —           | Mot de passe joueurs de la première table (aucun si vide)                                                                                                              |
| `PUBLIC_URL`               | `""`        | URL de base pour reverse proxy                                                                                                                                         |
| `DATA_DIRECTORY`           | _défaut OS_ | Chemin des données persistantes (maps, DB, tokens)                                                                                                                     |
| `NEXTCLOUD_URL` ¹          | —           | Adresse du Nextcloud où publier les séances enregistrées                                                                                                               |
| `NEXTCLOUD_UTILISATEUR` ¹  | —           | Utilisateur Nextcloud                                                                                                                                                  |
| `NEXTCLOUD_MOT_DE_PASSE` ¹ | —           | Mot de passe d'application Nextcloud (publication désactivée si vide)                                                                                                  |
| `YT_DLP_PATH`              | `yt-dlp`    | Programme [yt-dlp](https://github.com/yt-dlp/yt-dlp), qui récupère la piste audio des musiques YouTube. Déjà dans l'image Docker ; en local, l'installer avec `ffmpeg` |
| `OUTLINE_URL` ¹            | —           | Adresse du wiki Outline où le MJ fait ses recherches                                                                                                                   |
| `OUTLINE_CLE_API` ¹        | —           | Clé d'API Outline (recherche désactivée si vide) ; portée `read /api/documents.search_titles` pour chercher, `read write` pour créer l'espace « Navis »                |
| `OUTLINE_MIROIR`           | —           | `oui` : crée et tient à jour seul l'espace « Navis » d'Outline (à réserver au vrai serveur)                                                                            |
| `SAUVEGARDE_AUTO`          | —           | `oui` : sauvegarde chaque nuit, les dix dernières gardées, copiées dans Nextcloud s'il est configuré                                                                   |

¹ Lue **une seule fois**, au premier démarrage, pour créer la première table.
Ensuite ces réglages se changent dans Navis, par le MJ (« Réglages de la table »)
ou dans `/admin` ; modifier la variable n'a plus d'effet.

### Plusieurs tables

Chaque table a son adresse (`/table-boussole` pour les joueurs,
`/table-boussole/mj` pour le MJ) et ses propres données. Les anciennes adresses
`/mj` et `/?map_only` mènent à la première table.

À la racine du dossier de données, trois fichiers ne sont dans aucune sauvegarde
de table et sont **à copier à part** :

| Fichier        | Contenu                                  |
| -------------- | ---------------------------------------- |
| `tables.json`  | les tables et leurs réglages             |
| `navis-secret` | la clé qui déchiffre leurs mots de passe |
| `idees.txt`    | la boîte à idées                         |

Pour mettre à jour un Navis d'avant les tables :
[`docs/MISE-EN-PROD-TABLES.md`](docs/MISE-EN-PROD-TABLES.md).

Les séances sont déposées dans `DnD/A traiter/<date>` (audio en fichiers d'une
heure au plus, images dans `captures/`). Le micro exige une adresse `https` ou
`localhost`.

---

## 🐳 Docker

```bash
docker build -t navis .
docker run -d \
  --name navis \
  --restart always \
  -p 3000:3000 \
  -v /chemin/vers/data:/usr/src/app/data \
  -e ADMIN_PASSWORD='mot-de-passe-admin' \
  -e DM_PASSWORD='mot-de-passe-du-mj' \
  -e PC_PASSWORD='mot-de-passe-des-joueurs' \
  navis
```

---

## ☁️ Déploiement (VPS)

Architecture CI/CD :

```
push master → GitHub Actions (build Docker) → Docker Hub → VPS (pull + restart)
```

Guide détaillé : [Hosting](https://github.com/axdevmin/Navis/wiki/Hebergement)

---

## 📦 Commandes principales

| Commande          | Description                                |
| ----------------- | ------------------------------------------ |
| `npm run setup`   | Génère le schéma GraphQL + compile Relay   |
| `npm run build`   | Build frontend + backend                   |
| `npm start`       | Lance le serveur de production             |
| `npm test`        | Tests Jest                                 |
| `npm run eslint`  | Lint                                       |
| `npm run compile` | Compilation standalone (caxa, macOS/Linux) |

---

## 📚 Wiki

Documentation complète : [github.com/axdevmin/Navis.wiki](https://github.com/axdevmin/Navis.wiki)

---

Basé sur [dungeon-revealer](https://github.com/dungeon-revealer/dungeon-revealer) — open source, auto-hébergé.
