# Mettre en production les tables de jeu

À suivre une fois, au premier déploiement de la version qui gère plusieurs
tables. À faire entre deux séances, jamais pendant une partie.

## Ce qui arrive aux données

Rien n'est déplacé ni converti. Au premier démarrage, Navis constate qu'il n'a
pas encore de tables et crée la première, **La Boussole**, qui lit les données là
où elles sont déjà : `db.sqlite`, `maps/`, `files/`, `settings.json`,
`session-recordings/`, `backups/`.

Deux fichiers s'ajoutent à la racine du dossier de données :

| Fichier | Contenu |
| --- | --- |
| `tables.json` | la liste des tables, leurs réglages, leurs mots de passe chiffrés |
| `navis-secret` | la clé qui déchiffre ces mots de passe et signe les accès |

Un troisième, `idees.txt`, apparaît à la première idée notée. Les nouvelles
tables vont dans `tables/<identifiant>/`.

Au premier démarrage seulement, La Boussole reprend `DM_PASSWORD`,
`PC_PASSWORD`, et les accès Outline et Nextcloud des variables d'environnement.
**Ensuite, changer ces variables ne fait plus rien** : tout se règle dans Navis.

## Ce qui a été essayé

Sur une copie des données de développement (4 cartes, 24 fichiers), avec la
construction de production : ancienne version, nouvelle, retour à l'ancienne,
puis nouvelle à nouveau. À chaque étape, la base, les fichiers et ce que voit le
MJ sont identiques ; seuls `tables.json` et `navis-secret` s'ajoutent. Une
deuxième table créée entre-temps survit au retour arrière.

Ce qui n'a **pas** été essayé : les vraies données de production. C'est le rôle
de la préprod, étape 2.

## 1. Ajouter deux variables

Dans le dépôt `c3po-stack`, pour `stacks/navis` et `stacks/navis-dev` :

1. dans `docker-compose.yml`, sous `PC_PASSWORD` :

   ```yaml
   ADMIN_PASSWORD: ${ADMIN_PASSWORD:-}
   PROXY_DE_CONFIANCE: uniquelocal
   ```

2. dans `.env.sops`, la valeur de `ADMIN_PASSWORD`, sans guillemet ni barre
   oblique inverse, et différente des mots de passe des tables.

> `scripts/ajouter-cles-navis.sh` refait `.env.sops` en entier avec quatre
> variables seulement. Il faut lui ajouter `ADMIN_PASSWORD`, sinon son prochain
> passage l'effacerait.

Sans `ADMIN_PASSWORD`, Navis marche, mais `/admin` reste fermée.

Sans `PROXY_DE_CONFIANCE`, Navis prend tous les visiteurs pour un seul, celui de
Traefik : quinze mots de passe faux en cinq minutes bloqueraient la connexion de
tout le monde. « uniquelocal » convient parce que le conteneur n'est joignable
que par Traefik, sur le réseau `c3po`. Ne pas la mettre si le port de Navis est
ouvert directement : chacun pourrait alors contourner cette limite.

## 2. Essayer en préprod

La préprod suit `develop` : y fusionner `feature/tables` la déploie. Ses données
sont une copie de la production.

