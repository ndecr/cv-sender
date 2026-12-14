import {
  addBlacklistEntry,
  bulkUpdateCompanyStatus,
  createManualCompany,
  deleteAllSearchRuns,
  deleteBlacklistEntry,
  deleteCompanies,
  deleteCompaniesWithoutEmail,
  deleteCompanyActivity,
  deleteSearchRun,
  findCompaniesPaginated,
  findCompanySirensByFilter,
  getAnalyticsDashboardData,
  getCompanyBySiren,
  insertCompanyActivity,
  listBlacklist,
  listCompanies,
  listCompanyActivities,
  listCoverLetterFilesBySirens,
  listCoverLetterFilesForAllRuns,
  listCoverLetterFilesForCompaniesWithoutEmail,
  listCoverLetterFilesForRun,
  listEmailLogsForCompany,
  updateCompanyFields,
} from '../../models/index.js';
import { expandCategoryIdsToApiFilters } from '../../data/index.js';
import { buildCsvString, buildMailerCsvString, mapWithConcurrency } from '../../utils/index.js';
import { deleteCoverLetterFiles } from '../mailer/coverLetterService.js';
import { verifyEmailMx } from '../mailer/mailerService.js';
import { computeEmailTrustScore, verifyEmailSmtp } from '../enrichment/emailReliabilityService.js';
import { HttpError } from '../../middleware/index.js';

function parseBooleanFlag(value) {
  return value === true || value === 'true' || value === '1';
}

function parseSirensList(sirensRaw) {
  if (Array.isArray(sirensRaw)) {
    return sirensRaw.filter(Boolean);
  }
  if (typeof sirensRaw === 'string' && sirensRaw.trim()) {
    return sirensRaw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return null;
}

/**
 * Normalise les paramètres de requête de filtrage / pagination d'entreprises.
 */
export function parseCompanyQueryFilters(query = {}) {
  const sirens = parseSirensList(query.sirens);

  return {
    page: Math.max(1, Number(query.page) || 1),
    pageSize: Math.max(1, Math.min(200, Number(query.pageSize) || 25)),
    runId: query.runId ? Number(query.runId) : null,
    search: typeof query.search === 'string' ? query.search.trim() : '',
    sector: typeof query.sector === 'string' ? query.sector : 'all',
    status: typeof query.status === 'string' ? query.status : 'all',
    priority: typeof query.priority === 'string' ? query.priority : 'all',
    onlyWithEmail: parseBooleanFlag(query.onlyWithEmail),
    onlyJobEmail: parseBooleanFlag(query.onlyJobEmail),
    onlyHiringTech: parseBooleanFlag(query.onlyHiringTech),
    onlyUnenriched: parseBooleanFlag(query.onlyUnenriched),
    onlyNotSent: parseBooleanFlag(query.onlyNotSent),
    onlyValidMx: parseBooleanFlag(query.onlyValidMx),
    excludeIgnored: parseBooleanFlag(query.excludeIgnored),
    excludeBlacklisted: parseBooleanFlag(query.excludeBlacklisted),
    facetsOnlyWithEmail: parseBooleanFlag(query.facetsOnlyWithEmail),
    sortKey: typeof query.sortKey === 'string' ? query.sortKey : 'score',
    sortDir: typeof query.sortDir === 'string' ? query.sortDir : 'desc',
    sirens,
  };
}

export async function getPaginatedCompanies(query) {
  const filters = parseCompanyQueryFilters(query);
  return findCompaniesPaginated(filters);
}

export async function getFilteredCompanySirens(query) {
  const filters = parseCompanyQueryFilters(query);
  return findCompanySirensByFilter(filters);
}

export async function createManualCompanyWithMx(payload) {
  const created = await createManualCompany(payload);
  if (created.email) {
    const mx = await verifyEmailMx(created.email);
    const updated = await updateCompanyFields(created.siren, { mx_valid: mx.valid });
    return updated || created;
  }
  return created;
}

export async function getCompanyLogs(siren) {
  return listEmailLogsForCompany(siren);
}

export async function getCompanyActivitiesList(siren) {
  return listCompanyActivities(siren);
}

export async function addCompanyActivityEntry(siren, body = {}) {
  const company = await getCompanyBySiren(siren);
  if (!company) throw new HttpError(404, 'Entreprise introuvable.');
  const title = String(body.title || '').trim();
  const content = String(body.content || '').trim();
  if (!title && !content) {
    throw new HttpError(400, 'Renseignez un titre ou un contenu pour cette activité.');
  }
  return insertCompanyActivity({
    companySiren: siren,
    type: body.type || 'note',
    title: title || (body.type === 'call' ? 'Appel téléphonique' : 'Note'),
    content,
    metadata: body.metadata || {},
  });
}

export async function removeCompanyActivityEntry(siren, idRaw) {
  const id = Number(idRaw);
  if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, 'Identifiant activité invalide.');
  const deleted = await deleteCompanyActivity(id, siren);
  if (!deleted) throw new HttpError(404, 'Activité introuvable.');
  return { ok: true };
}

