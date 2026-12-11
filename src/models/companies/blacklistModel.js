import { pool } from '../../db/pool.js';

export function normalizeBlacklistValue(type, rawValue) {
  const trimmed = String(rawValue || '').trim().toLowerCase();
  if (!trimmed) return '';
  if (type === 'siren') {
    return trimmed.replace(/\s+/g, '');
  }
  if (type === 'domain') {
    const withoutProto = trimmed.replace(/^https?:\/\//, '').replace(/^www\./, '');
    const slashIdx = withoutProto.indexOf('/');
    const host = slashIdx >= 0 ? withoutProto.slice(0, slashIdx) : withoutProto;
    const atIdx = host.lastIndexOf('@');
    return atIdx >= 0 ? host.slice(atIdx + 1) : host;
  }
  return trimmed;
}

export async function listBlacklist() {
  const res = await pool.query(`SELECT * FROM blacklist ORDER BY created_at DESC, id DESC`);
  return res.rows;
}

export async function addBlacklistEntry({ type, value, reason = '' }) {
  const allowedTypes = new Set(['siren', 'domain', 'email']);
  if (!allowedTypes.has(type)) {
    throw new Error('Type blacklist invalide (attendu : siren, domain ou email).');
  }
  const normalized = normalizeBlacklistValue(type, value);
  if (!normalized) {
    throw new Error('Valeur blacklist requise.');
  }

  const res = await pool.query(
    `INSERT INTO blacklist (type, value, reason)
     VALUES ($1, $2, $3)
     ON CONFLICT (type, value) DO UPDATE SET reason = COALESCE(NULLIF(EXCLUDED.reason, ''), blacklist.reason)
     RETURNING *`,
    [type, normalized, String(reason || '').trim()]
  );
  return res.rows[0];
}

export async function deleteBlacklistEntry(id) {
  const res = await pool.query(`DELETE FROM blacklist WHERE id = $1 RETURNING id`, [id]);
  return res.rowCount || 0;
}

export async function getBlacklistSets() {
  const rows = await listBlacklist();
  const sirens = new Set();
  const domains = new Set();
  const emails = new Set();

  for (const row of rows) {
    const val = String(row.value || '').toLowerCase();
    if (!val) continue;
    if (row.type === 'siren') sirens.add(val);
    else if (row.type === 'domain') domains.add(val);
    else if (row.type === 'email') emails.add(val);
  }
  return { sirens, domains, emails };
}

export function extractDomainFromCompany(company) {
  const email = String(company?.email || '').trim().toLowerCase();
  if (email.includes('@')) {
    return email.split('@')[1];
  }
  const site = String(company?.site_web || '').trim().toLowerCase();
  if (site) {
    return normalizeBlacklistValue('domain', site);
  }
  return '';
}

export function isCompanyBlacklisted(company, sets) {
  if (!company || !sets) return false;
  const siren = String(company.siren || '').toLowerCase();
  if (siren && sets.sirens.has(siren)) return true;

  const email = String(company.email || '').trim().toLowerCase();
  if (email && sets.emails.has(email)) return true;

  const domain = extractDomainFromCompany(company);
  if (domain && sets.domains.has(domain)) return true;

  return false;
}
