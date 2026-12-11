CREATE TABLE IF NOT EXISTS search_runs (
  id SERIAL PRIMARY KEY,
  code_postal VARCHAR(10) NOT NULL,
  commune_origine TEXT NOT NULL DEFAULT '',
  rayon_km NUMERIC(6, 2) NOT NULL DEFAULT 50,
  preset VARCHAR(64) NOT NULL DEFAULT 'custom',
  filters_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  origin_json JSONB,
  total_found INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS companies (
  siren VARCHAR(32) PRIMARY KEY,
  siret VARCHAR(20) NOT NULL DEFAULT '',
  raison_sociale TEXT NOT NULL DEFAULT '',
  nom_commercial TEXT NOT NULL DEFAULT '',
  nom_marque TEXT NOT NULL DEFAULT '',
  dirigeant TEXT NOT NULL DEFAULT '',
  contact_name TEXT NOT NULL DEFAULT '',
  poste TEXT NOT NULL DEFAULT '',
  code_naf VARCHAR(16) NOT NULL DEFAULT '',
  activite TEXT NOT NULL DEFAULT '',
  secteur_id VARCHAR(64) NOT NULL DEFAULT 'autre',
  secteur TEXT NOT NULL DEFAULT 'Autre activité',
  score INTEGER NOT NULL DEFAULT 0,
  priorite VARCHAR(4) NOT NULL DEFAULT 'C',
  email TEXT NOT NULL DEFAULT '',
  all_emails JSONB NOT NULL DEFAULT '[]'::jsonb,
  mx_valid BOOLEAN,
  telephone TEXT NOT NULL DEFAULT '',
  site_web TEXT NOT NULL DEFAULT '',
  page_recrutement TEXT NOT NULL DEFAULT '',
  linkedin_url TEXT NOT NULL DEFAULT '',
  detected_keywords JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_hiring_tech BOOLEAN NOT NULL DEFAULT FALSE,
  adresse_postale TEXT NOT NULL DEFAULT '',
  code_postal VARCHAR(10) NOT NULL DEFAULT '',
  commune TEXT NOT NULL DEFAULT '',
  effectif TEXT NOT NULL DEFAULT '',
  tranche_effectif_code VARCHAR(8) NOT NULL DEFAULT 'NN',
  categorie_entreprise VARCHAR(16) NOT NULL DEFAULT '',
  date_creation VARCHAR(32) NOT NULL DEFAULT '',
  est_siege_dans_rayon VARCHAR(8) NOT NULL DEFAULT 'non',
  distance_km NUMERIC(8, 2) NOT NULL DEFAULT 0,
  latitude DOUBLE PRECISION,
  longitude DOUBLE PRECISION,
  opposition_prospection VARCHAR(8) NOT NULL DEFAULT 'non',
  source_contact TEXT NOT NULL DEFAULT '',
  status VARCHAR(24) NOT NULL DEFAULT 'new',
  notes TEXT NOT NULL DEFAULT '',
  last_run_id INTEGER REFERENCES search_runs(id) ON DELETE SET NULL,
  enriched_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Migrations idempotentes pour les bases déjà existantes
ALTER TABLE companies ALTER COLUMN siren TYPE VARCHAR(32);
ALTER TABLE companies ADD COLUMN IF NOT EXISTS all_emails JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE companies ADD COLUMN IF NOT EXISTS mx_valid BOOLEAN;
ALTER TABLE companies ADD COLUMN IF NOT EXISTS linkedin_url TEXT NOT NULL DEFAULT '';
ALTER TABLE companies ADD COLUMN IF NOT EXISTS detected_keywords JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE companies ADD COLUMN IF NOT EXISTS is_hiring_tech BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE companies ADD COLUMN IF NOT EXISTS icebreaker TEXT NOT NULL DEFAULT '';
ALTER TABLE companies ADD COLUMN IF NOT EXISTS next_followup_at TIMESTAMPTZ;
ALTER TABLE companies ADD COLUMN IF NOT EXISTS interview_brief_json JSONB;
ALTER TABLE companies ADD COLUMN IF NOT EXISTS job_offers_json JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE companies ADD COLUMN IF NOT EXISTS email_verification_status VARCHAR(24) NOT NULL DEFAULT 'unknown';
ALTER TABLE companies ADD COLUMN IF NOT EXISTS email_trust_score INTEGER NOT NULL DEFAULT 0;
ALTER TABLE companies ADD COLUMN IF NOT EXISTS email_trust_grade VARCHAR(4) NOT NULL DEFAULT '';
ALTER TABLE companies ADD COLUMN IF NOT EXISTS ats_provider VARCHAR(48) NOT NULL DEFAULT '';

CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX IF NOT EXISTS idx_companies_status ON companies(status);
CREATE INDEX IF NOT EXISTS idx_companies_priorite_score ON companies(priorite, score DESC);
CREATE INDEX IF NOT EXISTS idx_companies_email ON companies((LOWER(email))) WHERE email <> '';
CREATE INDEX IF NOT EXISTS idx_companies_last_run ON companies(last_run_id);
CREATE INDEX IF NOT EXISTS idx_companies_hiring_tech ON companies(is_hiring_tech) WHERE is_hiring_tech = TRUE;
CREATE INDEX IF NOT EXISTS idx_companies_secteur ON companies(secteur);
CREATE INDEX IF NOT EXISTS idx_companies_enriched_at ON companies(enriched_at);
CREATE INDEX IF NOT EXISTS idx_companies_commune ON companies(commune);
CREATE INDEX IF NOT EXISTS idx_companies_sort_default ON companies(is_hiring_tech DESC, score DESC, distance_km ASC, nom_marque ASC);
CREATE INDEX IF NOT EXISTS idx_companies_nom_marque_trgm ON companies USING gin (nom_marque gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_companies_raison_sociale_trgm ON companies USING gin (raison_sociale gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_companies_email_trgm ON companies USING gin (email gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_companies_commune_trgm ON companies USING gin (commune gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_companies_activite_trgm ON companies USING gin (activite gin_trgm_ops);

CREATE TABLE IF NOT EXISTS sender_profile (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  first_name TEXT NOT NULL DEFAULT '',
  last_name TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  default_poste TEXT NOT NULL DEFAULT 'Développeur Full-Stack',
  subject TEXT NOT NULL DEFAULT 'Candidature {{poste}} - {{senderName}}',
  greeting_with_contact TEXT NOT NULL DEFAULT 'Bonjour {{contactName}},',
  default_greeting TEXT NOT NULL DEFAULT 'Madame, Monsieur,',
  message TEXT NOT NULL DEFAULT '',
  signature TEXT NOT NULL DEFAULT '',
  allow_no_attachments BOOLEAN NOT NULL DEFAULT FALSE,
  daily_limit INTEGER NOT NULL DEFAULT 35,
  stack_keywords TEXT NOT NULL DEFAULT 'react, typescript, node, javascript, full-stack, fullstack, développeur, front-end, back-end, next.js, vue, php, symfony, docker, logiciel',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE sender_profile ADD COLUMN IF NOT EXISTS daily_limit INTEGER NOT NULL DEFAULT 35;
ALTER TABLE sender_profile ADD COLUMN IF NOT EXISTS stack_keywords TEXT NOT NULL DEFAULT 'react, typescript, node, javascript, full-stack, fullstack, développeur, front-end, back-end, next.js, vue, php, symfony, docker, logiciel';
ALTER TABLE sender_profile ADD COLUMN IF NOT EXISTS phone TEXT NOT NULL DEFAULT '';
ALTER TABLE sender_profile ADD COLUMN IF NOT EXISTS address_line TEXT NOT NULL DEFAULT '';
ALTER TABLE sender_profile ADD COLUMN IF NOT EXISTS postal_code TEXT NOT NULL DEFAULT '';
ALTER TABLE sender_profile ADD COLUMN IF NOT EXISTS city TEXT NOT NULL DEFAULT '';
ALTER TABLE sender_profile ADD COLUMN IF NOT EXISTS linkedin_url TEXT NOT NULL DEFAULT '';
ALTER TABLE sender_profile ADD COLUMN IF NOT EXISTS cv_filename TEXT NOT NULL DEFAULT '';
ALTER TABLE sender_profile ADD COLUMN IF NOT EXISTS cv_parsed_json JSONB;
ALTER TABLE sender_profile ADD COLUMN IF NOT EXISTS linkedin_data_json JSONB;
ALTER TABLE sender_profile ADD COLUMN IF NOT EXISTS signature_filename TEXT NOT NULL DEFAULT '';
ALTER TABLE sender_profile ADD COLUMN IF NOT EXISTS warmup_enabled BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE sender_profile ADD COLUMN IF NOT EXISTS warmup_start_date DATE;
ALTER TABLE sender_profile ADD COLUMN IF NOT EXISTS active_persona_id INTEGER;

CREATE TABLE IF NOT EXISTS email_templates (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  sector_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  subject TEXT NOT NULL DEFAULT 'Candidature {{poste}} - {{senderName}}',
  greeting_with_contact TEXT NOT NULL DEFAULT 'Bonjour {{contactName}},',
  default_greeting TEXT NOT NULL DEFAULT 'Madame, Monsieur,',
  message TEXT NOT NULL DEFAULT '',
  signature TEXT NOT NULL DEFAULT '',
  attachments_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  is_followup BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS email_logs (
  id SERIAL PRIMARY KEY,
  company_siren VARCHAR(32) REFERENCES companies(siren) ON DELETE SET NULL,
  company_name TEXT NOT NULL DEFAULT '',
  recipient_email TEXT NOT NULL,
  subject TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '',
  attachments_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  status VARCHAR(16) NOT NULL DEFAULT 'sent',
  is_followup BOOLEAN NOT NULL DEFAULT FALSE,
  template_name TEXT NOT NULL DEFAULT '',
  message_id TEXT,
  error_code TEXT,
  error_message TEXT,
  sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE email_logs ALTER COLUMN company_siren TYPE VARCHAR(32);
ALTER TABLE email_logs ADD COLUMN IF NOT EXISTS is_followup BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE email_logs ADD COLUMN IF NOT EXISTS template_name TEXT NOT NULL DEFAULT '';
ALTER TABLE email_logs ADD COLUMN IF NOT EXISTS followup_step INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_email_logs_recipient ON email_logs((LOWER(recipient_email)));
CREATE INDEX IF NOT EXISTS idx_email_logs_siren ON email_logs(company_siren);
CREATE INDEX IF NOT EXISTS idx_email_logs_sent_at ON email_logs(sent_at DESC);
CREATE INDEX IF NOT EXISTS idx_email_logs_status_sent_at ON email_logs(status, sent_at DESC);

CREATE TABLE IF NOT EXISTS api_usage (
  id SERIAL PRIMARY KEY,
  provider VARCHAR(32) NOT NULL,
  calls INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_api_usage_provider ON api_usage(provider, created_at DESC);

CREATE TABLE IF NOT EXISTS blacklist (
  id SERIAL PRIMARY KEY,
  type VARCHAR(16) NOT NULL CHECK (type IN ('siren', 'domain', 'email')),
  value TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (type, value)
);

CREATE INDEX IF NOT EXISTS idx_blacklist_type_value ON blacklist(type, LOWER(value));

CREATE TABLE IF NOT EXISTS cover_letters (
  siren VARCHAR(32) PRIMARY KEY REFERENCES companies(siren) ON DELETE CASCADE,
  subject TEXT NOT NULL DEFAULT '',
  salutation TEXT NOT NULL DEFAULT 'Madame, Monsieur,',
  paragraphs_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  company_research TEXT NOT NULL DEFAULT '',
  pdf_filename TEXT NOT NULL DEFAULT '',
  generated_by TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS candidate_personas (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  default_poste TEXT NOT NULL DEFAULT '',
  cv_filename TEXT NOT NULL DEFAULT '',
  cv_parsed_json JSONB,
  stack_keywords TEXT NOT NULL DEFAULT '',
  default_template_id INTEGER REFERENCES email_templates(id) ON DELETE SET NULL,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS company_activities (
  id SERIAL PRIMARY KEY,
  company_siren VARCHAR(32) NOT NULL REFERENCES companies(siren) ON DELETE CASCADE,
  type VARCHAR(24) NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL DEFAULT '',
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_company_activities_siren ON company_activities(company_siren, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_companies_next_followup ON companies(next_followup_at) WHERE next_followup_at IS NOT NULL;