export async function getCompanyBySirenOrThrow(siren) {
  const company = await getCompanyBySiren(siren);
  if (!company) throw new HttpError(404, 'Entreprise introuvable.');
  return company;
}

export async function patchCompany(siren, body) {
  const previous = body?.status !== undefined ? await getCompanyBySiren(siren) : null;
  const updated = await updateCompanyFields(siren, body);
  if (!updated) {
    throw new HttpError(404, 'Entreprise introuvable ou aucun champ valide.');
  }
  if (previous && body.status && previous.status !== body.status) {
    await insertCompanyActivity({
      companySiren: siren,
      type: 'status_change',
      title: `Statut changé : ${previous.status} → ${body.status}`,
      content: '',
      metadata: { from: previous.status, to: body.status },
    }).catch(() => {});
  }
  return updated;
}

export async function updateCompaniesBulkStatus(sirens, status) {
  return bulkUpdateCompanyStatus(Array.isArray(sirens) ? sirens : [], status || 'to_contact');
}

export async function verifyCompaniesMxBatch(sirens) {
  const targetSirens = Array.isArray(sirens) && sirens.length > 0 ? sirens : null;
  const list = (await listCompanies({ sirens: targetSirens })).filter((c) => Boolean(c.email));

  let validCount = 0;
  let invalidCount = 0;
  let verifiedCount = 0;
  let catchAllCount = 0;

  await mapWithConcurrency(list, 6, async (c) => {
    const check = await verifyEmailSmtp(c.email);
    const trust = computeEmailTrustScore({
      email: c.email,
      siteWeb: c.site_web,
      companyName: c.nom_marque || c.raison_sociale,
      verificationStatus: check.status,
      mxValid: check.mxValid,
      sourceContact: c.source_contact,
    });
    await updateCompanyFields(c.siren, {
      mx_valid: check.mxValid,
      email_verification_status: check.status,
      email_trust_score: trust.score,
      email_trust_grade: trust.grade,
    });
    if (check.mxValid) validCount++;
    else invalidCount++;
    if (check.status === 'verified') verifiedCount++;
    if (check.status === 'catch_all') catchAllCount++;
  });

  return { ok: true, checked: list.length, validCount, invalidCount, verifiedCount, catchAllCount };
}

export async function removeCompanies(sirens) {
  const cleanSirens = Array.isArray(sirens) ? sirens : [];
  const coverFiles = await listCoverLetterFilesBySirens(cleanSirens);
  const deleted = await deleteCompanies(cleanSirens);
  if (deleted > 0) {
    deleteCoverLetterFiles(coverFiles);
  }
  return deleted;
}

export async function purgeCompaniesWithoutEmail() {
  const coverFiles = await listCoverLetterFilesForCompaniesWithoutEmail();
  const deleted = await deleteCompaniesWithoutEmail();
  const deletedCoverLetters = deleted > 0 ? deleteCoverLetterFiles(coverFiles) : 0;
  return { ok: true, deleted, deletedCoverLetters };
}

