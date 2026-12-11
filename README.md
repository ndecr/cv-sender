# CV Sender

Application locale complète (**Node.js + Express + PostgreSQL + React / Vite / TypeScript / SCSS**) pour automatiser et piloter sa recherche d’emploi de bout en bout, sans abonnement payant :

- **Collecte & Ciblage SIRENE** : recherche géographique autour d’un code postal + rayon (`geo.api.gouv.fr` + `recherche-entreprises.api.gouv.fr`), presets multi-secteurs, filtres NAF/effectifs, anti-bruit (holdings, SCI, administrations) et gestion des lots de recherche (`search_runs` avec suppression & retour à `#1`).
- **Enrichissement multi-sources sélectif** : OpenStreetMap Overpass, probe DNS vérifié, Serper.dev, Brave Search, Google Places, crawl HTML prioritaire (`/recrutement`, `/carrieres`), fallback navigateur headless Chrome (`puppeteer-core`), cascade gratuite **8 providers LLM** (Gemini, Groq, Mistral, GitHub Models, Cerebras, OpenRouter, OpenAI, Anthropic), Hunter.io et vérification DNS MX gratuite.
- **Lettres de motivation PDF A4 & Accroches IA (`{{icebreaker}}`)** :
  - Passe 1 : analyse en mémoire de votre CV PDF (`unpdf`) + profil LinkedIn (import PDF LinkedIn 100 % gratuit, Scrapingdog ou édition directe) + upload de votre **signature manuscrite PNG/JPG**.
  - Passe 2 : recherche sur l’entreprise cible, rédaction IA calibrée sur **1 page A4**, édition libre, rendu PDF signé (`pdfkit`) et pièce jointe automatique dans le Mailer.
- **Mailer SMTP + Synchro IMAP** : templates par secteur avec variables dynamiques, aperçu live, **visionneuse Dry-Run**, pauses anti-spam, quota journalier, **heures ouvrées / envoi différé**, relances J+7 dans le même fil, **détection automatique des réponses & bounces par IMAP** (`imapflow`).
- **CRM PostgreSQL, Blacklist, Import CSV & Suivi Kanban** : pagination SQL serveur (`25/50/100`), index trigrammes `pg_trgm`, édition inline, fiche Drawer complète, **Blacklist persistante** (SIREN / domaine / email), **Import CSV**, et onglet **Suivi & Stats** (entonnoir, conversion par secteur/template/source et **Kanban** interactif).

## Démarrage rapide

Prérequis : **Node.js ≥ 20** et **PostgreSQL** (ex. Postgres.app sur macOS, base `cv_sender`).

```bash
cp .env.example .env
# Renseigner DATABASE_URL dans .env (tout le reste est configurable dans l'onglet Configuration)

npm install
npm --prefix web install
npm run db:init
npm run dev
```

Ouvrez ensuite **http://localhost:5173** (l’API locale tourne sur `http://localhost:3001`).

## Configuration & Sécurité

- Toutes les clés API, réglages SMTP/IMAP et préférences locales sont gérés dans `.env` (modifiable à chaud depuis l’onglet **Configuration**).
- Les fichiers locaux (`data/attachments/`, `data/signatures/`, `data/cover-letters/`, `.env`) sont ignorés par Git (`.gitignore`).

## Qualité & Tests anti-régression

```bash
npm run test:all
```

Exécute la pyramide complète (aussi lancée automatiquement via GitHub Actions `.github/workflows/ci.yml`) :
1. `test:arch` — Garde d’architecture MVC/USV, règles SCSS et anti-fuite de secrets/CV
2. `test:sonar` — Analyse statique SonarJS (`eslint src web/src --max-warnings 0`)
3. `test:unit` — Tests unitaires backend (`node:test`)
4. `test:api` — Tests d’intégration API sur base PostgreSQL isolée (`cv_sender_test`)
5. `test:web` — Tests unitaires & composants frontend (Vitest + Testing Library)
6. `build:web` — Compilation stricte TypeScript + Vite
7. `test:e2e` — Tests navigateur E2E (Playwright)

Voir [AGENTS.md](AGENTS.md) pour la documentation détaillée de l’architecture.
