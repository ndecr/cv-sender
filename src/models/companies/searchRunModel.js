import { pool } from '../../db/pool.js';

export async function createSearchRun({ codePostal, communeOrigine, rayonKm, preset, filters, origin }) {
  const res = await pool.query(
    `INSERT INTO search_runs (code_postal, commune_origine, rayon_km, preset, filters_json, origin_json)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING *`,
    [
      codePostal,
      communeOrigine || '',
      rayonKm,
      preset || 'custom',
      JSON.stringify(filters || {}),
      origin ? JSON.stringify(origin) : null,
    ]
  );
  return res.rows[0];
}

export async function updateSearchRunTotal(runId, totalFound) {
  await pool.query('UPDATE search_runs SET total_found = $2 WHERE id = $1', [runId, totalFound]);
}

export async function listSearchRuns(limit = 30) {
  const res = await pool.query(
    `SELECT r.*,
            (SELECT COUNT(*)::int FROM companies c WHERE c.last_run_id = r.id) AS linked_companies,
            (SELECT COUNT(*)::int FROM companies c WHERE c.last_run_id = r.id AND c.email <> '') AS linked_emails
     FROM search_runs r
     ORDER BY r.created_at DESC
     LIMIT $1`,
    [limit]
  );
  return res.rows;
}

async function resetSearchRunsSequenceIfEmpty(client) {
  const countRes = await client.query(`SELECT COUNT(*)::int AS cnt FROM search_runs`);
  const remaining = Number(countRes.rows[0]?.cnt || 0);
  if (remaining === 0) {
    await client.query(`SELECT setval(pg_get_serial_sequence('search_runs', 'id'), 1, false)`);
    return { remainingRuns: 0, sequenceReset: true };
  }
  return { remainingRuns: remaining, sequenceReset: false };
}

/**
 * Supprime un lot de recherche (et optionnellement les entreprises associées).
 * Si plus aucun lot ne reste en base, réinitialise la séquence PostgreSQL pour repartir à #1.
 */
export async function deleteSearchRun(runId, { deleteCompanies = false } = {}) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    let deletedCompanies = 0;
    if (deleteCompanies) {
      const compRes = await client.query(`DELETE FROM companies WHERE last_run_id = $1`, [runId]);
      deletedCompanies = compRes.rowCount || 0;
    }

    const runRes = await client.query(`DELETE FROM search_runs WHERE id = $1 RETURNING id`, [runId]);
    if (runRes.rowCount === 0) {
      await client.query('ROLLBACK');
      return { deleted: false, deletedCompanies: 0, remainingRuns: null, sequenceReset: false };
    }

    const { remainingRuns, sequenceReset } = await resetSearchRunsSequenceIfEmpty(client);
    await client.query('COMMIT');
    return { deleted: true, deletedCompanies, remainingRuns, sequenceReset };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Supprime tous les lots de recherche (et optionnellement toutes les entreprises rattachées)
 * puis réinitialise systématiquement la séquence PostgreSQL pour repartir à #1.
 */
export async function deleteAllSearchRuns({ deleteCompanies = false } = {}) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    let deletedCompanies = 0;
    if (deleteCompanies) {
      const compRes = await client.query(`DELETE FROM companies WHERE last_run_id IS NOT NULL`);
      deletedCompanies = compRes.rowCount || 0;
    }

    const runRes = await client.query(`DELETE FROM search_runs`);
    const deletedRuns = runRes.rowCount || 0;

    await client.query(`SELECT setval(pg_get_serial_sequence('search_runs', 'id'), 1, false)`);
    await client.query('COMMIT');

    return { deletedRuns, deletedCompanies, remainingRuns: 0, sequenceReset: true };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
