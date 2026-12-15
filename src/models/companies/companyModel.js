import crypto from 'node:crypto';
import { pool } from '../../db/pool.js';
import { categorizeNaf } from '../../data/index.js';

const JOB_EMAIL_SQL_REGEX =
  '(recrut|talent|career|carriere|rh@|hr@|jobs?@|emploi|hiring|stage|alternance|people@|candidat)';

const SORT_COLUMN_MAP = {
  score: 'c.is_hiring_tech DESC, c.score {DIR}, c.distance_km ASC, c.nom_marque ASC',
  nom_marque: 'LOWER(c.nom_marque) {DIR}, c.score DESC',
  distance_km: 'c.distance_km {DIR}, c.score DESC',
  commune: 'LOWER(c.commune) {DIR}, c.distance_km ASC',
  email: "CASE WHEN c.email = '' THEN 1 ELSE 0 END ASC, LOWER(c.email) {DIR}",
  status: 'c.status {DIR}, c.score DESC',
  created_at: 'c.created_at {DIR}, c.score DESC',
};

function isJobEmailAddress(email) {
  return Boolean(email) && new RegExp(JOB_EMAIL_SQL_REGEX, 'i').test(email);
}

function mapDbRowToCompany(row) {
  return {
    ...row,
    distance_km: Number(row.distance_km || 0),
    score: Number(row.score || 0),
    sent_count: Number(row.sent_count || 0),
    email_duplicate_count: Number(row.email_duplicate_count || 0),
    has_cover_letter: Boolean(row.has_cover_letter),
    has_interview_brief: Boolean(row.interview_brief_json || row.has_interview_brief),
    interview_brief: row.interview_brief_json || null,
    job_offers: Array.isArray(row.job_offers_json) ? row.job_offers_json : [],
    next_followup_at: row.next_followup_at || null,
    icebreaker: row.icebreaker || '',
    all_emails: Array.isArray(row.all_emails) ? row.all_emails : [],
    detected_keywords: Array.isArray(row.detected_keywords) ? row.detected_keywords : [],
    is_hiring_tech: Boolean(row.is_hiring_tech),
    mx_valid: row.mx_valid === null || row.mx_valid === undefined ? null : Boolean(row.mx_valid),
    email_verification_status: row.email_verification_status || 'unknown',
    email_trust_score: Number(row.email_trust_score || 0),
    email_trust_grade: row.email_trust_grade || '',
    ats_provider: row.ats_provider || '',
  };
}

/**
 * Construit dynamiquement la clause SQL WHERE pour les filtres d'entreprises.
 */