Pour partir de données fraîches, copier depuis la production `db.sqlite` (par
l'API `backup` de SQLite, voir `stacks/navis-dev/README.md`), `maps/`, `files/`
et `settings.json`.

> **Ne jamais copier `tables.json` ni `navis-secret` de la production vers la
> préprod.** Ils contiennent les accès au vrai wiki et au vrai Nextcloud : la
> préprod pourrait y écrire.

Dérouler sur `navis-dev.availl.fr` la liste de l'étape 5.

## 3. Sauvegarder la production

Le déployeur fait déjà une photo des données, mais sans `backups/`, pendant que
Navis tourne, et n'en garde que cinq. En faire une complète, Navis arrêté :

```bash
ssh c3po
```

```bash
sudo docker stop navis
```

```bash
sudo tar -czf /opt/stacks/navis/avant-tables.tar.gz -C /opt/stacks/navis data
```

```bash
sudo sh -c 'cd /opt/stacks/navis/data && find . -type f -not -path "./cache/*" -exec sha256sum {} + | sort -k2 > /opt/stacks/navis/avant-tables.sha256'
```

```bash
sudo docker start navis
```

Vérifier que l'archive se relit, puis en garder une copie **hors du serveur** :

```bash
sudo tar -tzf /opt/stacks/navis/avant-tables.tar.gz | wc -l
```

Si l'archive ne se relit pas, s'arrêter là.

## 4. Déployer

Fusionner `develop` dans `master` : le déploiement part seul. Il construit
l'image, bascule, et revient à la version d'avant si le site ne répond pas.

**Recharger ensuite tous les écrans restés ouverts** : relancer la box du
plateau, et recharger la page sur l'ordinateur du MJ et les téléphones. Une page
ouverte avant la mise à jour ne sait pas à quelle table elle appartient ; elle
resterait sur « Reconnexion… ».

## 5. Vérifier

Dans l'ordre, et avant d'inviter qui que ce soit :

- [ ] `/` montre l'accueil, avec La Boussole
- [ ] `/table-boussole/mj` **demande un mot de passe** dans une fenêtre privée.
      Si l'écran du MJ s'ouvre directement, `DM_PASSWORD` était vide au premier
      démarrage : la table est ouverte à tous. En choisir un tout de suite dans
      « Réglages de la table »
- [ ] le mot de passe du MJ ouvre l'écran ; toutes les cartes sont là, avec leurs
      dossiers, leurs tokens, leurs portraits et leur brouillard
- [ ] les personnages, les images du carnet, les notes, les ambiances et les
      séances passées sont là
- [ ] la fenêtre des sauvegardes montre celles d'avant
- [ ] « Réglages de la table » : Outline et Nextcloud répondent au bouton
      « Tester »
- [ ] l'ancienne adresse `/mj` mène à La Boussole
- [ ] la box du plateau, une fois relancée, affiche la carte sans rien saisir
- [ ] un téléphone de joueur entre avec le mot de passe habituel
- [ ] `/admin` s'ouvre avec `ADMIN_PASSWORD`

Pour vérifier qu'aucun fichier ne manque, avant de rejouer :

```bash
sudo sh -c 'cd /opt/stacks/navis/data && sha256sum --quiet -c /opt/stacks/navis/avant-tables.sha256'
```

Aucune ligne : tout est identique. Peuvent changer sans gravité
`settings.json`, `db.sqlite` et le `settings.json` d'une carte ouverte depuis. Un
fichier « No such file » dans `maps/`, `files/` ou `session-recordings/`, lui,
n'est pas normal ; dans `backups/`, la plus ancienne sauvegarde automatique part
chaque nuit.

## 6. Revenir en arrière

L'ancienne version retrouve les données à leur place, parties jouées entre-temps
comprises. Elle ignore les autres tables, sans les effacer : elles reviennent
avec la nouvelle version. Les mots de passe redeviennent ceux des variables
d'environnement.

```bash
sudo docker tag compass-map:precedent compass-map:courant
```

Puis recréer le conteneur depuis Portainer. `precedent` désigne la version
d'avant tant qu'il n'y a eu **qu'un seul** déploiement ; ensuite, prendre
l'image par son numéro (`sudo docker images compass-map`).

L'archive de l'étape 3 ne sert que si des données sont abîmées. La restaurer
efface tout ce qui a été joué depuis, sur toutes les tables.

## Ensuite

- **À sauvegarder à part** : `tables.json`, `navis-secret` et `idees.txt`. Les
  sauvegardes d'une table ne contiennent que ses données, ni les mots de passe ni
  les autres tables. Sans `navis-secret`, les mots de passe des joueurs et les
  accès Outline et Nextcloud sont à ressaisir ; aucune carte n'est perdue.
- Supprimer `avant-tables.tar.gz` du serveur après quelques séances.
