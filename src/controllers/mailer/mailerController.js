import fs from 'node:fs';
import {
  deleteEmailLogById,
  deleteEmailTemplate,
  findEmailLogsPaginated,
  getCoverLetterBySiren,
  getDailySentCount,
  getSenderProfile,
  listCompanies,
  listEmailTemplates,
  purgeEmailLogs,
  saveEmailTemplate,
  saveSenderProfile,
} from '../../models/index.js';
import {
  candidateProfileService,
  coverLetterService,
  imapService,
  jobService,
  mailerService,
} from '../../services/index.js';
import { HttpError } from '../../middleware/index.js';

export async function getProfile(_req, res) {
  const [profile, sentToday] = await Promise.all([getSenderProfile(), getDailySentCount()]);
  res.status(200).json({
    profile,
    smtp: mailerService.getSmtpConfigStatus(),
    dailyQuota: { sentToday, dailyLimit: profile?.dailyLimit || 35 },
  });
}

export async function saveProfile(req, res) {
  const profile = await saveSenderProfile(req.body || {});
  const sentToday = await getDailySentCount();
  res.status(200).json({
    profile,
    dailyQuota: { sentToday, dailyLimit: profile?.dailyLimit || 35 },
  });
}

export async function listTemplates(_req, res) {
  const templates = await listEmailTemplates();
  res.status(200).json({ templates });
}

export async function createTemplate(req, res) {
  const saved = await saveEmailTemplate({ ...(req.body || {}), id: undefined });
  const templates = await listEmailTemplates();
  res.status(201).json({ template: saved, templates });
}

export async function updateTemplate(req, res) {
  const saved = await saveEmailTemplate({ ...(req.body || {}), id: Number(req.params.id) });
  const templates = await listEmailTemplates();
  res.status(200).json({ template: saved, templates });
}

export async function deleteTemplate(req, res) {
  await deleteEmailTemplate(Number(req.params.id));
  const templates = await listEmailTemplates();
  res.status(200).json({ templates });
}

export function listAttachments(_req, res) {
  res.status(200).json({ attachments: mailerService.listAttachments() });
}

export function uploadAttachment(req, res) {
  const { filename, base64 } = req.body || {};
  if (!filename || !base64) {
    throw new HttpError(400, 'filename et base64 requis.');
  }
  const saved = mailerService.saveAttachmentBase64(filename, base64);
  res.status(201).json({ saved, attachments: mailerService.listAttachments() });
}

export function removeAttachment(req, res) {
  mailerService.deleteAttachment(req.params.filename);
  res.status(200).json({ attachments: mailerService.listAttachments() });
}

export async function verifySmtp(_req, res) {
  const result = await mailerService.verifySmtpConnection();
  res.status(result.ok ? 200 : 400).json(result);
}

export async function previewEmail(req, res) {
  const body = req.body || {};
  const [profile, templates, companyList] = await Promise.all([
    body.profile ? Promise.resolve(body.profile) : getSenderProfile(),
    listEmailTemplates(),
    listCompanies({ sirens: [body.siren] }),
  ]);

  const company = companyList[0];
  if (!company) {
    throw new HttpError(404, 'Entreprise introuvable.');
  }

  const tpl =
    body.templateOverride ||
    mailerService.selectTemplateForCompany(company, templates, {
      templateId: body.templateId || null,
      autoMatchSector: body.autoMatchSector !== false,
      isFollowup: Boolean(body.isFollowup),
    });

  const preview = mailerService.buildEmailContent(company, profile, tpl);
  res.status(200).json({ preview });
}

export function sendCampaign(req, res) {
  const result = jobService.launchCampaignJob(req.body || {});
  res.status(202).json(result);
}

export async function listLogs(req, res) {
  const result = await findEmailLogsPaginated({
    page: req.query.page,
    pageSize: req.query.pageSize,
    search: req.query.search,
    statusFilter: req.query.status,
  });
  res.status(200).json(result);
}

export async function removeLog(req, res) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    throw new HttpError(400, 'Identifiant de log invalide.');
  }
  const result = await deleteEmailLogById(id);
  if (result.deleted === 0) {
    throw new HttpError(404, 'Entrée d’historique introuvable.');
  }
  res.status(200).json({ ok: true, ...result });
}

