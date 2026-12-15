# CV Sender

Application complète (**Node.js 24 + Express 5 + PostgreSQL + React / Vite / TypeScript / SCSS**) pour automatiser et piloter sa recherche d’emploi de bout en bout, en local ou hébergée sur un serveur LAN (ex. Raspberry Pi), sans abonnement payant.

## Fonctionnalités principales

- **Collecte multi-sources gratuite** :
  - **SIRENE & Géo** (`geo.api.gouv.fr` + `recherche-entreprises.api.gouv.fr`) autour d’un code postal + rayon, presets multi-secteurs, filtres NAF/effectifs, anti-bruit (holdings, SCI, administrations) et gestion des lots (`search_runs` avec suppression & retour à `#1`).
  - **France Travail** : détection d’offres actives autour de la zone via l’API officielle gratuite (`francetravail.io`).
  - **BODACC Open Data** (0 clé API) : détection des entreprises fraîchement créées / reprises, filtrées contre le bruit immobilier/holding.
  - **La Bonne Alternance** : détection des entreprises à fort potentiel d’embauche (`LBA_API_KEY` gratuite).
- **Enrichissement sélectif & fiabilité email** :
  - OpenStreetMap Overpass, probe DNS vérifié, Serper.dev, Brave Search, Google Places, Hunter.io.
  - **Crawler enrichi** : `sitemap.xml`, données structurées JSON-LD (`schema.org`), pages légales LCEN, pages carrières (`/recrutement`, `/jobs`) et détection de **11 portails ATS publics** (Welcome to the Jungle, Lever, Greenhouse, Ashby, Workable, Teamtailor, Recruitee, SmartRecruiters, Breezy, Taleez, Flatchr).
  - **Fallback navigateur headless** (`puppeteer-core`, détection auto Chrome macOS et Chromium Linux) + **cascade gratuite de 8 providers LLM** (Gemini, Groq, Mistral, GitHub Models, Cerebras, OpenRouter, OpenAI, Anthropic).
  - **Vérification email & Trust Grade (`A+` → `D`)** : vérification DNS MX, probe SMTP `RCPT TO` + détection **Catch-All**, et filtre anti-agences web (écarte les emails d’éditeurs/agences glissés dans le footer).
- **Multi-Personas (CVs multiples), Lettres PDF A4 & Préparation IA en lot** :
  - Gestion de plusieurs **casquettes / personas** (chacune avec son CV PDF analysé via `unpdf`, son poste par défaut et ses mots-clés).
  - Import du profil LinkedIn (PDF LinkedIn 100 % gratuit, Scrapingdog ou édition directe) et upload de **signature manuscrite PNG/JPG**.
  - Génération IA d’accroches (`{{icebreaker}}`) et de **lettres de motivation 1 page A4 signées** (`pdfkit`) à l’unité ou **en lot** avec modale de revue Précédent / Suivant et **prévisualisation PDF directe avant envoi**.
- **Mailer SMTP, Délivrabilité, Relances & Synchro IMAP** :
  - **Audit Délivrabilité** (SPF, DMARC, DKIM, MX), score anti-spam live du template et **warm-up progressif** du quota journalier.
  - Templates par secteur avec variables dynamiques, aperçu live, **visionneuse Dry-Run** (email + PDF lettre), pauses anti-spam, heures ouvrées / envoi différé.
  - **Relances multi-étapes (J+7 & J+14)** dans le même fil SMTP + export calendrier entretien **`.ics`** (RFC 5545).
  - **Synchro IMAP** (`imapflow`) pour détecter automatiquement les réponses et bounces.
  - **Archive locale des envois** (`data/sent_archive/<logId>/`, ignorée par Git) consultable depuis l’onglet Historique (corps exact + CV + lettre PDF envoyés).
- **CRM PostgreSQL, Timeline, Brief Entretien & Suivi Kanban** :
  - Pagination SQL serveur (`25/50/100`), recherche rapide (`pg_trgm`), fiche Drawer complète avec **Timeline CRM chronologique**, **Brief Entretien IA** généré à la demande, **Blacklist persistante**, **Import CSV**, et onglet **Suivi & Stats** (entonnoir + **Kanban** interactif).

## Démarrage rapide (local)

Prérequis : **Node.js ≥ 20** (recommandé : **Node.js 24**) et **PostgreSQL 15+** (local ou serveur LAN dédié).

