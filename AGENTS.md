# AGENTS.md — Architecture & Conventions (`cv-sender`)

Ce document définit les règles d’architecture strictes de **CV Sender** (backend Node.js/Express/PostgreSQL + frontend React/Vite/TypeScript). Toutes les évolutions doivent respecter les principes **SOLID**, **DRY** et les séparations de couches ci-dessous.

---

## 1. Backend (`src/`) — MVC par domaine

Le backend suit une architecture **MVC Express organisée par domaines explicites** :
- `companies` : base PostgreSQL des entreprises, collecte SIRENE/géo, France Travail (Offres + La Bonne Boîte v2), BODACC, BOAMP, La Bonne Alternance, import CSV, blacklist, timeline CRM, pagination/filtres SQL, export CSV/JSON, vérification MX en lot.
- `enrichment` : OSM Overpass, INPI RNE (dirigeants, capital & actes), DNS/Serper/Brave/Google Places/Hunter, crawl HTML (JSON-LD, sitemap, 11 ATS), fiabilité email (SMTP RCPT TO / Catch-All / Trust Grade), navigateur headless Chrome, extraction IA/LLM multi-providers en cascade.
- `mailer` : profil expéditeur, multi-personas, lettres de motivation PDF A4 + signature, audit délivrabilité (SPF/DMARC/DKIM, warm-up), templates multi-secteurs, transport Nodemailer, synchro IMAP, relances J+7/J+14, archive locale, brief entretien IA & export `.ics`.
- `system` : configuration globale, crédits API, édition `.env` à chaud, santé/migration DB, gestionnaire de jobs SSE.

### Arborescence obligatoire
```text
src/
├── app.js                         # Fabrique Express : middlewares, montage unique app.use('/api', routes), static web/dist, errorHandler
├── server.js                      # Point d'entrée minimal : dotenv, initDb(), app.listen()
├── db/
│   ├── pool.js                    # Pool pg + initDb() (migrations & seeds idempotents)
│   └── schema.sql                 # Schéma PostgreSQL + index de performance
├── data/                          # Référentiels statiques (effectifs, presets, naf.json) + index.js
├── middleware/                    # asyncHandler, HttpError, errorHandler + index.js
├── utils/                         # Fonctions pures (format, targeting, export, http, envManager) + index.js
├── models/
│   ├── index.js                   # Barrel centralisé (seul point d'import cross-couche)
│   ├── companies/                 # companyModel.js, searchRunModel.js, blacklistModel.js, activityModel.js
│   ├── mailer/                    # senderProfileModel.js, emailTemplateModel.js, emailLogModel.js, coverLetterModel.js, personaModel.js
│   └── system/                    # systemModel.js
├── services/
│   ├── index.js                   # Barrel centralisé
│   ├── companies/                 # companyService.js, geoService.js, entreprisesService.js, csvImportService.js, franceTravailService.js, laBonneBoiteService.js, bodaccService.js, boampService.js, lbaService.js
│   ├── enrichment/                # enricherService.js, inpiRneService.js, osmService.js, domainFinderService.js, websiteScraperService.js, browserScraperService.js, llmExtractorService.js, emailReliabilityService.js
│   ├── mailer/                    # mailerService.js, imapService.js, candidateProfileService.js, coverLetterService.js, deliverabilityService.js, personaService.js, batchAiService.js, icsService.js, interviewBriefService.js
│   └── system/                    # configService.js, jobService.js
├── controllers/
│   ├── index.js                   # Barrel centralisé
│   ├── companies/                 # companyController.js
│   ├── enrichment/                # enrichmentController.js
│   ├── mailer/                    # mailerController.js
│   └── system/                    # systemController.js
└── routes/
    ├── index.js                   # Routeur principal unique monté sur /api
    ├── companies/                 # companyRoutes.js, runRoutes.js, blacklistRoutes.js + index.js
    ├── enrichment/                # enrichmentRoutes.js + index.js
    ├── mailer/                    # mailerRoutes.js + index.js
    └── system/                    # systemRoutes.js + index.js
```

### Règles backend impératives
1. **Aucun fichier métier à la racine** de `models/`, `services/`, `controllers/` ou `routes/` (uniquement `index.js` + sous-dossiers de domaine).
2. **Contrôleurs fins** : lecture `req`, appel d’un service/modèle via les barrels (`../../services/index.js`, `../../models/index.js`), écriture `res`. Aucune logique métier ni SQL dans les contrôleurs.
3. **Modèles = persistance SQL pure** : aucune logique HTTP ni appel externe.
4. **Pagination & agrégations SQL côté serveur** :
   - Ne jamais charger toute la table `companies` ou `email_logs` pour un écran de liste.
   - Filtrage (`WHERE`), tri (`ORDER BY`), pagination (`LIMIT`/`OFFSET`), KPI (`COUNT(*) FILTER`) et facettes (`GROUP BY`) s’exécutent en PostgreSQL.
   - Les jointures `email_logs` sur la liste entreprises utilisent un `LEFT JOIN LATERAL` appliqué uniquement sur la page courante (CTE `paged`).
