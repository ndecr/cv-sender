import { pool } from '../../db/pool.js';

export async function getSentEmailsSet() {
  const res = await pool.query(
    `SELECT DISTINCT LOWER(recipient_email) AS email FROM email_logs WHERE status = 'sent'`
  );
  return new Set(res.rows.map((r) => r.email));
}

export async function getDailySentCount() {
  const res = await pool.query(
    `SELECT COUNT(*)::int AS cnt FROM email_logs WHERE status = 'sent' AND sent_at >= date_trunc('day', NOW())`
  );
  return res.rows[0]?.cnt || 0;
}

export async function getEmailLogsTotalCount() {
  const res = await pool.query(`SELECT COUNT(*)::int AS cnt FROM email_logs`);
  return Number(res.rows[0]?.cnt || 0);
}

export async function getLastSentLogForCompany(siren) {
  const res = await pool.query(
    `SELECT * FROM email_logs WHERE company_siren = $1 AND status = 'sent' ORDER BY sent_at DESC LIMIT 1`,
    [siren]
  );
  return res.rows[0] || null;
}

export async function insertEmailLog({
  companySiren,
  companyName,
  recipientEmail,
  subject,
  body,
  attachments,
  status,
  isFollowup = false,
  followupStep = 0,
  templateName = '',
  messageId = null,
  errorCode = null,
  errorMessage = null,
}) {
  const safeStep = Number(followupStep) || (isFollowup ? 1 : 0);
  const res = await pool.query(
    `INSERT INTO email_logs (
       company_siren, company_name, recipient_email, subject, body,
       attachments_json, status, is_followup, followup_step, template_name, message_id, error_code, error_message
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
     RETURNING *`,
    [
      companySiren || null,
      companyName || '',
      recipientEmail,
      subject || '',
      body || '',
      JSON.stringify(attachments || []),
      status,
      Boolean(isFollowup) || safeStep > 0,
      safeStep,
      templateName || '',
      messageId,
      errorCode,
      errorMessage,
    ]
  );

  if (status === 'sent' && companySiren) {
    await pool.query(
      `UPDATE companies
       SET status = CASE WHEN status IN ('new', 'to_contact') THEN 'sent' ELSE status END,
           updated_at = NOW()
       WHERE siren = $1`,
      [companySiren]
    );
  }

  return res.rows[0];
}

/**
 * Liste paginée côté serveur des logs d'emails + compteurs KPI + SIRENs éligibles relance J+7.
 */
