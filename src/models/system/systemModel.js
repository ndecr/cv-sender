import { pool } from '../../db/pool.js';

export async function checkDbHealth() {
  try {
    const res = await pool.query('SELECT current_database() AS db, version() AS ver');
    return {
      connected: true,
      database: res.rows[0]?.db || 'cv_sender',
      version: (res.rows[0]?.ver || '').split(' ').slice(0, 2).join(' '),
    };
  } catch (err) {
    return { connected: false, error: err.message };
  }
}

export async function recordApiUsage(provider, calls = 1) {
  if (!provider || calls <= 0) return;
  try {
    await pool.query(`INSERT INTO api_usage (provider, calls) VALUES ($1, $2)`, [provider, calls]);
  } catch {
    // Non-bloquant
  }
}

export async function getApiUsageSummary() {
  const res = await pool.query(
    `SELECT provider,
            SUM(calls)::int AS total_calls,
            SUM(CASE WHEN created_at >= date_trunc('month', NOW()) THEN calls ELSE 0 END)::int AS month_calls
     FROM api_usage
     GROUP BY provider`
  );
  const summary = {
    serper: { total: 0, month: 0, freeQuota: 2500 },
    hunter: { total: 0, month: 0, freeQuota: 50 },
    llm: { total: 0, month: 0 },
  };
  for (const r of res.rows) {
    if (!summary[r.provider]) summary[r.provider] = { total: 0, month: 0 };
    summary[r.provider].total = r.total_calls || 0;
    summary[r.provider].month = r.month_calls || 0;
  }
  return summary;
}