5. **Dépendances unidirectionnelles** : `data → utils → models → services → controllers → routes`. `utils` ne doit jamais importer `services` ou `models`.
6. **Aucune façade de compatibilité héritée** : supprimer les anciens fichiers plats lors d’un refactoring.

---

## 2. Frontend (`web/src/`) — Couches strictement unidirectionnelles

Le frontend React + Vite + TypeScript respecte une chaîne stricte à sens unique :

```text
API/services → utils/types → API/models → context → hooks → views/components → views/layouts
```

### Arborescence obligatoire
```text
web/src/
├── API/
│   ├── APICalls.ts                # Client HTTP centralisé (singleton)
│   ├── models/                    # Modèles de normalisation métier (Company, EmailTemplate, EmailLog) + index.ts
│   └── services/                  # Services singletons par domaine (Company, Enrichment, Mailer, Config, Job) + index.ts
├── utils/
│   ├── types/                     # Types TypeScript découpés par domaine (zéro `any`) + index.ts
│   ├── scripts/                   # Helpers purs (formatters, queryString, templateVariables) + index.ts
│   └── styles/                    # SCSS global : _variables.scss, _mixins.scss, global.scss, index.scss
├── context/
│   ├── uiContext/                 # Onglet actif, toasts, confirm dialog
│   ├── configContext/             # AppConfig, profil, quota journalier, pièces jointes
│   ├── jobsContext/               # Flux SSE des jobs (collecte, enrichissement, campagne)
│   ├── selectionContext/          # Sélection multi-pages des SIREN
│   └── index.ts                   # Barrel centralisé
├── hooks/
│   ├── createContextHook.ts       # Factory typée pour hooks de contexte
│   ├── useUi.ts / useConfig.ts / useJobs.ts / useSelection.ts
│   ├── useDebounce.ts / useDialogLifecycle.ts / useCompanyLogs.ts / useCompanyCoverLetter.ts / useCompanyCrm.ts
│   ├── useDeliverability.ts / usePersonas.ts / useBatchAiReview.ts / useAnalytics.ts
│   ├── useCompanies.ts / useMailer.ts / useHistory.ts / useConfigForm.ts
│   └── index.ts                   # Barrel centralisé
├── views/
│   ├── components/                # 1 dossier = 1 composant + index.ts, agrégé dans components/index.ts
│   │   ├── appSelect/             # Wrapper react-select (seul sélecteur autorisé)
│   │   ├── paginationBar/         # Barre de pagination réutilisable (25 / 50 / 100)
│   │   ├── topbar/ / toastContainer/ / confirmDialog/
│   │   ├── settingsPanel/         # Collecte SIRENE + France Travail + La Bonne Boîte + BODACC + BOAMP + LBA
│   │   ├── companiesPanel/        # Table + CompanyRow mémoïsé (React.memo)
│   │   ├── companyDrawer/         # Fiche entreprise, Timeline CRM, lettre PDF & Brief IA
│   │   ├── addCompanyModal/ / importCsvModal/ / enrichModal/ / dryRunModal/
│   │   ├── batchAiReviewModal/ / interviewBriefModal/ / sentEmailDetailModal/
│   │   ├── profileConfigCard/ / candidateKnowledgeCard/ / personasConfigCard/
│   │   ├── smtpConfigCard/ / deliverabilityCard/ / dataMaintenanceCard/
│   │   ├── envKeysConfigCard/     # Clés API (Serper, Hunter, Brave, Places, FT, LBA, INPI) & PostgreSQL (.env)
│   │   ├── llmConfigCard/         # Cascade LLM gratuit (8 providers)
│   │   ├── templateEditorCard/ / campaignControlCard/ / mailerQueueCard/
│   └── layouts/                   # 1 dossier = 1 vue/onglet + index.ts, agrégé dans layouts/index.ts
│       ├── collectLayout/
│       ├── mailerLayout/          # Chargé paresseusement via React.lazy
│       ├── historyLayout/         # Chargé paresseusement via React.lazy
│       ├── analyticsLayout/       # Suivi & Stats + Kanban (React.lazy)
│       └── configLayout/          # Chargé paresseusement via React.lazy
├── App.tsx                        # Composition des Providers + React.lazy / Suspense par onglet
└── main.tsx                       # Importe ./utils/styles/index.scss
```

### Règles frontend impératives
1. **`views` n’est pas une couche** : `src/views/` ne contient que `components/` et `layouts/`. Les dossiers `src/components/` ou `src/layouts/` à la racine sont interdits.
2. **Zéro logique métier dans les vues (`components/` & `layouts/`)** :
   - Aucun import direct de `API/services` dans `src/views/`.
   - Tous les appels API, états serveur, debounce et orchestrations vivent dans `hooks/` ou `context/`.
