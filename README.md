# 📋 OrderTrack Pro

**Plateforme moderne de gestion et suivi de commandes**

Une application fullstack construite avec Next.js 16, PostgreSQL (Drizzle ORM), et Electron pour le desktop.

---

## 🚀 Démarrage Rapide (One-Click)

### Sur macOS / Linux :

```bash
bash setup.sh
```

### Sur Windows :

```cmd
setup.bat
```

**C'est tout !** Le script va automatiquement :

1. ✅ Vérifier les prérequis (Node.js, PostgreSQL)
2. ✅ Créer le fichier `.env` s'il n'existe pas (à partir de `.env.example`)
3. ✅ Créer la base de données PostgreSQL si elle n'existe pas
4. ✅ Installer les dépendances npm
5. ✅ Appliquer le schéma de base de données (Drizzle ORM)
6. ✅ Démarrer le serveur sur `http://localhost:3000`

### Identifiants par défaut :

| Champ | Valeur |
|-------|--------|
| 👤 Utilisateur | `admin` |
| 🔑 Mot de passe | `admin123` |
| 🎭 Rôle | Super Administrateur |

---

## 📦 Prérequis

- **Node.js** ≥ 18
- **npm** ≥ 9
- **PostgreSQL** ≥ 14 (avec l'utilisateur `postgres`, mot de passe `postgres`)

### Installer PostgreSQL

| OS | Commande |
|----|----------|
| **macOS** | `brew install postgresql@16 && brew services start postgresql@16` |
| **Ubuntu/Debian** | `sudo apt install postgresql postgresql-client && sudo systemctl start postgresql` |
| **Windows** | [Télécharger](https://www.postgresql.org/download/windows/) |

---

## 🖥️ Application Desktop (Electron)

L'application peut être exécutée comme app desktop native (Windows / macOS / Linux), avec **deux modes d'exécution** et un **mode multi-utilisateur** pour la production.

### Mode Développement (hot reload)

Utilise `next dev` en interne : les modifications du code sont reflétées immédiatement (React Fast Refresh), et les DevTools s'ouvrent automatiquement.

```bash
cd electron-app
bash setup-electron.sh dev
# ou directement, une fois les dépendances installées :
npm run dev
```

### Mode Production (build optimisé)

Utilise un build Next.js optimisé (`next build` puis `next start`) — c'est le mode utilisé par défaut et par l'exécutable packagé.

```bash
cd electron-app
bash setup-electron.sh        # équivaut à: bash setup-electron.sh start
# ou directement, une fois les dépendances installées :
npm start
```

Au premier démarrage, l'application applique automatiquement le schéma de base de données (`drizzle-kit push`), comme le fait `setup.sh`, afin de fonctionner « one-click » sur une machine avec une base PostgreSQL vide.

### 👥 Mode Multi-Utilisateur (Host / Client) — Production

Pour que **plusieurs utilisateurs sur des machines différentes** travaillent simultanément sur la **même base de données**, l'application desktop propose deux rôles configurables via **Fichier → Configuration réseau...** (ou `Ctrl+,` / `Cmd+,`) :

| Mode | Description |
|------|-------------|
| **🖥️ Host (Hébergement)** | Cette machine démarre son propre serveur Next.js (+ se connecte à PostgreSQL via `.env`). C'est le mode par défaut. Une seule machine du réseau doit être en mode Host. |
| **💻 Client** | Cette machine ne démarre aucun serveur local ; elle se connecte directement à l'adresse réseau de la machine « Host » (ex. `http://192.168.1.10:3456`). Plusieurs postes peuvent être en mode Client simultanément. |

Chaque utilisateur s'authentifie ensuite indépendamment (JWT), avec verrouillage optimiste des commandes en cours d'édition (5 minutes) pour éviter les conflits d'écriture concurrents — cette gestion de la concurrence est déjà intégrée aux routes API `/api/orders/[id]`.

Le pool de connexions PostgreSQL (`src/db/index.ts`) est dimensionné pour un usage multi-utilisateur (jusqu'à 20 connexions concurrentes par défaut, ajustable via la variable d'environnement `DB_POOL_MAX`).

> ⚠️ En mode Host, assurez-vous que le port choisi (3456 par défaut) est ouvert dans le pare-feu de la machine hôte pour que les postes Clients du réseau local puissent s'y connecter.

### ⌨️ Raccourcis Clavier (build Electron)

Accessibles depuis le menu de l'application ou directement au clavier (fenêtre active) :

| Raccourci | Action |
|-----------|--------|
| `F1` | Afficher l'aide sur les raccourcis |
| `F2` | Nouvelle commande |
| `F3` | Rechercher (focus sur la barre de recherche) |
| `F4` | Ouvrir/fermer les notifications |
| `F5` | Actualiser les données de la vue courante |
| `F6` | Tableau de bord |
| `F7` | Commandes |
| `F8` | Production |
| `F9` | Expédition |
| `F11` | Plein écran |
| `Ctrl/Cmd + D` | Basculer le mode sombre |
| `Ctrl/Cmd + L` | Déconnexion |
| `Ctrl/Cmd + R` | Recharger l'application |
| `Ctrl/Cmd + ,` | Configuration réseau (mode multi-utilisateur) |
| `Ctrl/Cmd + Shift + M` | Matières |
| `Ctrl/Cmd + Shift + A` | Agences |
| `Ctrl/Cmd + Shift + C` | Clients |
| `Ctrl/Cmd + Shift + U` | Utilisateurs (Admin) |
| `Ctrl/Cmd + Shift + W` | Watchdog (Admin) |
| `Ctrl/Cmd + Shift + S` | Sauvegarde (Admin) |
| `Ctrl/Cmd + Q` | Quitter |

Ces raccourcis sont gérés par le menu natif Electron (`electron-app/main.js`) qui envoie l'action au processus de rendu via IPC (`window.electronAPI.onShortcut`, exposé par `electron-app/preload.js`) ; l'application React (`src/app/page.tsx`, `src/components/OrdersView.tsx`) écoute ces évènements et réagit en conséquence. Ils sont inactifs dans un navigateur web classique (l'objet `window.electronAPI` n'existe alors pas).

### Build pour distribution :

```bash
cd electron-app

# Pour le système actuel (macOS, Windows, ou Linux) — produit tous les formats
bash setup-electron.sh build

# Pour toutes les plateformes (mac + win + linux)
bash setup-electron.sh build:all
```

#### 🪟 Builds Windows spécifiques (Setup installable vs. Portable bootable)

Deux formats d'exécutable Windows sont disponibles, chacun avec sa propre commande dédiée :

| Commande | Fichier produit | Description |
|----------|------------------|--------------|
| `bash setup-electron.sh build:win-setup` | `OrderTrack Pro-Setup-<version>-x64.exe` | **Installateur NSIS** classique : à copier sur n'importe quel PC Windows et exécuter pour installer l'application (raccourcis Bureau/Menu Démarrer, désinstalleur inclus). Idéal pour un déploiement durable sur un poste. |
| `bash setup-electron.sh build:win-portable` | `OrderTrack Pro-Portable-<version>-x64.exe` | **Exécutable portable/bootable** unique : aucune installation nécessaire — à copier sur une clé USB ou un dossier partagé et lancer directement par double-clic sur n'importe quel PC Windows. |
| `bash setup-electron.sh build:win-all` | Les deux fichiers ci-dessus | Génère l'installateur ET le portable en une seule commande. |

Sous Windows, les mêmes commandes sont disponibles via le script `.bat` équivalent :

```cmd
cd electron-app
setup-electron.bat build:win-setup
setup-electron.bat build:win-portable
setup-electron.bat build:win-all
```

> 💡 Ces builds Windows peuvent être générés directement depuis Windows, ou cross-compilés depuis Linux/macOS avec [Wine](https://www.winehq.org/) installé (requis par `electron-builder` pour cibler NSIS/Portable hors Windows).

Les exécutables sont générés dans `electron-app/dist-electron/`. Chaque build packagé embarque automatiquement (`extraResources` dans `electron-app/package.json`) le build Next.js (`.next`), les dépendances (`node_modules`), et les fichiers de configuration nécessaires pour fonctionner de façon totalement autonome sur la machine cible, sans dépendre du dossier source du projet ni d'une installation Node.js préalable sur le poste utilisateur (Node/Electron sont embarqués dans l'exécutable).

---

## 🏗️ Architecture du Projet

```
ordertrack-pro/
├── src/
│   ├── app/                    # Next.js App Router
│   │   ├── api/                # API Routes
│   │   │   ├── auth/           # Authentification (login/logout/me)
│   │   │   ├── agencies/       # CRUD Agences
│   │   │   ├── clients/        # CRUD Clients
│   │   │   ├── orders/         # CRUD Commandes + Export Excel
│   │   │   ├── production/     # Suivi de production (lots)
│   │   │   ├── expedition/     # Suivi d'expédition (lots)
│   │   │   ├── matieres/       # Bibliothèque de matières techniques
│   │   │   ├── library/        # Bibliothèques (articles, tech, unités, affaires)
│   │   │   ├── users/          # Gestion utilisateurs (SuperAdmin)
│   │   │   ├── dashboard/      # Statistiques
│   │   │   ├── activity/       # Watchdog logs
│   │   │   ├── notifications/  # Notifications utilisateur
│   │   │   ├── search/         # Recherche globale
│   │   │   ├── backup/         # Sauvegarde / restauration complète (SuperAdmin)
│   │   │   └── health/         # Health check + Seed
│   │   ├── login/              # Page de connexion
│   │   ├── globals.css         # Tailwind CSS
│   │   ├── layout.tsx          # Layout racine
│   │   └── page.tsx            # Application principale
│   ├── components/             # Composants React
│   │   ├── Sidebar.tsx         # Navigation latérale
│   │   ├── DashboardView.tsx   # Tableau de bord + Graphiques
│   │   ├── OrdersView.tsx      # Gestion des commandes
│   │   ├── ProductionView.tsx  # Suivi de production
│   │   ├── ExpeditionView.tsx  # Suivi d'expédition
│   │   ├── MatiereView.tsx     # Bibliothèque de matières
│   │   ├── AgenciesView.tsx    # Gestion des agences
│   │   ├── ClientsView.tsx     # Gestion des clients
│   │   ├── UsersView.tsx       # Gestion utilisateurs
│   │   ├── WatchdogView.tsx    # Surveillance temps réel
│   │   └── BackupView.tsx      # Sauvegarde / restauration (SuperAdmin)
│   ├── db/
│   │   ├── index.ts            # Connexion PostgreSQL (Drizzle)
│   │   └── schema.ts           # Schéma de base de données
│   └── lib/
│       ├── auth.ts             # JWT, bcrypt, rôles
│       ├── auth-context.tsx    # Contexte React Auth
│       ├── api.ts              # Helper fetch API
│       ├── api-helpers.ts      # Helpers d'autorisation pour les routes API
│       ├── excel.ts            # Export Excel (XLSX)
│       ├── tech-categories.ts  # Catégories techniques prédéfinies
│       └── types.ts            # Types TypeScript
├── electron-app/               # Application Electron Desktop
│   ├── main.js                 # Processus principal Electron
│   ├── preload.js              # Preload script
│   ├── setup-electron.sh       # Script setup Electron
│   ├── assets/                 # Icônes
│   └── package.json            # Dépendances Electron
├── .env.example                # Template de configuration
├── setup.sh                    # Script one-click (macOS/Linux)
├── setup.bat                   # Script one-click (Windows)
├── drizzle.config.json         # Configuration Drizzle ORM (PostgreSQL)
└── package.json                # Dépendances Next.js
```

---

## 🎨 Fonctionnalités

### 👥 Rôles Utilisateurs

| Rôle | Accès |
|------|-------|
| **Super Admin** | Tout + Watchdog + Gestion utilisateurs + Sauvegarde/Restauration |
| **Service Commercial** | Créer commandes, gérer agences/clients |
| **Service Technique** | Remplir specs techniques (PCB, lentille, driver...) + Matières |
| **Service Planification** | Planifier livraisons, production, expédition, changer états |
| **Consultant Prod** | Consultation des commandes |

### 🏷️ Code Couleur des États

| État | Couleur | Signification |
|------|---------|---------------|
| `PREVISION` | 🟠 Orange | En prévision |
| `EN_PRODUCTION` | 🟡 Jaune | Production terminée, pas livrée |
| `LIVREE` | 🟢 Vert | Commande livrée |
| `ANNULEE` | 🔴 Rouge | Commande annulée |

### 📊 Dashboard

- KPIs (total commandes, clients, agences, en production)
- Graphique circulaire : répartition par état
- Graphique barres : commandes par agence
- Courbe d'évolution mensuelle
- Distribution des priorités

### 📄 Export Excel

Export complet avec tous les champs (commerciaux, techniques, planification) + code couleur.

### 🐕 Watchdog (Super Admin)

Surveillance en temps réel de toutes les actions utilisateurs (auto-refresh 10 secondes).

### 💾 Sauvegarde & Restauration (Super Admin)

Un onglet **"Sauvegarde"** dédié au Super Administrateur permet de :

- **Télécharger une sauvegarde complète** de la base de données (toutes les tables : utilisateurs, agences, clients, commandes, articles, lots de production/expédition, bibliothèques techniques, journaux d'activité et de modifications, notifications) dans un fichier `.json` unique, horodaté, à enregistrer où vous le souhaitez (disque local, clé USB, cloud...).
- **Restaurer** l'intégralité des données à partir d'un fichier de sauvegarde précédemment téléchargé, en cas de perte de données, de migration, ou de restauration après incident. Un aperçu du contenu du fichier (date, auteur, nombre d'enregistrements par table) est affiché avant confirmation.
- La restauration s'exécute dans une transaction atomique : soit tout est restauré avec succès, soit rien n'est modifié. Les compteurs auto-incrémentés (ID) sont resynchronisés automatiquement pour éviter tout conflit après restauration.

Voir la section [API Backup](#-api-de-sauvegarde) ci-dessous pour les détails techniques.

---

## 🗄️ Base de Données

### Tables

| Table | Description |
|-------|-------------|
| `users` | Utilisateurs avec rôles |
| `agencies` | Agences (modifiable, empilable) |
| `clients` | Clients (modifiable, empilable) |
| `orders` | Commandes (tous les champs des 3 services) |
| `order_items` | Articles par commande |
| `production_batches` | Lots de production par article |
| `expedition_batches` | Lots d'expédition par article |
| `production_unit_lib` | Bibliothèque des unités de production |
| `article_library` | Bibliothèque des articles |
| `tech_library` | Bibliothèque des valeurs techniques (PCB, lentille, driver...) |
| `matieres` | Matières techniques par catégorie |
| `activity_logs` | Journal d'activité (watchdog) |
| `modification_logs` | Historique des modifications de commandes |
| `notifications` | Notifications utilisateur |

### Configuration

Le fichier `.env.example` est le template. Le script `setup.sh` crée automatiquement `.env` avec :

```env
DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5432/otp_db
JWT_SECRET=<généré-aléatoirement>
NEXT_PUBLIC_APP_URL=http://localhost:3000
```

---

## 💾 API de Sauvegarde

| Méthode | Route | Description | Accès |
|---------|-------|--------------|-------|
| `GET` | `/api/backup` | Génère et télécharge un fichier `.json` contenant l'intégralité des données | Super Admin |
| `POST` | `/api/backup` | Restaure la base de données à partir d'un fichier `.json` (remplace toutes les données actuelles) | Super Admin |

Le fichier de sauvegarde contient :

```json
{
  "meta": {
    "app": "OrderTrack Pro",
    "version": 1,
    "createdAt": "2026-01-01T12:00:00.000Z",
    "createdBy": "Super Administrateur",
    "totalRecords": 128,
    "tables": { "users": 3, "agencies": 5, "orders": 42, "...": "..." }
  },
  "data": {
    "users": [ /* ... */ ],
    "agencies": [ /* ... */ ],
    "clients": [ /* ... */ ],
    "orders": [ /* ... */ ],
    "orderItems": [ /* ... */ ],
    "productionBatches": [ /* ... */ ],
    "expeditionBatches": [ /* ... */ ],
    "productionUnitLib": [ /* ... */ ],
    "articleLibrary": [ /* ... */ ],
    "techLibrary": [ /* ... */ ],
    "matieres": [ /* ... */ ],
    "activityLogs": [ /* ... */ ],
    "modificationLogs": [ /* ... */ ],
    "notifications": [ /* ... */ ]
  }
}
```

---

## 🔧 Commandes

```bash
# Développement
npm run dev            # Lancer le serveur de développement

# Production
npm run build          # Build de production
npm start               # Démarrer en production

# Base de données
npx drizzle-kit push    # Appliquer le schéma
npx drizzle-kit studio  # Interface Drizzle Studio

# TypeScript
npm run typecheck       # Vérification des types
```

---

## 🩺 Dépannage

### ⚠️ "Blocked cross-origin request to Next.js dev resource"

Si vous accédez au serveur de développement depuis un autre appareil du réseau local (téléphone, autre PC), Next.js bloque par défaut les requêtes HMR cross-origin. La liste des hôtes autorisés se trouve dans `next.config.ts` (`allowedDevOrigins`). Ajoutez-y votre IP locale, ou définissez la variable d'environnement `NEXT_ALLOWED_DEV_ORIGINS` (liste séparée par des virgules) dans `.env` :

```env
NEXT_ALLOWED_DEV_ORIGINS=192.168.1.42,mon-hote.local
```

### ⚠️ "Failed query ... select from users" / Erreur 500 au login

Cette erreur signifie que l'application n'arrive pas à interroger la table `users`, le plus souvent parce que :

1. **Le schéma n'a pas été appliqué** à la base de données → lancez :
   ```bash
   npx drizzle-kit push
   ```
2. **`DATABASE_URL` ne pointe pas vers la bonne base** → vérifiez `.env` et assurez-vous que la base indiquée existe réellement (`psql -U postgres -l`).
3. **PostgreSQL n'est pas démarré** ou les identifiants sont incorrects.

Depuis cette version, `drizzle.config.ts` lit dynamiquement `DATABASE_URL` depuis `.env` (au lieu d'une valeur codée en dur), et les scripts `setup.sh` / `setup.bat` / `setup-electron.sh` créent désormais la base de données **en fonction du nom réellement configuré dans `.env`**, éliminant les incohérences de nom de base entre les scripts et l'application. Les messages d'erreur de l'API (`/api/health`, `/api/auth/login`, `/api/auth/me`) indiquent maintenant clairement la cause probable (schéma manquant, connexion refusée, authentification refusée).

---

## 🔐 Sécurité

- Authentification JWT (Bearer token, stocké côté client)
- Mots de passe hashés bcrypt
- Autorisation RBAC par rôle sur chaque route API
- Journalisation de toutes les actions sensibles (y compris sauvegardes/restaurations)
- Accès à la sauvegarde/restauration strictement réservé au Super Administrateur

---

## 📝 License

MIT