function buildCompanyWhereClause(filters = {}) {
  const conditions = [];
  const params = [];

  if (filters.runId) {
    params.push(Number(filters.runId));
    conditions.push(`c.last_run_id = $${params.length}`);
  }

  if (Array.isArray(filters.sirens) && filters.sirens.length > 0) {
    params.push(filters.sirens);
    conditions.push(`c.siren = ANY($${params.length}::varchar[])`);
  }

  if (filters.sector && filters.sector !== 'all') {
    params.push(String(filters.sector));
    conditions.push(`c.secteur = $${params.length}`);
  }

  if (filters.status && filters.status !== 'all') {
    params.push(String(filters.status));
    conditions.push(`c.status = $${params.length}`);
  }

  if (filters.priority && ['A', 'B', 'C'].includes(String(filters.priority))) {
    params.push(String(filters.priority));
    conditions.push(`c.priorite = $${params.length}`);
  }

  if (filters.onlyWithEmail) {
    conditions.push(`c.email <> ''`);
  }

  if (filters.onlyJobEmail) {
    params.push(JOB_EMAIL_SQL_REGEX);
    conditions.push(`c.email ~* $${params.length}`);
  }

  if (filters.onlyHiringTech) {
    conditions.push(`c.is_hiring_tech = TRUE`);
  }

  if (filters.onlyUnenriched) {
    conditions.push(`c.enriched_at IS NULL`);
  }

  if (filters.onlyValidMx) {
    conditions.push(`c.mx_valid IS DISTINCT FROM FALSE`);
  }

  if (filters.onlyNotSent) {
    conditions.push(
      `NOT EXISTS (SELECT 1 FROM email_logs l WHERE l.company_siren = c.siren AND l.status = 'sent')`
    );
  }
  if (filters.excludeIgnored) {
    conditions.push(`c.status <> 'ignored'`);
  }
  if (filters.excludeBlacklisted) {
    conditions.push(
      `NOT EXISTS (
         SELECT 1 FROM blacklist b
         WHERE (b.type = 'siren' AND LOWER(b.value) = LOWER(c.siren))
            OR (b.type = 'email' AND c.email <> '' AND LOWER(b.value) = LOWER(c.email))
            OR (b.type = 'domain' AND c.email <> '' AND LOWER(SPLIT_PART(c.email, '@', 2)) = LOWER(b.value))
       )`
    );
  }

  if (filters.search && String(filters.search).trim()) {
    params.push(`%${String(filters.search).trim()}%`);
    const idx = params.length;
    conditions.push(
      `(c.nom_marque ILIKE $${idx}
        OR c.raison_sociale ILIKE $${idx}
        OR c.email ILIKE $${idx}
        OR c.commune ILIKE $${idx}
        OR c.code_postal ILIKE $${idx}
        OR c.activite ILIKE $${idx}
        OR c.code_naf ILIKE $${idx}
        OR c.dirigeant ILIKE $${idx}
        OR c.contact_name ILIKE $${idx}
        OR c.secteur ILIKE $${idx}
        OR c.notes ILIKE $${idx})`
    );
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  return { whereClause, params };
}

function buildOrderByClause(sortKey = 'score', sortDir = 'desc') {
  const safeDir = String(sortDir).toLowerCase() === 'asc' ? 'ASC' : 'DESC';
  const template = SORT_COLUMN_MAP[sortKey] || SORT_COLUMN_MAP.score;
  return `ORDER BY ${template.replace('{DIR}', safeDir)}`;
}

/**
 * Calcule les KPI agrégés directement en SQL (aucun chargement de lignes en mémoire).
 */
export async function getCompanyStatsSummary(runId = null) {
  const params = [JOB_EMAIL_SQL_REGEX];
  let whereClause = '';
  if (runId) {
    params.push(Number(runId));
    whereClause = `WHERE c.last_run_id = $2`;
  }

  const res = await pool.query(
    `SELECT
       COUNT(*)::int AS total,
       COUNT(*) FILTER (WHERE c.email <> '')::int AS emails,
       COUNT(*) FILTER (WHERE c.email <> '' AND c.email ~* $1)::int AS job_emails,
       COUNT(*) FILTER (WHERE c.telephone <> '')::int AS phones,
       COUNT(*) FILTER (WHERE c.site_web <> '')::int AS websites,
       COUNT(*) FILTER (WHERE c.page_recrutement <> '')::int AS job_pages,
       COUNT(*) FILTER (WHERE c.is_hiring_tech = TRUE)::int AS hiring_tech,
       COUNT(*) FILTER (WHERE c.priorite = 'A')::int AS priority_a,
       COUNT(*) FILTER (WHERE c.priorite = 'B')::int AS priority_b,
       COUNT(*) FILTER (WHERE c.status IN ('sent', 'replied', 'interview'))::int AS sent,
       COUNT(*) FILTER (WHERE c.status = 'to_contact')::int AS to_contact,
       COUNT(*) FILTER (WHERE c.enriched_at IS NULL)::int AS unenriched
     FROM companies c
     ${whereClause}`,
    params
  );

  const r = res.rows[0] || {};
  return {
    total: Number(r.total || 0),
    emails: Number(r.emails || 0),
    jobEmails: Number(r.job_emails || 0),
    phones: Number(r.phones || 0),
    websites: Number(r.websites || 0),
    jobPages: Number(r.job_pages || 0),
    hiringTech: Number(r.hiring_tech || 0),
    priorityA: Number(r.priority_a || 0),
    priorityB: Number(r.priority_b || 0),
    sent: Number(r.sent || 0),
    toContact: Number(r.to_contact || 0),
    unenriched: Number(r.unenriched || 0),
  };
}

/**
 * Retourne les facettes secteurs (GROUP BY SQL) pour les menus déroulants de filtre.
 */
export async function getCompanySectorFacets(runId = null, onlyWithEmail = false) {
  const conditions = [];
  const params = [];

  if (runId) {
    params.push(Number(runId));
    conditions.push(`last_run_id = $${params.length}`);
  }
  if (onlyWithEmail) {
    conditions.push(`email <> ''`);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const res = await pool.query(
    `SELECT secteur AS name, COUNT(*)::int AS count
     FROM companies
     ${whereClause}
     GROUP BY secteur
     ORDER BY count DESC, secteur ASC`,
    params
  );
  return res.rows.map((r) => ({ name: r.name, count: Number(r.count || 0) }));
}

/**
 * Liste paginée côté serveur (LIMIT / OFFSET + filtres + tri + stats SQL + facettes).
 * Les agrégations email_logs ne sont calculées QUE sur les N lignes de la page courante.
 */
export async function findCompaniesPaginated(filters = {}) {
  const page = Math.max(1, Number(filters.page) || 1);
  const pageSize = Math.max(1, Math.min(200, Number(filters.pageSize) || 25));
  const offset = (page - 1) * pageSize;

  const { whereClause, params } = buildCompanyWhereClause(filters);
  const orderByClause = buildOrderByClause(filters.sortKey, filters.sortDir);

  const countSql = `SELECT COUNT(*)::int AS total FROM companies c ${whereClause}`;
  const dataParams = [...params, pageSize, offset];
  const limitIdx = params.length + 1;
  const offsetIdx = params.length + 2;

  const pageSql = `
    WITH paged AS (
      SELECT c.*
      FROM companies c
      ${whereClause}
      ${orderByClause}
      LIMIT $${limitIdx} OFFSET $${offsetIdx}
    )
    SELECT p.*,
           COALESCE(l.sent_count, 0)::int AS sent_count,
           l.last_sent_at,
           EXISTS (SELECT 1 FROM cover_letters cl WHERE cl.siren = p.siren) AS has_cover_letter,
           CASE
             WHEN p.email <> '' THEN (
               SELECT COUNT(*)::int FROM companies c2
               WHERE c2.email <> '' AND LOWER(c2.email) = LOWER(p.email) AND c2.status <> 'ignored'
             )
             ELSE 0
           END AS email_duplicate_count
    FROM paged p
    LEFT JOIN LATERAL (
      SELECT COUNT(*)::int AS sent_count, MAX(sent_at) AS last_sent_at
      FROM email_logs
      WHERE company_siren = p.siren AND status = 'sent'
    ) l ON TRUE
  `;

  const [countRes, pageRes, stats, sectors] = await Promise.all([
    pool.query(countSql, params),
    pool.query(pageSql, dataParams),
    getCompanyStatsSummary(filters.runId || null),
    getCompanySectorFacets(filters.runId || null, Boolean(filters.facetsOnlyWithEmail)),
  ]);

  const total = Number(countRes.rows[0]?.total || 0);
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return {
    items: pageRes.rows.map(mapDbRowToCompany),
    pagination: {
      page: Math.min(page, totalPages),
      pageSize,
      total,
      totalPages,
    },
    stats,
    facets: {
      sectors,
    },
  };
}

/**
 * Retourne uniquement les SIREN correspondant aux filtres (léger, pour "Tout sélectionner").
 */
export async function findCompanySirensByFilter(filters = {}, maxItems = 5000) {
  const { whereClause, params } = buildCompanyWhereClause(filters);
  const orderByClause = buildOrderByClause(filters.sortKey, filters.sortDir);
  const limitParamIdx = params.length + 1;

  const res = await pool.query(
    `SELECT c.siren, (c.email <> '') AS has_email, (c.enriched_at IS NULL) AS is_unenriched
     FROM companies c
     ${whereClause}
     ${orderByClause}
     LIMIT $${limitParamIdx}`,
    [...params, maxItems]
  );

  let withEmailCount = 0;
  let unenrichedCount = 0;
  const sirens = [];
  for (const r of res.rows) {
    sirens.push(r.siren);
    if (r.has_email) withEmailCount++;
    if (r.is_unenriched) unenrichedCount++;
  }

  return {
    sirens,
    total: sirens.length,
    withEmailCount,
    unenrichedCount,
  };
}

/**
 * Charge une sélection explicite d'entreprises (utilisé pour enrichissement, mailer, export).
 */
export async function listCompanySirensByRunId(runId) {
  const res = await pool.query(
    `SELECT siren
     FROM companies
     WHERE last_run_id = $1
     ORDER BY is_hiring_tech DESC, score DESC, distance_km ASC, nom_marque ASC`,
    [Number(runId)]
  );
  return res.rows.map((r) => r.siren);
}

export async function listCompanies({ runId = null, sirens = null } = {}) {
  const { whereClause, params } = buildCompanyWhereClause({ runId, sirens });
  const sql = `
    SELECT c.*,
           COALESCE(l.sent_count, 0)::int AS sent_count,
           l.last_sent_at
    FROM companies c
    LEFT JOIN LATERAL (
      SELECT COUNT(*)::int AS sent_count, MAX(sent_at) AS last_sent_at
      FROM email_logs
      WHERE company_siren = c.siren AND status = 'sent'
    ) l ON TRUE
    ${whereClause}
    ORDER BY c.is_hiring_tech DESC, c.score DESC, c.distance_km ASC, c.nom_marque ASC
  `;
  const res = await pool.query(sql, params);
  return res.rows.map(mapDbRowToCompany);
}

const UPSERT_BATCH_SIZE = 100;
const UPSERT_COLUMNS_COUNT = 42;

function resolveAllEmails(e) {
  if (Array.isArray(e.all_emails)) {
    return [...new Set([e.email, ...e.all_emails].filter(Boolean))];
  }
  return e.email ? [e.email] : [];
}

function buildUpsertRowValues(e, runId, overwriteContacts) {
  const allEmails = resolveAllEmails(e);
  const detectedKeywords = Array.isArray(e.detected_keywords) ? e.detected_keywords : [];
  const wasEnriched = Boolean(overwriteContacts || e.enriched_at);

  return [
    e.siren,
    e.siret || '',
    e.raison_sociale || '',
    e.nom_commercial || '',
    e.nom_marque || e.raison_sociale || '',
    e.dirigeant || '',
    e.contact_name || '',
    e.poste || '',
    e.code_naf || '',
    e.activite || '',
    e.secteur_id || 'autre',
    e.secteur || 'Autre activité',
    Number(e.score) || 0,
    e.priorite || 'C',
    e.email || '',
    JSON.stringify(allEmails),
    typeof e.mx_valid === 'boolean' ? e.mx_valid : null,
    e.telephone || '',
    e.site_web || '',
    e.page_recrutement || '',
    e.linkedin_url || '',
    JSON.stringify(detectedKeywords),
    Boolean(e.is_hiring_tech),
    e.adresse_postale || '',
    e.code_postal || '',
    e.commune || '',
    e.effectif || '',
    e.tranche_effectif_code || 'NN',
    e.categorie_entreprise || '',
    e.date_creation || '',
    e.est_siege_dans_rayon || 'non',
    Number(e.distance_km) || 0,
    Number.isFinite(Number(e.latitude)) ? Number(e.latitude) : null,
    Number.isFinite(Number(e.longitude)) ? Number(e.longitude) : null,
    e.opposition_prospection || 'non',
    e.source_contact || '',
    runId,
    wasEnriched ? new Date() : null,
    e.email_verification_status || 'unknown',
    Number(e.email_trust_score) || 0,
    e.email_trust_grade || '',
    e.ats_provider || '',
  ];
}

function buildBatchUpsertSql(rowCount, overwriteParamIndex) {
  const valueTuples = [];
  for (let row = 0; row < rowCount; row++) {
    const base = row * UPSERT_COLUMNS_COUNT + 1;
    const placeholders = Array.from({ length: UPSERT_COLUMNS_COUNT }, (_, col) => `$${base + col}`);
    valueTuples.push(`(${placeholders.join(', ')})`);
  }

  return `
    INSERT INTO companies (
      siren, siret, raison_sociale, nom_commercial, nom_marque,
      dirigeant, contact_name, poste, code_naf, activite,
      secteur_id, secteur, score, priorite, email,
      all_emails, mx_valid, telephone, site_web, page_recrutement,
      linkedin_url, detected_keywords, is_hiring_tech,
      adresse_postale, code_postal, commune, effectif, tranche_effectif_code,
      categorie_entreprise, date_creation, est_siege_dans_rayon, distance_km,
      latitude, longitude, opposition_prospection, source_contact,
      last_run_id, enriched_at,
      email_verification_status, email_trust_score, email_trust_grade, ats_provider
    ) VALUES ${valueTuples.join(',\n')}
    ON CONFLICT (siren) DO UPDATE SET
      siret = COALESCE(NULLIF(EXCLUDED.siret, ''), companies.siret),
      raison_sociale = COALESCE(NULLIF(EXCLUDED.raison_sociale, ''), companies.raison_sociale),
      nom_commercial = COALESCE(NULLIF(EXCLUDED.nom_commercial, ''), companies.nom_commercial),
      nom_marque = COALESCE(NULLIF(companies.nom_marque, ''), EXCLUDED.nom_marque),
      dirigeant = COALESCE(NULLIF(EXCLUDED.dirigeant, ''), companies.dirigeant),
      contact_name = CASE
        WHEN $${overwriteParamIndex} THEN EXCLUDED.contact_name
        ELSE COALESCE(NULLIF(companies.contact_name, ''), EXCLUDED.contact_name)
      END,
      poste = COALESCE(NULLIF(companies.poste, ''), EXCLUDED.poste),
      code_naf = COALESCE(NULLIF(EXCLUDED.code_naf, ''), companies.code_naf),
      activite = COALESCE(NULLIF(EXCLUDED.activite, ''), companies.activite),
      secteur_id = EXCLUDED.secteur_id,
      secteur = EXCLUDED.secteur,
      score = GREATEST(companies.score, EXCLUDED.score),
      priorite = CASE
        WHEN EXCLUDED.score >= companies.score THEN EXCLUDED.priorite
        ELSE companies.priorite
      END,
      email = CASE
        WHEN $${overwriteParamIndex} AND EXCLUDED.email <> '' THEN EXCLUDED.email
        ELSE COALESCE(NULLIF(companies.email, ''), EXCLUDED.email)
      END,
      all_emails = CASE
        WHEN jsonb_array_length(EXCLUDED.all_emails) > 0 THEN EXCLUDED.all_emails
        ELSE companies.all_emails
      END,
      mx_valid = COALESCE(EXCLUDED.mx_valid, companies.mx_valid),
      telephone = CASE
        WHEN $${overwriteParamIndex} AND EXCLUDED.telephone <> '' THEN EXCLUDED.telephone
        ELSE COALESCE(NULLIF(companies.telephone, ''), EXCLUDED.telephone)
      END,
      site_web = CASE
        WHEN $${overwriteParamIndex} AND EXCLUDED.site_web <> '' THEN EXCLUDED.site_web
        ELSE COALESCE(NULLIF(companies.site_web, ''), EXCLUDED.site_web)
      END,
      page_recrutement = CASE
        WHEN $${overwriteParamIndex} AND EXCLUDED.page_recrutement <> '' THEN EXCLUDED.page_recrutement
        ELSE COALESCE(NULLIF(companies.page_recrutement, ''), EXCLUDED.page_recrutement)
      END,
      linkedin_url = CASE
        WHEN $${overwriteParamIndex} AND EXCLUDED.linkedin_url <> '' THEN EXCLUDED.linkedin_url
        ELSE COALESCE(NULLIF(companies.linkedin_url, ''), EXCLUDED.linkedin_url)
      END,
      detected_keywords = CASE
        WHEN jsonb_array_length(EXCLUDED.detected_keywords) > 0 THEN EXCLUDED.detected_keywords
        ELSE companies.detected_keywords
      END,
      is_hiring_tech = companies.is_hiring_tech OR EXCLUDED.is_hiring_tech,
      adresse_postale = COALESCE(NULLIF(EXCLUDED.adresse_postale, ''), companies.adresse_postale),
      code_postal = COALESCE(NULLIF(EXCLUDED.code_postal, ''), companies.code_postal),
      commune = COALESCE(NULLIF(EXCLUDED.commune, ''), companies.commune),
      effectif = COALESCE(NULLIF(EXCLUDED.effectif, ''), companies.effectif),
      tranche_effectif_code = COALESCE(NULLIF(EXCLUDED.tranche_effectif_code, ''), companies.tranche_effectif_code),
      categorie_entreprise = COALESCE(NULLIF(EXCLUDED.categorie_entreprise, ''), companies.categorie_entreprise),
      date_creation = COALESCE(NULLIF(EXCLUDED.date_creation, ''), companies.date_creation),
      est_siege_dans_rayon = EXCLUDED.est_siege_dans_rayon,
      distance_km = EXCLUDED.distance_km,
      latitude = COALESCE(EXCLUDED.latitude, companies.latitude),
      longitude = COALESCE(EXCLUDED.longitude, companies.longitude),
      opposition_prospection = EXCLUDED.opposition_prospection,
      source_contact = CASE
        WHEN EXCLUDED.source_contact <> '' THEN EXCLUDED.source_contact
        ELSE companies.source_contact
      END,
      last_run_id = COALESCE(EXCLUDED.last_run_id, companies.last_run_id),
      enriched_at = COALESCE(EXCLUDED.enriched_at, companies.enriched_at),
      email_verification_status = CASE
        WHEN EXCLUDED.email_verification_status <> 'unknown' THEN EXCLUDED.email_verification_status
        ELSE companies.email_verification_status
      END,
      email_trust_score = CASE
        WHEN EXCLUDED.email_trust_score > 0 THEN EXCLUDED.email_trust_score
        ELSE companies.email_trust_score
      END,
      email_trust_grade = CASE
        WHEN EXCLUDED.email_trust_grade <> '' THEN EXCLUDED.email_trust_grade
        ELSE companies.email_trust_grade
      END,
      ats_provider = COALESCE(NULLIF(EXCLUDED.ats_provider, ''), companies.ats_provider),
      updated_at = NOW()
  `;
}

/**
 * Upsert un lot d'entreprises par batches SQL multi-lignes (200 lignes/requête)
 * tout en préservant les données manuelles / enrichies existantes.
 */
export async function upsertCompanies(entreprises, runId = null, overwriteContacts = false) {
  if (!Array.isArray(entreprises) || entreprises.length === 0) return;

  // Dédupliquer par SIREN au sein du lot pour éviter l'erreur PG "cannot affect row a second time"
  const dedupedBySiren = new Map();
  for (const e of entreprises) {
    if (e?.siren) dedupedBySiren.set(e.siren, e);
  }
  const uniqueRows = [...dedupedBySiren.values()];
  if (uniqueRows.length === 0) return;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    for (let i = 0; i < uniqueRows.length; i += UPSERT_BATCH_SIZE) {
      const chunk = uniqueRows.slice(i, i + UPSERT_BATCH_SIZE);
      const params = [];
      for (const e of chunk) {
        params.push(...buildUpsertRowValues(e, runId, overwriteContacts));
      }
      params.push(Boolean(overwriteContacts));
      const sql = buildBatchUpsertSql(chunk.length, params.length);
      await client.query(sql, params);
    }

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function createManualCompany(data) {
  const siren = `MAN-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const nomMarque = String(data.nom_marque || data.raison_sociale || '').trim();
  if (!nomMarque) throw new Error('Le nom de l’entreprise est obligatoire.');

  const email = String(data.email || '').trim().toLowerCase();
  const sectorId = data.secteur_id || (data.code_naf ? categorizeNaf(data.code_naf).id : 'tech');
  const sectorLabel = data.secteur || (data.code_naf ? categorizeNaf(data.code_naf).label : 'Tech & Logiciel');
  let score = 40;
  if (email) {
    score = isJobEmailAddress(email) ? 85 : 65;
  }
  const priorite = email ? 'A' : 'B';

  const res = await pool.query(
    `INSERT INTO companies (
       siren, raison_sociale, nom_marque, contact_name, poste,
       secteur_id, secteur, activite, email, all_emails,
       telephone, site_web, page_recrutement, linkedin_url,
       code_postal, commune, effectif, score, priorite,
       status, notes, source_contact, enriched_at
     ) VALUES (
       $1, $2, $3, $4, $5,
       $6, $7, $8, $9, $10,
       $11, $12, $13, $14,
       $15, $16, $17, $18, $19,
       $20, $21, 'manuel', NOW()
     )
     RETURNING *`,
    [
      siren,
      nomMarque,
      nomMarque,
      (data.contact_name || '').trim(),
      (data.poste || '').trim(),
      sectorId,
      sectorLabel,
      (data.activite || sectorLabel).trim(),
      email,
      JSON.stringify(email ? [email] : []),
      (data.telephone || '').trim(),
      (data.site_web || '').trim(),
      (data.page_recrutement || '').trim(),
      (data.linkedin_url || '').trim(),
      (data.code_postal || '').trim(),
      (data.commune || '').trim().toUpperCase(),
      (data.effectif || 'Non renseigné').trim(),
      score,
      priorite,
      data.status || 'to_contact',
      (data.notes || '').trim(),
    ]
  );

  return mapDbRowToCompany(res.rows[0]);
}

export async function updateCompanyFields(siren, patch) {
  const allowed = [
    'nom_marque',
    'email',
    'mx_valid',
    'contact_name',
    'poste',
    'status',
    'notes',
    'icebreaker',
    'telephone',
    'site_web',
    'page_recrutement',
    'linkedin_url',
    'next_followup_at',
    'email_verification_status',
    'email_trust_score',
    'email_trust_grade',
    'ats_provider',
  ];
  const sets = [];
  const params = [siren];

  for (const key of allowed) {
    if (patch[key] !== undefined) {
      params.push(patch[key]);
      sets.push(`${key} = $${params.length}`);
    }
  }
  if (patch.email !== undefined && patch.mx_valid === undefined) {
    sets.push('mx_valid = NULL');
  }
  if (sets.length === 0) return null;

  sets.push('updated_at = NOW()');
  const res = await pool.query(
    `UPDATE companies SET ${sets.join(', ')} WHERE siren = $1 RETURNING *`,
    params
  );
  return res.rows[0] ? mapDbRowToCompany(res.rows[0]) : null;
}

export async function bulkUpdateCompanyStatus(sirens, status) {
  if (!Array.isArray(sirens) || sirens.length === 0) return 0;
  const res = await pool.query(
    `UPDATE companies SET status = $2, updated_at = NOW() WHERE siren = ANY($1::varchar[])`,
    [sirens, status]
  );
  return res.rowCount || 0;
}

export async function deleteCompanies(sirens) {
  if (!Array.isArray(sirens) || sirens.length === 0) return 0;
  const res = await pool.query(`DELETE FROM companies WHERE siren = ANY($1::varchar[])`, [sirens]);
  return res.rowCount || 0;
}

export async function deleteCompaniesWithoutEmail() {
  const res = await pool.query(`DELETE FROM companies WHERE BTRIM(email) = ''`);
  return res.rowCount || 0;
}

export async function getCompanyBySiren(siren) {
  const res = await pool.query(`SELECT * FROM companies WHERE siren = $1 LIMIT 1`, [siren]);
  return res.rows[0] ? mapDbRowToCompany(res.rows[0]) : null;
}

export async function saveCompanyInterviewBrief(siren, brief) {
  const res = await pool.query(
    `UPDATE companies
     SET interview_brief_json = $2, updated_at = NOW()
     WHERE siren = $1
     RETURNING *`,
    [siren, brief ? JSON.stringify(brief) : null]
  );
  return res.rows[0] ? mapDbRowToCompany(res.rows[0]) : null;
}

export async function attachJobOffersToCompany(siren, offers, { boostScore = 25, suggestedPoste = '' } = {}) {
  const existing = await getCompanyBySiren(siren);
  if (!existing) return null;
  const currentOffers = Array.isArray(existing.job_offers) ? existing.job_offers : [];
  const seenIds = new Set(currentOffers.map((o) => String(o.id || o.title)));
  const merged = [...currentOffers];
  for (const offer of offers) {
    const key = String(offer.id || offer.title);
    if (!seenIds.has(key)) {
      seenIds.add(key);
      merged.unshift(offer);
    }
  }
  const nextScore = Math.min(100, Math.max(Number(existing.score || 0), Number(existing.score || 0) + boostScore));
  let nextPriority = existing.priorite || 'C';
  if (nextScore >= 70) nextPriority = 'A';
  else if (nextScore >= 45) nextPriority = 'B';

  const res = await pool.query(
    `UPDATE companies
     SET job_offers_json = $2,
         is_hiring_tech = TRUE,
         score = $3,
         priorite = $4,
         poste = COALESCE(NULLIF(poste, ''), $5),
         updated_at = NOW()
     WHERE siren = $1
     RETURNING *`,
    [siren, JSON.stringify(merged.slice(0, 15)), nextScore, nextPriority, String(suggestedPoste || '').trim()]
  );
  return res.rows[0] ? mapDbRowToCompany(res.rows[0]) : null;
}

/**
 * Tableau de bord Analytics : entonnoir, taux de conversion par secteur/template/source et colonnes Kanban.
 */
export async function getAnalyticsDashboardData() {
  const [funnelRes, bySectorRes, byTemplateRes, bySourceRes, kanbanRes] = await Promise.all([
    pool.query(`
      SELECT
        COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE email <> '')::int AS with_email,
        COUNT(*) FILTER (WHERE enriched_at IS NOT NULL)::int AS enriched,
        COUNT(*) FILTER (WHERE status = 'to_contact')::int AS to_contact,
        COUNT(*) FILTER (WHERE status IN ('sent', 'replied', 'interview'))::int AS contacted,
        COUNT(*) FILTER (WHERE status = 'sent')::int AS sent,
        COUNT(*) FILTER (WHERE status = 'replied')::int AS replied,
        COUNT(*) FILTER (WHERE status = 'interview')::int AS interview,
        COUNT(*) FILTER (WHERE status = 'ignored')::int AS ignored,
        (SELECT COUNT(*)::int FROM cover_letters) AS cover_letters_count,
        (SELECT COUNT(*)::int FROM blacklist) AS blacklist_count
      FROM companies
    `),
    pool.query(`
      SELECT
        secteur,
        COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE email <> '')::int AS with_email,
        COUNT(*) FILTER (WHERE status IN ('sent', 'replied', 'interview'))::int AS contacted,
        COUNT(*) FILTER (WHERE status IN ('replied', 'interview'))::int AS positive
      FROM companies
      GROUP BY secteur
      ORDER BY contacted DESC, total DESC
      LIMIT 12
    `),
    pool.query(`
      SELECT
        COALESCE(NULLIF(l.template_name, ''), 'Par défaut') AS template_name,
        COUNT(*) FILTER (WHERE l.status = 'sent')::int AS sent,
        COUNT(*) FILTER (WHERE l.status = 'failed')::int AS failed,
        COUNT(DISTINCT l.company_siren) FILTER (WHERE c.status IN ('replied', 'interview'))::int AS positive
      FROM email_logs l
      LEFT JOIN companies c ON c.siren = l.company_siren
      GROUP BY COALESCE(NULLIF(l.template_name, ''), 'Par défaut')
      ORDER BY sent DESC
      LIMIT 10
    `),
    pool.query(`
      SELECT
        src AS source,
        COUNT(*)::int AS count
      FROM (
        SELECT UNNEST(STRING_TO_ARRAY(source_contact, '+')) AS src
        FROM companies
        WHERE email <> '' AND source_contact <> ''
      ) s
      WHERE src <> ''
      GROUP BY src
      ORDER BY count DESC
      LIMIT 10
    `),
    pool.query(`
      SELECT * FROM (
        SELECT
          c.siren, c.nom_marque, c.raison_sociale, c.email, c.contact_name, c.secteur,
          c.commune, c.score, c.priorite, c.status, c.poste, c.updated_at, c.next_followup_at,
          (c.interview_brief_json IS NOT NULL) AS has_interview_brief,
          EXISTS (SELECT 1 FROM cover_letters cl WHERE cl.siren = c.siren) AS has_cover_letter,
          ROW_NUMBER() OVER (PARTITION BY c.status ORDER BY c.updated_at DESC, c.score DESC) AS rn
        FROM companies c
        WHERE c.status IN ('to_contact', 'sent', 'replied', 'interview')
      ) ranked
      WHERE rn <= 30
      ORDER BY status, rn
    `),
  ]);

  const f = funnelRes.rows[0] || {};
  const kanban = {
    to_contact: [],
    sent: [],
    replied: [],
    interview: [],
  };
  for (const row of kanbanRes.rows) {
    if (kanban[row.status]) {
      kanban[row.status].push({
        siren: row.siren,
        nom_marque: row.nom_marque || row.raison_sociale,
        email: row.email || '',
        contact_name: row.contact_name || '',
        secteur: row.secteur || '',
        commune: row.commune || '',
        score: Number(row.score || 0),
        priorite: row.priorite || 'C',
        status: row.status,
        poste: row.poste || '',
        has_cover_letter: Boolean(row.has_cover_letter),
        has_interview_brief: Boolean(row.has_interview_brief),
        next_followup_at: row.next_followup_at || null,
        updated_at: row.updated_at,
      });
    }
  }

  return {
    funnel: {
      total: Number(f.total || 0),
      withEmail: Number(f.with_email || 0),
      enriched: Number(f.enriched || 0),
      toContact: Number(f.to_contact || 0),
      contacted: Number(f.contacted || 0),
      sent: Number(f.sent || 0),
      replied: Number(f.replied || 0),
      interview: Number(f.interview || 0),
      ignored: Number(f.ignored || 0),
      coverLettersCount: Number(f.cover_letters_count || 0),
      blacklistCount: Number(f.blacklist_count || 0),
    },
    bySector: bySectorRes.rows.map((r) => ({
      secteur: r.secteur,
      total: Number(r.total || 0),
      withEmail: Number(r.with_email || 0),
      contacted: Number(r.contacted || 0),
      positive: Number(r.positive || 0),
    })),
    byTemplate: byTemplateRes.rows.map((r) => ({
      templateName: r.template_name,
      sent: Number(r.sent || 0),
      failed: Number(r.failed || 0),
      positive: Number(r.positive || 0),
    })),
    bySource: bySourceRes.rows.map((r) => ({
      source: r.source,
      count: Number(r.count || 0),
    })),
    kanban,
  };
}
