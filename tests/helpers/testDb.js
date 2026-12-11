import 'dotenv/config';
import pg from 'pg';

const { Client } = pg;

function deriveTestDatabaseUrlFromMain(mainUrlStr) {
  try {
    const parsed = new URL(mainUrlStr);
    const currentDb = parsed.pathname.replace(/^\//, '');
    if (!currentDb) {
      parsed.pathname = '/cv_sender_test';
      return parsed.toString();
    }
    if (currentDb.endsWith('_test')) {
      return parsed.toString();
    }
    const baseName = currentDb.replace(/_(prod|dev|staging)$/i, '');
    parsed.pathname = `/${baseName}_test`;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function getTestDatabaseUrl() {
  if (process.env.TEST_DATABASE_URL?.trim()) {
    return process.env.TEST_DATABASE_URL.trim();
  }
  if (process.env.DATABASE_URL?.trim()) {
    const derived = deriveTestDatabaseUrlFromMain(process.env.DATABASE_URL.trim());
    if (derived) return derived;
  }
  const user = process.env.USER || 'postgres';
  return `postgres://${user}@localhost:5432/cv_sender_test`;
}

/**
 * S'assure que la base PostgreSQL isolée `*_test` existe et est joignable
 * (ne touche JAMAIS la base de production).
 * Si la base existe déjà (ex. serveur distant Raspberry Pi avec rôle dédié),
 * aucune connexion à `/postgres` n'est nécessaire.
 */
export async function ensureTestDatabaseExists() {
  const testUrl = new URL(getTestDatabaseUrl());
  const dbName = testUrl.pathname.replace(/^\//, '') || 'cv_sender_test';
  if (!dbName.endsWith('_test')) {
    throw new Error(`Sécurité : la base de test doit finir par "_test" (reçu : ${dbName}).`);
  }

  const directClient = new Client({ connectionString: testUrl.toString() });
  try {
    await directClient.connect();
    await directClient.query('SELECT 1');
    process.env.DATABASE_URL = testUrl.toString();
    return testUrl.toString();
  } catch (err) {
    if (err?.code !== '3D000') {
      throw err;
    }
  } finally {
    await directClient.end().catch(() => {});
  }

  const adminUrl = new URL(testUrl.toString());
  adminUrl.pathname = '/postgres';

  const client = new Client({ connectionString: adminUrl.toString() });
  await client.connect();
  try {
    const exists = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [dbName]);
    if (exists.rowCount === 0) {
      await client.query(`CREATE DATABASE "${dbName}"`);
    }
  } finally {
    await client.end();
  }

  process.env.DATABASE_URL = testUrl.toString();
  return testUrl.toString();
}

/**
 * Réinitialise les tables de `cv_sender_test` puis relance `initDb()` (seeds profil & templates).
 */
export async function resetTestDatabase() {
  await ensureTestDatabaseExists();
  const { pool, initDb } = await import('../../src/db/pool.js');
  await initDb();
  await pool.query(
    'TRUNCATE TABLE company_activities, candidate_personas, email_logs, cover_letters, blacklist, companies, search_runs, email_templates, sender_profile, api_usage RESTART IDENTITY CASCADE'
  );
  await initDb();
  await pool.query(
    `UPDATE sender_profile
     SET first_name = 'Alice', last_name = 'Martin', email = 'alice.martin@example.fr', default_poste = 'Développeur Full-Stack'
     WHERE id = 1`
  );
  return pool;
}

/**
 * Peuple `cv_sender_test` avec 35 entreprises réalistes multi-secteurs + logs d'emails (dont J+8).
 */
export async function seedTestFixtures(pool) {
  const { createSearchRun, upsertCompanies } = await import('../../src/models/index.js');

  const run = await createSearchRun({
    codePostal: '69001',
    communeOrigine: 'LYON',
    rayonKm: 30,
    preset: 'tech-agences',
    filters: { categories: ['tech', 'agences'] },
    origin: { lat: 45.764, lon: 4.8357 },
  });

  const companies = [];
  for (let i = 1; i <= 35; i++) {
    const isTech = i % 3 !== 0;
    const hasEmail = i <= 20;
    const isJob = i <= 8;
    const isHiring = i <= 6;
    const isEnriched = i <= 25;
    const priorite = i <= 10 ? 'A' : i <= 22 ? 'B' : 'C';
    const score = priorite === 'A' ? 95 - i : priorite === 'B' ? 65 - (i - 10) : 35 - (i - 22);
    const siren = String(900000000 + i);
    const slug = `entreprise-${String(i).padStart(2, '0')}`;

    companies.push({
      siren,
      siret: `${siren}00011`,
      raison_sociale: `SOCIETE ${slug.toUpperCase()} SAS`,
      nom_commercial: `Alpha ${String(i).padStart(2, '0')}`,
      nom_marque: `Alpha ${String(i).padStart(2, '0')}`,
      dirigeant: `Jean Dirigeant ${i}`,
      contact_name: isJob ? '' : `Claire Contact ${i}`,
      poste: i === 1 ? 'Lead TypeScript' : '',
      code_naf: isTech ? '62.01Z' : '73.11Z',
      activite: isTech ? '62.01Z - Programmation informatique' : '73.11Z - Activités des agences de publicité',
      secteur_id: isTech ? 'tech' : 'agences',
      secteur: isTech ? 'Tech & Logiciel' : 'Agence & Design',
      score,
      priorite,
      email: hasEmail ? (isJob ? `recrutement@${slug}.fr` : `contact@${slug}.fr`) : '',
      all_emails: hasEmail
        ? isJob
          ? [`recrutement@${slug}.fr`, `contact@${slug}.fr`]
          : [`contact@${slug}.fr`]
        : [],
      mx_valid: hasEmail ? (i === 19 ? false : true) : null,
      telephone: hasEmail ? `05 46 00 00 ${String(i).padStart(2, '0')}` : '',
      site_web: isEnriched ? `https://${slug}.fr` : '',
      page_recrutement: isHiring ? `https://${slug}.fr/recrutement` : '',
      linkedin_url: isHiring ? `https://www.linkedin.com/company/${slug}` : '',
      detected_keywords: isHiring ? ['react', 'typescript', 'node'] : [],
      is_hiring_tech: isHiring,
      adresse_postale: `${i} Rue de la République, 69001 LYON`,
      code_postal: i % 2 === 0 ? '69001' : '69100',
      commune: i % 2 === 0 ? 'LYON' : 'VILLEURBANNE',
      effectif: '20 à 49 salariés',
      tranche_effectif_code: '12',
      categorie_entreprise: 'PME',
      date_creation: '2018-01-15',
      est_siege_dans_rayon: 'oui',
      distance_km: Number((i * 0.7).toFixed(1)),
      latitude: 46.159,
      longitude: -1.152,
      opposition_prospection: 'non',
      source_contact: hasEmail ? 'site_web' : '',
      enriched_at: isEnriched ? new Date().toISOString() : null,
    });
  }

  await upsertCompanies(companies, run.id, false);

  // Marquer Alpha 01 comme envoyé il y a 9 jours (éligible relance J+7!)
  await pool.query(`UPDATE companies SET status = 'sent' WHERE siren = '900000001'`);
  await pool.query(
    `INSERT INTO email_logs (
       company_siren, company_name, recipient_email, subject, body,
       attachments_json, status, is_followup, template_name, message_id, sent_at
     ) VALUES
       ('900000001', 'Alpha 01', 'recrutement@entreprise-01.fr', 'Candidature Lead TypeScript', 'Bonjour...', '["CV.pdf"]'::jsonb, 'sent', FALSE, 'Tech, ESN & Éditeurs', '<msg-1@test>', NOW() - INTERVAL '9 days'),
       ('900000002', 'Alpha 02', 'recrutement@entreprise-02.fr', 'Candidature Full-Stack', 'Bonjour...', '[]'::jsonb, 'failed', FALSE, 'Tech, ESN & Éditeurs', NULL, NOW() - INTERVAL '1 day')`
  );

  return { runId: run.id, totalSeeded: companies.length };
}
