import { companyService, csvImportService } from '../../services/index.js';

export async function list(req, res) {
  const result = await companyService.getPaginatedCompanies(req.query);
  res.status(200).json(result);
}

export async function listSirens(req, res) {
  const result = await companyService.getFilteredCompanySirens(req.query);
  res.status(200).json(result);
}

export async function create(req, res) {
  const company = await companyService.createManualCompanyWithMx(req.body || {});
  res.status(201).json({ company });
}

export async function logs(req, res) {
  const companyLogs = await companyService.getCompanyLogs(req.params.siren);
  res.status(200).json({ logs: companyLogs });
}

export async function patch(req, res) {
  const company = await companyService.patchCompany(req.params.siren, req.body || {});
  res.status(200).json({ company });
}

export async function bulkStatus(req, res) {
  const { sirens, status } = req.body || {};
  const updated = await companyService.updateCompaniesBulkStatus(sirens, status);
  res.status(200).json({ ok: true, updated });
}

export async function verifyMx(req, res) {
  const { sirens } = req.body || {};
  const result = await companyService.verifyCompaniesMxBatch(sirens);
  res.status(200).json(result);
}

export async function remove(req, res) {
  const { sirens } = req.body || {};
  const deleted = await companyService.removeCompanies(sirens);
  res.status(200).json({ ok: true, deleted });
}

export async function purgeWithoutEmail(_req, res) {
  const result = await companyService.purgeCompaniesWithoutEmail();
  res.status(200).json(result);
}

export async function removeRun(req, res) {
  const deleteCompanies =
    req.query.deleteCompanies === 'true' ||
    req.query.deleteCompanies === '1' ||
    req.body?.deleteCompanies === true;
  const result = await companyService.removeSearchRun(req.params.id, { deleteCompanies });
  res.status(200).json(result);
}

export async function removeAllRuns(req, res) {
  const deleteCompanies =
    req.query.deleteCompanies === 'true' ||
    req.query.deleteCompanies === '1' ||
    req.body?.deleteCompanies === true;
  const result = await companyService.removeAllSearchRuns({ deleteCompanies });
  res.status(200).json(result);
}

export async function exportCompanies(req, res) {
  const { sirens, format, poste } = req.body || {};
  const file = await companyService.buildCompaniesExport({ sirens, format, poste });
  res.setHeader('Content-Type', file.contentType);
  res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
  res.status(200).send(file.content);
}

export async function importCsv(req, res) {
  const { csvText, mapping, defaultPoste } = req.body || {};
  const result = await csvImportService.importCompaniesFromCsv({ csvText, mapping, defaultPoste });
  res.status(201).json(result);
}

export async function listBlacklist(_req, res) {
  const entries = await companyService.getBlacklistEntries();
  res.status(200).json({ entries });
}

export async function addBlacklist(req, res) {
  const entry = await companyService.createBlacklistEntry(req.body || {});
  const entries = await companyService.getBlacklistEntries();
  res.status(201).json({ entry, entries });
}

export async function removeBlacklist(req, res) {
  await companyService.removeBlacklistEntry(req.params.id);
  const entries = await companyService.getBlacklistEntries();
  res.status(200).json({ ok: true, entries });
}

export async function getAnalytics(_req, res) {
  const analytics = await companyService.getAnalyticsDashboard();
  res.status(200).json(analytics);
}
