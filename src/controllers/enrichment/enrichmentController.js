import { getSenderProfile, listCompanies } from '../../models/index.js';
import { coverLetterService, inpiRneService, jobService } from '../../services/index.js';
import { HttpError } from '../../middleware/index.js';

export function enrichSelected(req, res) {
  const result = jobService.launchSelectiveEnrichJob(req.body || {});
  res.status(202).json(result);
}

export async function generateIcebreaker(req, res) {
  const { siren } = req.body || {};
  if (!siren) {
    throw new HttpError(400, 'SIREN requis pour générer une accroche IA.');
  }
  const [companies, profile] = await Promise.all([
    listCompanies({ sirens: [siren] }),
    getSenderProfile(),
  ]);
  const company = companies[0];
  if (!company) {
    throw new HttpError(404, 'Entreprise introuvable.');
  }
  const result = await coverLetterService.generateCompanyIcebreaker(company, profile);
  res.status(200).json(result);
}

export async function enrichCompanyInpi(req, res) {
  const result = await inpiRneService.enrichSingleCompanyWithInpi(req.body?.siren);
  res.status(200).json(result);
}
