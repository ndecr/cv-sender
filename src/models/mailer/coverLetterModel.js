import { pool } from '../../db/pool.js';

function mapCoverLetterRow(r) {
  if (!r) return null;
  return {
    siren: r.siren,
    subject: r.subject || '',
    salutation: r.salutation || 'Madame, Monsieur,',
    paragraphs: Array.isArray(r.paragraphs_json) ? r.paragraphs_json : [],
    companyResearch: r.company_research || '',
    pdfFilename: r.pdf_filename || '',
    generatedBy: r.generated_by || '',
    updatedAt: r.updated_at,
  };
}

export async function getCoverLetterBySiren(siren) {
  const res = await pool.query(`SELECT * FROM cover_letters WHERE siren = $1`, [siren]);
  return mapCoverLetterRow(res.rows[0]);
}

export async function upsertCoverLetter({
  siren,
  subject,
  salutation,
  paragraphs,
  companyResearch = '',
  pdfFilename = '',
  generatedBy = '',
}) {
  const res = await pool.query(
    `INSERT INTO cover_letters (
       siren, subject, salutation, paragraphs_json, company_research, pdf_filename, generated_by, updated_at
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
     ON CONFLICT (siren) DO UPDATE SET
       subject = EXCLUDED.subject,
       salutation = EXCLUDED.salutation,
       paragraphs_json = EXCLUDED.paragraphs_json,
       company_research = COALESCE(NULLIF(EXCLUDED.company_research, ''), cover_letters.company_research),
       pdf_filename = COALESCE(NULLIF(EXCLUDED.pdf_filename, ''), cover_letters.pdf_filename),
       generated_by = COALESCE(NULLIF(EXCLUDED.generated_by, ''), cover_letters.generated_by),
       updated_at = NOW()
     RETURNING *`,
    [
      siren,
      String(subject || '').trim(),
      String(salutation || 'Madame, Monsieur,').trim(),
      JSON.stringify(Array.isArray(paragraphs) ? paragraphs : []),
      String(companyResearch || ''),
      String(pdfFilename || ''),
      String(generatedBy || ''),
    ]
  );
  return mapCoverLetterRow(res.rows[0]);
}

export async function deleteCoverLetter(siren) {
  const res = await pool.query(`DELETE FROM cover_letters WHERE siren = $1 RETURNING pdf_filename`, [
    siren,
  ]);
  return res.rows[0]?.pdf_filename || '';
}

export async function listCoverLetterSirens() {
  const res = await pool.query(`SELECT siren FROM cover_letters`);
  return new Set(res.rows.map((r) => r.siren));
}

export async function listCoverLetterFilesBySirens(sirens = []) {
  if (!Array.isArray(sirens) || sirens.length === 0) return [];
  const res = await pool.query(
    `SELECT siren, pdf_filename FROM cover_letters WHERE siren = ANY($1::varchar[])`,
    [sirens]
  );
  return res.rows.map((r) => ({ siren: r.siren, pdfFilename: r.pdf_filename || '' }));
}

export async function listCoverLetterFilesForCompaniesWithoutEmail() {
  const res = await pool.query(
    `SELECT cl.siren, cl.pdf_filename
     FROM cover_letters cl
     JOIN companies c ON c.siren = cl.siren
     WHERE BTRIM(c.email) = ''`
  );
  return res.rows.map((r) => ({ siren: r.siren, pdfFilename: r.pdf_filename || '' }));
}

export async function listCoverLetterFilesForRun(runId) {
  const res = await pool.query(
    `SELECT cl.siren, cl.pdf_filename
     FROM cover_letters cl
     JOIN companies c ON c.siren = cl.siren
     WHERE c.last_run_id = $1`,
    [Number(runId)]
  );
  return res.rows.map((r) => ({ siren: r.siren, pdfFilename: r.pdf_filename || '' }));
}

export async function listCoverLetterFilesForAllRuns() {
  const res = await pool.query(
    `SELECT cl.siren, cl.pdf_filename
     FROM cover_letters cl
     JOIN companies c ON c.siren = cl.siren
     WHERE c.last_run_id IS NOT NULL`
  );
  return res.rows.map((r) => ({ siren: r.siren, pdfFilename: r.pdf_filename || '' }));
}
