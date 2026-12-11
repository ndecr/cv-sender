import { pool } from '../../db/pool.js';

const ALLOWED_TYPES = new Set([
  'note',
  'call',
  'interview',
  'email_sent',
  'email_reply',
  'email_bounce',
  'status_change',
  'job_offer',
]);

function mapActivityRow(r) {
  return {
    id: r.id,
    companySiren: r.company_siren,
    type: r.type,
    title: r.title || '',
    content: r.content || '',
    metadata: r.metadata_json || {},
    createdAt: r.created_at,
  };
}

export async function listCompanyActivities(siren, limit = 60) {
  const safeLimit = Math.max(1, Math.min(200, Number(limit) || 60));
  const res = await pool.query(
    `SELECT * FROM company_activities
     WHERE company_siren = $1
     ORDER BY created_at DESC, id DESC
     LIMIT $2`,
    [siren, safeLimit]
  );
  return res.rows.map(mapActivityRow);
}

export async function insertCompanyActivity({
  companySiren,
  type = 'note',
  title = '',
  content = '',
  metadata = {},
}) {
  if (!companySiren) return null;
  const safeType = ALLOWED_TYPES.has(type) ? type : 'note';
  const res = await pool.query(
    `INSERT INTO company_activities (company_siren, type, title, content, metadata_json)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING *`,
    [
      String(companySiren).trim(),
      safeType,
      String(title || '').trim().slice(0, 240),
      String(content || '').trim().slice(0, 4000),
      JSON.stringify(metadata || {}),
    ]
  );
  return mapActivityRow(res.rows[0]);
}

export async function deleteCompanyActivity(id, siren = null) {
  const res = siren
    ? await pool.query(`DELETE FROM company_activities WHERE id = $1 AND company_siren = $2`, [id, siren])
    : await pool.query(`DELETE FROM company_activities WHERE id = $1`, [id]);
  return (res.rowCount || 0) > 0;
}