```bash
cp .env.example .env
# Renseigner DATABASE_URL dans .env (tout le reste est configurable dans l'onglet Configuration)

npm ci
npm --prefix web ci
npm run db:init
npm run dev
```

Ouvrez ensuite **http://localhost:5173** (l’API Express tourne sur `http://localhost:3001`).

## Déploiement sur serveur réseau local (ex. Raspberry Pi)

L’application peut être hébergée en continu sur un serveur du réseau local (LAN uniquement, sans exposition Internet) pour partager la même base PostgreSQL, le même `.env`, vos CV/lettres et votre historique depuis plusieurs postes (Mac, PC, mobile).

### 1. Préparer la base PostgreSQL dédiée
Créez un rôle applicatif dédié et deux bases isolées (`cv_sender_prod` et `cv_sender_test` avec l’extension `pg_trgm`), puis configurez `.env` :

```env
DATABASE_URL=postgres://VOTRE_UTILISATEUR@<IP_SERVEUR_LAN>:5432/cv_sender_prod
# Optionnel : dérivé automatiquement en *_test depuis DATABASE_URL si absent
# TEST_DATABASE_URL=postgres://VOTRE_UTILISATEUR@<IP_SERVEUR_LAN>:5432/cv_sender_test
# (Ajouter le mot de passe du rôle PostgreSQL si l'authentification md5/scram-sha-256 est active)
API_HOST=0.0.0.0
API_PORT=3001
```

### 2. Compiler et lancer en service `systemd`
```bash
npm ci
npm --prefix web ci
npm run build:web
```

Exemple d’unité `/etc/systemd/system/cv-sender.service` :
```ini
[Unit]
Description=CV Sender (LAN Web App + Express API + Mailer)
After=network-online.target postgresql.service
Wants=network-online.target

[Service]
Type=simple
User=<UTILISATEUR>
Group=<UTILISATEUR>
WorkingDirectory=/chemin/vers/cv-sender
Environment=NODE_ENV=production
Environment=API_HOST=0.0.0.0
Environment=API_PORT=3001
Environment=NODE_OPTIONS=--max-old-space-size=384
ExecStart=/usr/local/bin/node /chemin/vers/cv-sender/src/server.js
Restart=on-failure
RestartSec=5

[Install]
WantedBy=multi-user.target
```

Activez ensuite le service et ouvrez le port `3001` **uniquement pour votre sous-réseau local** (ex. `192.168.1.0/24` dans `nftables` / `ufw`) :
```bash
sudo systemctl daemon-reload
sudo systemctl enable --now cv-sender.service
```

L’interface compilée + API est alors accessible sur `http://<IP_SERVEUR_LAN>:3001` (ou `http://<hostname>.local:3001` via Avahi mDNS).

### 3. Mettre à jour après une modification
```bash
npm run build:web && sudo systemctl restart cv-sender
```

## Configuration & Sécurité

- Toutes les clés API, réglages SMTP/IMAP et préférences sont gérés dans `.env` (modifiable à chaud depuis l’onglet **Configuration** ; les variables personnalisées comme `API_HOST` ou `TEST_DATABASE_URL` sont automatiquement préservées).
- Aucune donnée personnelle ni document privé n’est suivi par Git : `.env`, `data/attachments/*.pdf`, `data/signatures/`, `data/cover-letters/`, `data/sent_archive/` et `data/sender.seed.json` sont protégés par `.gitignore` et vérifiés automatiquement par `test:arch`.

## Qualité & Tests anti-régression

```bash
npm run test:all
```

Exécute la pyramide complète (aussi lancée automatiquement via GitHub Actions `.github/workflows/ci.yml` sous Node 24) :
1. `test:arch` — Garde d’architecture MVC/USV, règles SCSS et anti-fuite de secrets/CV
2. `test:sonar` — Analyse statique SonarJS (`eslint src web/src --max-warnings 0`)
3. `test:unit` — Tests unitaires backend (`node:test`)
4. `test:api` — Tests d’intégration API sur base PostgreSQL isolée (`cv_sender_test`, compatible base distante sans accès `/postgres`)
5. `test:web` — Tests unitaires & composants frontend (Vitest + Testing Library)
6. `build:web` — Compilation stricte TypeScript + Vite
7. `test:e2e` — Tests navigateur E2E (Playwright, détection auto Chrome macOS / Chromium Linux)

Voir [AGENTS.md](AGENTS.md) pour la documentation détaillée de l’architecture.