export async function removeSearchRun(runIdRaw, { deleteCompanies: withCompanies = false } = {}) {
  const runId = Number(runIdRaw);
  if (!Number.isInteger(runId) || runId <= 0) {
    throw new HttpError(400, 'Identifiant de lot de recherche invalide.');
  }
  const coverFiles = withCompanies ? await listCoverLetterFilesForRun(runId) : [];
  const result = await deleteSearchRun(runId, { deleteCompanies: Boolean(withCompanies) });
  if (!result.deleted) {
    throw new HttpError(404, `Lot de recherche #${runId} introuvable.`);
  }
  const deletedCoverLetters = withCompanies ? deleteCoverLetterFiles(coverFiles) : 0;
  return { ok: true, runId, ...result, deletedCoverLetters };
}

export async function removeAllSearchRuns({ deleteCompanies: withCompanies = false } = {}) {
  const coverFiles = withCompanies ? await listCoverLetterFilesForAllRuns() : [];
  const result = await deleteAllSearchRuns({ deleteCompanies: Boolean(withCompanies) });
  const deletedCoverLetters = withCompanies ? deleteCoverLetterFiles(coverFiles) : 0;
  return { ok: true, ...result, deletedCoverLetters };
}

export async function getBlacklistEntries() {
  return listBlacklist();
}

export async function createBlacklistEntry(payload) {
  try {
    return await addBlacklistEntry(payload || {});
  } catch (err) {
    throw new HttpError(400, err.message);
  }
}

export async function removeBlacklistEntry(idRaw) {
  const id = Number(idRaw);
  if (!Number.isInteger(id) || id <= 0) {
    throw new HttpError(400, 'Identifiant blacklist invalide.');
  }
  const deleted = await deleteBlacklistEntry(id);
  if (deleted === 0) {
    throw new HttpError(404, 'Entrée blacklist introuvable.');
  }
  return { ok: true, deleted };
}

export async function getAnalyticsDashboard() {
  return getAnalyticsDashboardData();
}

export async function buildCompaniesExport({ sirens = null, format = 'full-csv', poste = '' } = {}) {
  const targetSirens = Array.isArray(sirens) && sirens.length > 0 ? sirens : null;
  const list = await listCompanies({ sirens: targetSirens });
  const defaultPoste = String(poste || '').trim();

  if (format === 'mailer-csv') {
    return {
      filename: 'cv-sender-mailer.csv',
      contentType: 'text/csv; charset=utf-8',
      content: buildMailerCsvString(list, defaultPoste, ','),
    };
  }
  if (format === 'json') {
    return {
      filename: 'cv-sender-companies.json',
      contentType: 'application/json; charset=utf-8',
      content: JSON.stringify({ total: list.length, companies: list }, null, 2),
    };
  }
  return {
    filename: 'cv-sender-companies.csv',
    contentType: 'text/csv; charset=utf-8',
    content: buildCsvString(list, undefined, ';'),
  };
}

export function buildCollectFiltersFromBody(body = {}) {
  const categoryIds = Array.isArray(body.categories) ? body.categories : [];
  const customNaf = (body.customNaf || '')
    .split(/[\s,;]+/)
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean);

  const expanded = expandCategoryIdsToApiFilters(categoryIds, customNaf);
  const effectifs = Array.isArray(body.effectifs) ? body.effectifs.filter(Boolean) : [];
  const catsEnt = Array.isArray(body.categoriesEntreprise)
    ? body.categoriesEntreprise.filter(Boolean)
    : [];

  return {
    categoryIds,
    apiFilters: {
      naf: expanded.nafCodes.join(','),
      section: (body.section || expanded.sections.join(',')).trim().toUpperCase(),
      effectif: effectifs.join(','),
      categorie: catsEnt.join(','),
      excludeAdmin: body.excludeAdmin !== false,
      excludeAssociations: body.excludeAssociations !== false,
    },
  };
}