3. **Exports centralisés (`index.ts`)** : tous les imports inter-dossiers passent par les barrels (`../hooks`, `../../components`, `../../utils/types`, etc.).
4. **TypeScript strict — `any` strictement interdit** (`: any`, `as any`, `<any>`).
5. **Sélecteurs** : utiliser exclusivement `AppSelect` (`react-select`), jamais de `<select>` natif.
6. **SCSS modulaire (`sass-embedded`)** :
   - Globaux dans `web/src/utils/styles/` (`_variables.scss`, `_mixins.scss`, `global.scss`, `index.scss`).
   - **1 composant = 1 fichier `.scss` dédié** dans son dossier (et `.scss` par layout si nécessaire).
   - Imbrication max 3 niveaux, **zéro `&`** pour classes/BEM/modificateurs/pseudo-classes, **`@use` uniquement** (jamais `@import`).
7. **Performance & Pagination** :
   - Chargement paresseux par onglet : seul le layout actif requête sa page courante.
   - Pagination serveur par défaut à 25 éléments (`25 / 50 / 100`) sur Collecte & Base, File Mailer et Historique.
   - Recherche debouncée (`300 ms`) avec annulation `AbortController` des requêtes obsolètes.
   - Sélection globale sur résultats filtrés via l’endpoint léger `GET /api/companies/sirens`.
   - Lignes de tableau lourdes mémoïsées (`React.memo`).


---

## 3. Politique de tests & Anti-régression (obligatoire)

**Règle d’or : aucune nouvelle fonctionnalité ni correction de bug ne doit être livrée sans tests anti-régression.**

### Pyramide de tests & isolation
1. **Garde d’architecture & sécurité (`npm run test:arch`)** — [tests/architecture.test.js](tests/architecture.test.js) :
   - Vérifie automatiquement l’architecture MVC backend, les couches frontend, les règles SCSS, l’absence de secrets/CV suivis par Git et la synchro `.env.example`.
2. **Analyse statique SonarQube / SonarJS (`npm run test:sonar`)** — [eslint.config.mjs](eslint.config.mjs) + [sonar-project.properties](sonar-project.properties) :
   - Exécute les règles officielles SonarSource (`eslint-plugin-sonarjs`) sur `src/` et `web/src/` avec `--max-warnings 0` à chaque `npm test` (zéro erreur et zéro warning toléré).
3. **Intégration Continue GitHub Actions** — [.github/workflows/ci.yml](.github/workflows/ci.yml) :
   - Démarre un conteneur PostgreSQL 16 isolé + Playwright Chromium et exécute `npm run test:all` sur chaque push/PR vers `main`.
4. **Tests unitaires backend (`npm run test:unit`)** — `tests/unit/*.test.js` (`node:test`) :
   - Couvrent la logique métier pure : normalisation, scoring, ciblage NAF, scraping HTML/JSON-LD/ATS, matching OSM, boosters (France Travail, La Bonne Boîte v2, BODACC, BOAMP, LBA), INPI RNE, fiabilité SMTP, délivrabilité, catalogue LLM, rendu templates/variables et parsing des filtres.
5. **Tests d’intégration API (`npm run test:api`)** — `tests/integration/*.test.js` :
   - S’exécutent contre une base PostgreSQL **isolée** (`TEST_DATABASE_URL` ou dérivation `*_test` gérée par `tests/helpers/testDb.js`, ne touche jamais la base de production).
   - Valident pagination SQL, filtres, tri, facettes, sélection multi-pages `/sirens`, CRUD, exports, templates, aperçu, logs J+7/J+14, endpoints boosters/INPI et masquage `.env`.
6. **Tests unitaires frontend (`npm run test:web`)** — `web/src/**/__tests__/*.test.{ts,tsx}` (Vitest + Testing Library + jsdom) :
   - Couvrent `utils/scripts`, `API/models`, `hooks` et composants clés (`PaginationBar`, `CompaniesPanel`, etc.).
7. **Tests E2E navigateur réel (`npm run test:e2e`)** — `tests/e2e/*.spec.mjs` (Playwright sur Chrome/Chromium local) :
   - Démarrent le serveur Express réel sur le port `3105` branché sur `cv_sender_test` et vérifient les parcours utilisateurs critiques (navigation, pagination, recherche, ajout/édition/drawer/suppression, modale enrichissement, mailer/templates/preview, historique J+7, configuration).

### Checklist obligatoire pour toute nouvelle feature ou bugfix
- **Nouvelle règle métier backend / helper** → ajouter un test unitaire dans `tests/unit/`.
- **Nouvel endpoint ou filtre SQL** → ajouter un test d’intégration dans `tests/integration/api.test.js`.
- **Nouveau modèle, hook ou composant UI** → ajouter un test Vitest dans `__tests__/`.
- **Nouveau parcours utilisateur ou bug UI corrigé** → ajouter un scénario anti-régression dans `tests/e2e/`.
- **Avant tout commit** : exécuter `npm run test:all` (doit passer à 100 % avec 0 erreur TypeScript).