export async function findEmailLogsPaginated({
  page = 1,
  pageSize = 25,
  search = '',
  statusFilter = 'all',
} = {}) {
  const safePage = Math.max(1, Number(page) || 1);
  const safePageSize = Math.max(1, Math.min(200, Number(pageSize) || 25));
  const offset = (safePage - 1) * safePageSize;

  const conditions = [];
  const params = [];

  if (statusFilter === 'sent') {
    conditions.push(`l.status = 'sent'`);
  } else if (statusFilter === 'failed') {
    conditions.push(`l.status = 'failed'`);
  } else if (statusFilter === 'followup_ready') {
    conditions.push(
      `l.status = 'sent'
       AND l.company_siren IS NOT NULL
       AND EXTRACT(EPOCH FROM (NOW() - l.sent_at)) / 86400.0 >= 7
       AND c.status = 'sent'`
    );
  } else if (statusFilter === 'followup_step2') {
    conditions.push(
      `l.status = 'sent'
       AND l.company_siren IS NOT NULL
       AND l.followup_step = 1
       AND EXTRACT(EPOCH FROM (NOW() - l.sent_at)) / 86400.0 >= 7
       AND c.status = 'sent'`
    );
  }

  if (search && String(search).trim()) {
    params.push(`%${String(search).trim()}%`);
    const idx = params.length;
    conditions.push(
      `(l.company_name ILIKE $${idx}
        OR l.recipient_email ILIKE $${idx}
        OR l.subject ILIKE $${idx}
        OR l.template_name ILIKE $${idx})`
    );
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const limitIdx = params.length + 1;
  const offsetIdx = params.length + 2;

  const countSql = `
    SELECT COUNT(*)::int AS total
    FROM email_logs l
    LEFT JOIN companies c ON c.siren = l.company_siren
    ${whereClause}
  `;

  const dataSql = `
    SELECT l.*,
           c.status AS company_status,
           c.secteur AS company_secteur,
           c.commune AS company_commune,
           EXTRACT(EPOCH FROM (NOW() - l.sent_at)) / 86400.0 AS days_since
    FROM email_logs l
    LEFT JOIN companies c ON c.siren = l.company_siren
    ${whereClause}
    ORDER BY l.sent_at DESC
    LIMIT $${limitIdx} OFFSET $${offsetIdx}
  `;

  const statsSql = `
    SELECT
      COUNT(*)::int AS total,
      COUNT(*) FILTER (WHERE l.status = 'sent')::int AS sent,
      COUNT(*) FILTER (WHERE l.status = 'failed')::int AS failed,
      COUNT(*) FILTER (WHERE c.status IN ('replied', 'interview'))::int AS replied
    FROM email_logs l
    LEFT JOIN companies c ON c.siren = l.company_siren
  `;

  const followupSql = `
    WITH per_company AS (
      SELECT
        l.company_siren AS siren,
        MAX(CASE WHEN l.followup_step > 0 THEN l.followup_step WHEN l.is_followup THEN 1 ELSE 0 END) AS max_step,
        MAX(l.sent_at) AS last_sent_at
      FROM email_logs l
      JOIN companies c ON c.siren = l.company_siren
      WHERE l.status = 'sent' AND c.status = 'sent'
      GROUP BY l.company_siren
    )
    SELECT siren, max_step
    FROM per_company
    WHERE EXTRACT(EPOCH FROM (NOW() - last_sent_at)) / 86400.0 >= 7
      AND max_step < 2
  `;

  const [countRes, dataRes, statsRes, followupRes] = await Promise.all([
    pool.query(countSql, params),
    pool.query(dataSql, [...params, safePageSize, offset]),
    pool.query(statsSql),
    pool.query(followupSql),
  ]);

  const total = Number(countRes.rows[0]?.total || 0);
  const totalPages = Math.max(1, Math.ceil(total / safePageSize));
  const statsRow = statsRes.rows[0] || {};
  const followupReadySirens = followupRes.rows.map((r) => r.siren);
  const followupStep1Sirens = followupRes.rows.filter((r) => Number(r.max_step) === 0).map((r) => r.siren);
  const followupStep2Sirens = followupRes.rows.filter((r) => Number(r.max_step) === 1).map((r) => r.siren);

  return {
    items: dataRes.rows.map((r) => ({
      ...r,
      days_since: Number((Number(r.days_since) || 0).toFixed(1)),
    })),
    pagination: {
      page: Math.min(safePage, totalPages),
      pageSize: safePageSize,
      total,
      totalPages,
    },
    stats: {
      total: Number(statsRow.total || 0),
      sent: Number(statsRow.sent || 0),
      failed: Number(statsRow.failed || 0),
      replied: Number(statsRow.replied || 0),
      followupReadyCount: followupReadySirens.length,
      followupStep1Count: followupStep1Sirens.length,
      followupStep2Count: followupStep2Sirens.length,
    },
    followupReadySirens,
    followupStep1Sirens,
    followupStep2Sirens,
  };
}

export async function getEmailLogById(id) {
  const res = await pool.query(
    `SELECT l.*,
            c.status AS company_status,
            c.secteur AS company_secteur,
            c.commune AS company_commune
     FROM email_logs l
     LEFT JOIN companies c ON c.siren = l.company_siren
     WHERE l.id = $1
     LIMIT 1`,
    [Number(id)]
  );
  return res.rows[0] || null;
}

export async function listEmailLogsForCompany(siren) {
  const res = await pool.query(
    `SELECT * FROM email_logs WHERE company_siren = $1 ORDER BY sent_at DESC LIMIT 50`,
    [siren]
  );
  return res.rows;
}

async function resetEmailLogsSequenceIfEmpty(client) {
  const countRes = await client.query(`SELECT COUNT(*)::int AS cnt FROM email_logs`);
  if (Number(countRes.rows[0]?.cnt || 0) === 0) {
    await client.query(`SELECT setval(pg_get_serial_sequence('email_logs', 'id'), 1, false)`);
    return true;
  }
  return false;
}

export async function deleteEmailLogById(id) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const res = await client.query(`DELETE FROM email_logs WHERE id = $1 RETURNING id`, [id]);
    const deletedIds = res.rows.map((r) => Number(r.id)).filter(Boolean);
    const deleted = res.rowCount || 0;
    const sequenceReset = deleted > 0 ? await resetEmailLogsSequenceIfEmpty(client) : false;
    await client.query('COMMIT');
    return { deleted, deletedIds, sequenceReset };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function purgeEmailLogs({ status = 'failed' } = {}) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const res =
      status === 'all'
        ? await client.query(`DELETE FROM email_logs RETURNING id`)
        : await client.query(`DELETE FROM email_logs WHERE status = 'failed' RETURNING id`);
    const deletedIds = res.rows.map((r) => Number(r.id)).filter(Boolean);
    const deleted = res.rowCount || 0;
    const sequenceReset = await resetEmailLogsSequenceIfEmpty(client);
    await client.query('COMMIT');
    return { deleted, deletedIds, sequenceReset };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