export async function purgeLogs(req, res) {
  const status = req.query.status === 'all' ? 'all' : 'failed';
  const result = await purgeEmailLogs({ status });
  res.status(200).json({ ok: true, status, ...result });
}

export async function verifyImap(_req, res) {
  const result = await imapService.verifyImapConnection();
  res.status(result.ok ? 200 : 400).json(result);
}

export async function syncImap(req, res) {
  const days = Number(req.body?.days) || 30;
  const result = await imapService.syncImapReplies({ days });
  res.status(200).json(result);
}

export async function parseCv(req, res) {
  const { filename } = req.body || {};
  const result = await candidateProfileService.parseCvAttachment(filename);
  res.status(200).json(result);
}

export async function uploadLinkedinPdf(req, res) {
  const { filename, base64, linkedinUrl } = req.body || {};
  const result = await candidateProfileService.parseLinkedinPdfBase64(filename, base64, linkedinUrl);
  res.status(200).json(result);
}

export async function syncLinkedin(req, res) {
  const { linkedinUrl } = req.body || {};
  const result = await candidateProfileService.syncLinkedinFromUrl(linkedinUrl);
  res.status(200).json(result);
}

export async function saveLinkedinManual(req, res) {
  const result = await candidateProfileService.saveManualLinkedinProfile(req.body || {});
  res.status(200).json(result);
}

export async function uploadSignature(req, res) {
  const { filename, base64 } = req.body || {};
  const profile = await candidateProfileService.saveSignatureImageBase64(filename, base64);
  res.status(201).json({ profile });
}

export async function getSignatureImage(_req, res) {
  const profile = await getSenderProfile();
  const filePath = candidateProfileService.getSignatureFilePath(profile?.signatureFilename);
  if (!filePath) {
    throw new HttpError(404, 'Aucune signature enregistrée.');
  }
  res.setHeader('Cache-Control', 'no-store');
  res.sendFile(filePath);
}

export async function deleteSignature(_req, res) {
  const profile = await candidateProfileService.removeSignatureImage();
  res.status(200).json({ profile });
}

export async function getCoverLetter(req, res) {
  const coverLetter = await getCoverLetterBySiren(req.params.siren);
  const pdfPath = coverLetterService.getCoverLetterPdfPath(req.params.siren);
  const hasPdf = Boolean(coverLetter && pdfPath && fs.existsSync(pdfPath));
  res.status(200).json({ coverLetter, hasPdf });
}

export async function generateCoverLetter(req, res) {
  const [companies, profile] = await Promise.all([
    listCompanies({ sirens: [req.params.siren] }),
    getSenderProfile(),
  ]);
  const company = companies[0];
  if (!company) throw new HttpError(404, 'Entreprise introuvable.');
  const { coverLetter } = await coverLetterService.generateCoverLetterForCompany(company, profile);
  res.status(200).json({ coverLetter, hasPdf: true });
}

export async function updateCoverLetter(req, res) {
  const [companies, profile] = await Promise.all([
    listCompanies({ sirens: [req.params.siren] }),
    getSenderProfile(),
  ]);
  const company = companies[0];
  if (!company) throw new HttpError(404, 'Entreprise introuvable.');
  const coverLetter = await coverLetterService.saveEditedCoverLetter(
    company,
    profile,
    req.body || {}
  );
  res.status(200).json({ coverLetter, hasPdf: true });
}

export async function downloadCoverLetterPdf(req, res) {
  const [companies, coverLetter] = await Promise.all([
    listCompanies({ sirens: [req.params.siren] }),
    getCoverLetterBySiren(req.params.siren),
  ]);
  const pdfPath = coverLetterService.getCoverLetterPdfPath(req.params.siren);
  if (!coverLetter || !pdfPath || !fs.existsSync(pdfPath)) {
    throw new HttpError(404, 'PDF de lettre de motivation introuvable.');
  }
  const filename = coverLetterService.buildCoverLetterAttachmentName(companies[0]);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
  res.sendFile(pdfPath);
}

export async function deleteCoverLetter(req, res) {
  await coverLetterService.removeCoverLetterForCompany(req.params.siren);
  res.status(200).json({ ok: true });
}
