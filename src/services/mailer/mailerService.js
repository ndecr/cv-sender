import fs from 'node:fs';
import path from 'node:path';
import dns from 'node:dns/promises';
import { fileURLToPath } from 'node:url';
import nodemailer from 'nodemailer';
import {
  deleteEmailLogById,
  getBlacklistSets,
  getCoverLetterBySiren,
  getDailySentCount,
  getEmailLogById,
  getLastSentLogForCompany,
  getSentEmailsSet,
  insertCompanyActivity,
  insertEmailLog,
  isCompanyBlacklisted,
  purgeEmailLogs,
  updateCompanyFields,
} from '../../models/index.js';
import { sleep } from '../../utils/index.js';
import {
  buildCoverLetterAttachmentName,
  generateCoverLetterForCompany,
  getCoverLetterPdfPath,
} from './coverLetterService.js';
import { computeEffectiveDailyLimit } from './deliverabilityService.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_ATTACHMENTS_DIR = path.resolve(__dirname, '../../../data/attachments');
export const DEFAULT_SENT_ARCHIVE_DIR = path.resolve(__dirname, '../../../data/sent_archive');

export function getAttachmentsDir() {
  const custom = process.env.ATTACHMENTS_DIR?.trim();
  return custom ? path.resolve(custom) : DEFAULT_ATTACHMENTS_DIR;
}

export function getSentArchiveDir() {
  const custom = process.env.SENT_ARCHIVE_DIR?.trim();
  return custom ? path.resolve(custom) : DEFAULT_SENT_ARCHIVE_DIR;
}

/**
 * Archive localement (hors Git, dans data/sent_archive/<logId>/) le contenu exact et les pièces jointes envoyées.
 */
export function archiveSentEmailSnapshot(logRow, activeAttachments = []) {
  if (!logRow?.id) return [];
  const archiveRoot = getSentArchiveDir();
  const logDir = path.resolve(archiveRoot, String(Number(logRow.id)));
  if (!logDir.startsWith(archiveRoot + path.sep)) return [];
  if (fs.existsSync(logDir)) {
    fs.rmSync(logDir, { recursive: true, force: true });
  }
  fs.mkdirSync(logDir, { recursive: true });

  const archived = [];
  for (const att of activeAttachments) {
    const safeName = path.basename(String(att?.filename || '')).replace(/[^\w.\-\s()]/g, '_');
    if (!safeName || !att?.path || !fs.existsSync(att.path)) continue;
    const dest = path.join(logDir, safeName);
    try {
      fs.copyFileSync(att.path, dest);
      const stat = fs.statSync(dest);
      archived.push({ filename: safeName, size: stat.size });
    } catch {
      // Ne jamais bloquer un envoi sur une erreur d'archivage disque
    }
  }

  try {
    fs.writeFileSync(
      path.join(logDir, 'email.json'),
      JSON.stringify(
        {
          id: logRow.id,
          companySiren: logRow.company_siren,
          companyName: logRow.company_name,
          recipientEmail: logRow.recipient_email,
          subject: logRow.subject,
          body: logRow.body,
          templateName: logRow.template_name,
          isFollowup: Boolean(logRow.is_followup),
          followupStep: Number(logRow.followup_step || 0),
          sentAt: logRow.sent_at,
          attachments: archived,
        },
        null,
        2
      ),
      'utf8'
    );
  } catch {
    // Ignore snapshot JSON write error
  }

  return archived;
}

/**
 * Supprime sur disque les dossiers d'archive (data/sent_archive/<logId>/) associés aux logs supprimés.
 */
export function deleteSentArchiveForLogIds(logIds = [], { purgeAllNumericDirs = false } = {}) {
  const archiveRoot = getSentArchiveDir();
  if (!fs.existsSync(archiveRoot)) return 0;

  let removed = 0;
  const ids = Array.isArray(logIds) ? logIds : [];
  for (const rawId of ids) {
    const num = Number(rawId);
    if (!Number.isInteger(num) || num <= 0) continue;
    const targetDir = path.resolve(archiveRoot, String(num));
    if (!targetDir.startsWith(archiveRoot + path.sep)) continue;
    if (fs.existsSync(targetDir)) {
      try {
        fs.rmSync(targetDir, { recursive: true, force: true });
        removed++;
      } catch {
        // Ne pas bloquer la réponse API sur une erreur disque isolée
      }
    }
  }

  if (purgeAllNumericDirs) {
    try {
      for (const entry of fs.readdirSync(archiveRoot, { withFileTypes: true })) {
        if (!entry.isDirectory() || !/^\d+$/.test(entry.name)) continue;
        const targetDir = path.resolve(archiveRoot, entry.name);
        if (!targetDir.startsWith(archiveRoot + path.sep)) continue;
        fs.rmSync(targetDir, { recursive: true, force: true });
        removed++;
      }
    } catch {
      // Ignore cleanup error
    }
  }

  return removed;
}

export async function removeEmailLogWithArchive(id) {
  const result = await deleteEmailLogById(id);
  const deletedArchives =
    result.deleted > 0 ? deleteSentArchiveForLogIds(result.deletedIds) : 0;
  return { ...result, deletedArchives };
}

export async function purgeEmailLogsWithArchives({ status = 'failed' } = {}) {
  const result = await purgeEmailLogs({ status });
  const deletedArchives = deleteSentArchiveForLogIds(result.deletedIds, {
    purgeAllNumericDirs: status === 'all' && Boolean(result.sequenceReset),
  });
  return { ...result, deletedArchives };
}

export function listArchivedAttachmentsForLog(logId) {
  const logDir = path.join(getSentArchiveDir(), String(Number(logId)));
  if (!fs.existsSync(logDir)) return [];
  try {
    return fs
      .readdirSync(logDir, { withFileTypes: true })
      .filter((e) => e.isFile() && e.name !== 'email.json' && !e.name.startsWith('.'))
      .map((e) => {
        const full = path.join(logDir, e.name);
        const stat = fs.statSync(full);
        return {
          filename: e.name,
          size: stat.size,
          url: `/api/mailer/logs/${Number(logId)}/attachments/${encodeURIComponent(e.name)}`,
        };
      });
  } catch {
    return [];
  }
}

export function getArchivedAttachmentPath(logId, filename) {
  const id = Number(logId);
  if (!Number.isInteger(id) || id <= 0) return '';
  const safeName = path.basename(String(filename || ''));
  if (!safeName || safeName === 'email.json' || safeName.startsWith('.')) return '';
  const full = path.join(getSentArchiveDir(), String(id), safeName);
  return fs.existsSync(full) ? full : '';
}

export async function getArchivedLogDetail(logId) {
  const id = Number(logId);
  if (!Number.isInteger(id) || id <= 0) return null;
  const log = await getEmailLogById(id);
  if (!log) return null;
  const archivedAttachments = listArchivedAttachmentsForLog(id);
  return { log, archivedAttachments };
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/;
const FATAL_SMTP_CODES = new Set(['EAUTH', 'ECONNECTION', 'ESOCKET', 'ETIMEDOUT']);

let cachedTransporter = null;
const mxDomainCache = new Map();

export function resetSmtpTransporter() {
  cachedTransporter = null;
}

export function isValidEmail(email) {
  return typeof email === 'string' && EMAIL_REGEX.test(email.trim());
}

/**
 * Vérification DNS MX gratuite (avec fallback A/AAAA RFC 5321 et cache mémoire par domaine).
 */
export async function verifyEmailMx(email) {
  if (!isValidEmail(email)) {
    return { valid: false, reason: 'Format email invalide' };
  }
  const domain = email.trim().toLowerCase().split('@')[1];
  if (mxDomainCache.has(domain)) {
    return mxDomainCache.get(domain);
  }

  let result = { valid: false, reason: 'Aucun enregistrement MX' };
  try {
    const mx = await Promise.race([
      dns.resolveMx(domain),
      new Promise((_, reject) => setTimeout(() => reject(new Error('dns-timeout')), 3500)),
    ]);
    if (Array.isArray(mx) && mx.length > 0 && mx[0].exchange) {
      result = { valid: true, mxHost: mx[0].exchange };
    }
  } catch {
    // Fallback A record (certains serveurs mail n'ont pas de MX explicite)
    try {
      const a = await Promise.race([
        dns.resolve4(domain),
        new Promise((_, reject) => setTimeout(() => reject(new Error('dns-timeout')), 2500)),
      ]);
      if (Array.isArray(a) && a.length > 0) {
        result = { valid: true, mxHost: domain };
      }
    } catch {
      result = { valid: false, reason: `Domaine introuvable (${domain})` };
    }
  }

  mxDomainCache.set(domain, result);
  return result;
}

export function getSmtpConfigStatus() {
  return {
    configured: Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASSWORD),
    host: process.env.SMTP_HOST || '',
    port: Number(process.env.SMTP_PORT) || 587,
    user: process.env.SMTP_USER || '',
    delayMinMs: Number(process.env.DELAY_MIN_MS) || 5000,
    delayMaxMs: Number(process.env.DELAY_MAX_MS) || 12000,
  };
}

function getTransporter() {
  if (cachedTransporter) return cachedTransporter;

  const host = process.env.SMTP_HOST;
  const port = Number(process.env.SMTP_PORT) || 587;
  const secure =
    process.env.SMTP_SECURE !== undefined
      ? process.env.SMTP_SECURE === 'true'
      : port === 465;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASSWORD;

  if (!host || !user || !pass) {
    throw new Error('Configuration SMTP incomplète dans .env (SMTP_HOST, SMTP_USER, SMTP_PASSWORD requis).');
  }

  cachedTransporter = nodemailer.createTransport({
    host,
    port,
    secure,
    auth: { user, pass },
  });

  return cachedTransporter;
}

export async function verifySmtpConnection() {
  try {
    const transporter = getTransporter();
    await transporter.verify();
    return {
      ok: true,
      message: `Connexion SMTP réussie (${process.env.SMTP_HOST}:${process.env.SMTP_PORT || 587})`,
    };
  } catch (err) {
    cachedTransporter = null;
    return {
      ok: false,
      message: err.message || 'Échec de connexion SMTP',
    };
  }
}

export function listAttachments() {
  const dir = getAttachmentsDir();
  fs.mkdirSync(dir, { recursive: true });
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  return entries
    .filter((e) => e.isFile() && !e.name.startsWith('.'))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((e) => {
      const fullPath = path.join(dir, e.name);
      const stat = fs.statSync(fullPath);
      return {
        filename: e.name,
        path: fullPath,
        size: stat.size,
        updatedAt: stat.mtime.toISOString(),
      };
    });
}

export function saveAttachmentBase64(filename, base64Content) {
  const dir = getAttachmentsDir();
  fs.mkdirSync(dir, { recursive: true });
  const cleanName = path.basename(filename).replace(/[^\w.\-\s()]/g, '_');
  if (!cleanName || cleanName.startsWith('.')) {
    throw new Error('Nom de fichier invalide.');
  }
  const buffer = Buffer.from(base64Content, 'base64');
  if (buffer.length === 0) throw new Error('Fichier vide.');
  if (buffer.length > 15 * 1024 * 1024) throw new Error('Pièce jointe trop volumineuse (max 15 Mo).');
  const fullPath = path.join(dir, cleanName);
  fs.writeFileSync(fullPath, buffer);
  return { filename: cleanName, size: buffer.length };
}

export function deleteAttachment(filename) {
  const dir = getAttachmentsDir();
  const cleanName = path.basename(filename);
  const fullPath = path.join(dir, cleanName);
  if (!fullPath.startsWith(dir) || !fs.existsSync(fullPath)) {
    throw new Error('Pièce jointe introuvable.');
  }
  fs.unlinkSync(fullPath);
}

export function renderTemplate(template, variables) {
  const missingKeys = new Set();
  const lowerLookup = new Map(
    Object.entries(variables).map(([k, v]) => [k.toLowerCase(), v])
  );

  const text = String(template || '').replace(/\{\{([^{}]{1,64})\}\}/g, (_, rawKey) => {
    const key = rawKey.trim();
    let value = variables[key];
    if (value === undefined) value = lowerLookup.get(key.toLowerCase());
    if (value === undefined || value === null) {
      missingKeys.add(key);
      return '';
    }
    return String(value);
  });

  return { text, missingKeys: [...missingKeys] };
}

/**
 * Sélectionne le meilleur template pour une entreprise (auto par secteur, explicite, ou relance).
 */
export function selectTemplateForCompany(company, templates = [], options = {}) {
  const { templateId = null, autoMatchSector = true, isFollowup = false } = options;

  if (templateId) {
    const exact = templates.find((t) => Number(t.id) === Number(templateId));
    if (exact) return exact;
  }

  if (isFollowup) {
    const followup = templates.find((t) => t.isFollowup);
    if (followup) return followup;
  }

  if (autoMatchSector && company?.secteur_id) {
    const sectorMatch = templates.find(
      (t) => !t.isFollowup && Array.isArray(t.sectorIds) && t.sectorIds.includes(company.secteur_id)
    );
    if (sectorMatch) return sectorMatch;
  }

  return templates.find((t) => t.isDefault && !t.isFollowup) || templates[0] || null;
}

export function buildEmailContent(company, profile, template = null) {
  const companyName = (company.nom_marque || company.nom_commercial || company.raison_sociale || '').trim();
  const contactName = (company.contact_name || '').trim();
  const poste = (company.poste || profile.defaultPoste || '').trim();

  const tpl = template || {
    name: 'Profil',
    subject: profile.subject,
    greetingWithContact: profile.greetingWithContact,
    defaultGreeting: profile.defaultGreeting,
    message: profile.message,
    signature: profile.signature,
    attachments: [],
  };

  const senderFullName = profile.senderName || `${profile.firstName} ${profile.lastName}`.trim();

  const baseVars = {
    ...profile,
    ...company,
    senderName: senderFullName,
    sendName: senderFullName,
    monNom: senderFullName,
    prenom: profile.firstName || '',
    nomFamille: profile.lastName || '',
    senderEmail: profile.email,
    name: companyName,
    companyName,
    entreprise: companyName,
    societe: companyName,
    contactName,
    contact: contactName,
    poste,
    metier: poste,
    ville: company.commune || '',
    commune: company.commune || '',
    secteur: company.secteur || '',
    effectif: company.effectif || '',
    icebreaker: (company.icebreaker || '').trim(),
    accroche: (company.icebreaker || '').trim(),
  };

  const greetingTemplate = contactName ? tpl.greetingWithContact : tpl.defaultGreeting;
  const greetingRes = renderTemplate(greetingTemplate, baseVars);
  const varsWithGreeting = { ...baseVars, greeting: greetingRes.text };

  const subjectRes = renderTemplate(tpl.subject, varsWithGreeting);
  const bodyRes = renderTemplate(tpl.message, varsWithGreeting);
  const signatureRes = renderTemplate(tpl.signature || profile.signature, varsWithGreeting);

  const usesInlineGreeting = /\{\{\s*greeting\s*\}\}/i.test(tpl.message || '');
  const parts = [];
  if (!usesInlineGreeting && greetingRes.text.trim()) {
    parts.push(greetingRes.text.trim());
  }
  parts.push(bodyRes.text.trim());
  if (signatureRes.text.trim()) {
    parts.push(signatureRes.text.trim());
  }

  return {
    companyName,
    recipientEmail: (company.email || '').trim(),
    templateName: tpl.name || '',
    templateAttachments: Array.isArray(tpl.attachments) ? tpl.attachments : [],
    subject: subjectRes.text.trim(),
    body: parts.join('\n\n'),
    missingKeys: [
      ...new Set([
        ...greetingRes.missingKeys,
        ...subjectRes.missingKeys,
        ...bodyRes.missingKeys,
        ...signatureRes.missingKeys,
      ]),
    ],
  };
}

/**
 * Exécute une campagne d'envoi (réelle, dryRun ou relance J+7) :
 * - vérification DNS MX gratuite anti-bounce
 * - garde-fou quota journalier SMTP (dailyLimit)
 * - sélection auto du template par secteur + PJ dédiées par template
 * - threading In-Reply-To / References sur les relances
 */
function buildCampaignQueue(
  companies,
  alreadySent,
  blacklistSets,
  { force, isFollowup, limit, onLog }
) {
  const queue = [];
  const seenEmailsInBatch = new Set();
  let skipped = 0;

  for (const company of companies) {
    const email = (company.email || '').trim();
    if (!isValidEmail(email)) {
      skipped++;
      continue;
    }
    if (isCompanyBlacklisted(company, blacklistSets)) {
      skipped++;
      onLog(`Blacklisté : ${company.nom_marque || company.raison_sociale} (${email}) — ignoré.`);
      continue;
    }
    const lowerEmail = email.toLowerCase();
    if (!force && !isFollowup && alreadySent.has(lowerEmail)) {
      skipped++;
      onLog(`Déjà envoyé : ${company.nom_marque || company.raison_sociale} (${email}) — ignoré.`);
      continue;
    }
    if (!force && seenEmailsInBatch.has(lowerEmail)) {
      skipped++;
      onLog(`Doublon email dans ce lot : ${company.nom_marque || company.raison_sociale} (${email}) — ignoré.`);
      continue;
    }
    seenEmailsInBatch.add(lowerEmail);
    queue.push(company);
    if (limit > 0 && queue.length >= limit) break;
  }

  return { queue, skipped };
}

export function isWithinBusinessHours(date = new Date()) {
  const day = date.getDay(); // 0=dim, 6=sam
  if (day === 0 || day === 6) return false;
  const minutes = date.getHours() * 60 + date.getMinutes();
  return minutes >= 8 * 60 + 30 && minutes <= 18 * 60;
}

async function waitForSendWindow({ businessHoursOnly, scheduledAt, dryRun, signal, onLog }) {
  if (dryRun) return;
  if (scheduledAt) {
    const targetMs = new Date(scheduledAt).getTime();
    if (Number.isFinite(targetMs) && targetMs > Date.now()) {
      onLog(`Envoi différé jusqu’au ${new Date(targetMs).toLocaleString('fr-FR')}…`);
      while (!signal?.aborted && Date.now() < targetMs) {
        const remaining = targetMs - Date.now();
        await sleep(Math.min(remaining, 15000), signal);
      }
    }
  }
  if (businessHoursOnly && !signal?.aborted && !isWithinBusinessHours(new Date())) {
    onLog('Hors heures ouvrées (lun–ven, 8h30–18h00) : mise en attente avant envoi…');
    while (!signal?.aborted && !isWithinBusinessHours(new Date())) {
      await sleep(30000, signal);
    }
  }
}

async function resolveCoverLetterAttachment(
  company,
  profile,
  { attachCoverLetter, autoGenerateCoverLetter, isFollowup, dryRun, signal, onLog }
) {
  if (!attachCoverLetter || isFollowup) return null;
  const displayName = buildCoverLetterAttachmentName(company);
  const existing = await getCoverLetterBySiren(company.siren);
  const pdfPath = getCoverLetterPdfPath(company.siren);

  if (existing && pdfPath && fs.existsSync(pdfPath)) {
    return { filename: displayName, path: pdfPath };
  }
  if (dryRun) {
    return {
      filename: autoGenerateCoverLetter ? `${displayName} (auto-générée IA)` : `${displayName} (manquante)`,
      path: pdfPath,
    };
  }
  if (!autoGenerateCoverLetter) return null;

  onLog(`Génération IA de la lettre de motivation PDF pour ${company.nom_marque || company.raison_sociale}…`);
  try {
    const generated = await generateCoverLetterForCompany(company, profile, { signal });
    return { filename: displayName, path: generated.pdfPath };
  } catch (err) {
    onLog(`[Lettre IA ignorée] ${company.nom_marque} : ${err.message}`);
    return null;
  }
}

function resolveActiveAttachments(rendered, allAttachments, fallbackAttachments, isFollowup) {
  if (rendered.templateAttachments.length > 0) {
    return allAttachments.filter((a) => rendered.templateAttachments.includes(a.filename));
  }
  return isFollowup ? [] : fallbackAttachments;
}

async function resolveFollowupMeta(company, defaultSubject, isFollowup) {
  if (!isFollowup) {
    return { inReplyTo: undefined, references: undefined, finalSubject: defaultSubject, followupStep: 0 };
  }
  const lastLog = await getLastSentLogForCompany(company.siren);
  const prevStep = Number(lastLog?.followup_step || (lastLog?.is_followup ? 1 : 0));
  const followupStep = Math.min(2, prevStep + 1);
  const inReplyTo = lastLog?.message_id || undefined;
  const finalSubject =
    lastLog?.subject && !/^re:/i.test(lastLog.subject) ? `Re: ${lastLog.subject}` : defaultSubject;
  return { inReplyTo, references: inReplyTo, finalSubject, followupStep };
}

async function dispatchRealEmail({
  company,
  profile,
  rendered,
  finalSubject,
  inReplyTo,
  references,
  activeAttachments,
  isFollowup,
  followupStep = 0,
  stats,
  sentToday,
  dailyLimit,
  index,
  total,
  onLog,
  onProgress,
}) {
  try {
    onLog(
      `[${index + 1}/${total}] Envoi à ${rendered.companyName} (${rendered.recipientEmail}) [${rendered.templateName}]…`
    );
    const transporter = getTransporter();
    const info = await transporter.sendMail({
      from: `"${profile.senderName}" <${profile.email}>`,
      replyTo: profile.email,
      to: rendered.recipientEmail,
      subject: finalSubject,
      text: rendered.body,
      inReplyTo,
      references,
      attachments: activeAttachments.map(({ filename, path: filePath }) => ({
        filename,
        path: filePath,
      })),
    });

    const savedLog = await insertEmailLog({
      companySiren: company.siren,
      companyName: rendered.companyName,
      recipientEmail: rendered.recipientEmail,
      subject: finalSubject,
      body: rendered.body,
      attachments: activeAttachments.map((a) => a.filename),
      status: 'sent',
      isFollowup,
      followupStep,
      templateName: rendered.templateName,
      messageId: info.messageId,
    });

    archiveSentEmailSnapshot(savedLog, activeAttachments);

    await insertCompanyActivity({
      companySiren: company.siren,
      type: 'email_sent',
      title: isFollowup ? `Relance #${followupStep} envoyée : ${finalSubject}` : `Email envoyé : ${finalSubject}`,
      content: `Destinataire : ${rendered.recipientEmail} · Template : ${rendered.templateName}`,
      metadata: { recipientEmail: rendered.recipientEmail, templateName: rendered.templateName, followupStep },
    }).catch(() => {});

    stats.processed++;
    stats.sent++;
    onLog(
      `[OK] Envoyé à ${rendered.companyName} (${rendered.recipientEmail}) [Quota: ${sentToday + 1}/${dailyLimit}]`
    );
    onProgress({ ...stats, currentCompany: rendered.companyName });
    return { sentIncrement: 1, fatal: false };
  } catch (err) {
    await insertEmailLog({
      companySiren: company.siren,
      companyName: rendered.companyName,
      recipientEmail: rendered.recipientEmail,
      subject: finalSubject,
      body: rendered.body,
      attachments: activeAttachments.map((a) => a.filename),
      status: 'failed',
      isFollowup,
      templateName: rendered.templateName,
      errorCode: err.code || 'UNKNOWN',
      errorMessage: err.message,
    });

    stats.processed++;
    stats.failed++;
    onLog(`[ERREUR] ${rendered.companyName} (${rendered.recipientEmail}) : ${err.message}`);
    onProgress({ ...stats, currentCompany: rendered.companyName });

    if (FATAL_SMTP_CODES.has(err.code)) {
      onLog(`Arrêt critique suite à l’erreur SMTP (${err.code}).`);
      return { sentIncrement: 0, fatal: true };
    }
    return { sentIncrement: 0, fatal: false };
  }
}

async function validateCampaignPrerequisites({
  allAttachments,
  attachmentNames,
  isFollowup,
  profile,
  dryRun,
  respectDailyLimit,
}) {
  const fallbackAttachments =
    Array.isArray(attachmentNames) && attachmentNames.length > 0
      ? allAttachments.filter((a) => attachmentNames.includes(a.filename))
      : allAttachments;

  if (!isFollowup && fallbackAttachments.length === 0 && !profile.allowNoAttachments) {
    throw new Error(
      'Aucune pièce jointe trouvée dans data/attachments/. Uploadez votre CV ou activez "Autoriser sans pièce jointe".'
    );
  }

  const quota = computeEffectiveDailyLimit(profile);
  const dailyLimit = quota.effectiveLimit;
  const sentToday = await getDailySentCount();

  if (!dryRun && respectDailyLimit && sentToday >= dailyLimit) {
    throw new Error(
      `Quota journalier atteint (${sentToday}/${dailyLimit} emails envoyés aujourd'hui). Augmentez le quota ou réessayez demain pour protéger votre compte SMTP.`
    );
  }

  if (!dryRun) {
    const check = await verifySmtpConnection();
    if (!check.ok) {
      throw new Error(`Connexion SMTP impossible : ${check.message}`);
    }
  }

  return { fallbackAttachments, dailyLimit, sentToday };
}

function recordDryRunPreview({
  company,
  rendered,
  finalSubject,
  activeAttachments,
  stats,
  index,
  total,
  onLog,
  onProgress,
}) {
  stats.processed++;
  stats.sent++;
  stats.previews.push({
    siren: company.siren,
    companyName: rendered.companyName,
    recipientEmail: rendered.recipientEmail,
    templateName: rendered.templateName,
    subject: finalSubject,
    body: rendered.body,
    attachments: activeAttachments.map((a) => a.filename),
    missingKeys: rendered.missingKeys,
  });
  onLog(
    `[SIMULATION ${index + 1}/${total}] ${rendered.companyName} <${rendered.recipientEmail}> [${rendered.templateName}] — OK`
  );
  onProgress({ ...stats, currentCompany: rendered.companyName });
}

async function waitAntiSpamDelay(delayMinMs, delayMaxMs, onLog, signal = null) {
  const min = Math.max(0, Math.min(delayMinMs, delayMaxMs));
  const max = Math.max(min, delayMaxMs);
  const delay = Math.floor(Math.random() * (max - min + 1)) + min;
  onLog(`Pause anti-spam de ${(delay / 1000).toFixed(1)}s…`);
  await sleep(delay, signal);
}

export async function runMailerCampaign({
  companies,
  profile,
  templates = [],
  templateId = null,
  autoMatchSector = true,
  isFollowup = false,
  attachmentNames = null,
  verifyMx = true,
  respectDailyLimit = true,
  attachCoverLetter = false,
  autoGenerateCoverLetter = false,
  businessHoursOnly = false,
  scheduledAt = null,
  dryRun = true,
  force = false,
  limit = 0,
  delayMinMs = Number(process.env.DELAY_MIN_MS) || 5000,
  delayMaxMs = Number(process.env.DELAY_MAX_MS) || 12000,
  signal = null,
  onProgress = () => {},
  onLog = () => {},
}) {
  const allAttachments = listAttachments();
  const { fallbackAttachments, dailyLimit, sentToday: initialSentToday } =
    await validateCampaignPrerequisites({
      allAttachments,
      attachmentNames,
      isFollowup,
      profile,
      dryRun,
      respectDailyLimit,
    });
  let sentToday = initialSentToday;

  const [alreadySent, blacklistSets] = await Promise.all([getSentEmailsSet(), getBlacklistSets()]);
  const { queue, skipped } = buildCampaignQueue(companies, alreadySent, blacklistSets, {
    force,
    isFollowup,
    limit,
    onLog,
  });

  const stats = {
    total: queue.length,
    processed: 0,
    sent: 0,
    failed: 0,
    skipped,
    mxBlocked: 0,
    dryRun,
    isFollowup,
    previews: [],
  };

  if (queue.length === 0) {
    onLog('Aucun destinataire éligible à traiter.');
    return stats;
  }

  await waitForSendWindow({ businessHoursOnly, scheduledAt, dryRun, signal, onLog });
  if (signal?.aborted) {
    onLog('Campagne annulée avant le départ.');
    return stats;
  }

  onLog(
    `${dryRun ? '[SIMULATION] ' : ''}${isFollowup ? '[RELANCE] ' : ''}Campagne démarrée : ${queue.length} destinataire(s) (${skipped} ignoré(s)). Quota jour : ${sentToday}/${dailyLimit}.`
  );

  for (let i = 0; i < queue.length; i++) {
    if (signal?.aborted) {
      onLog('Campagne interrompue par l’utilisateur.');
      break;
    }
    if (!dryRun && respectDailyLimit && sentToday >= dailyLimit) {
      onLog(`Arrêt automatique : quota journalier atteint (${sentToday}/${dailyLimit}).`);
      break;
    }

    const company = queue[i];
    const email = company.email.trim();

    if (verifyMx) {
      const mx = await verifyEmailMx(email);
      await updateCompanyFields(company.siren, { mx_valid: mx.valid });
      if (!mx.valid) {
        stats.processed++;
        stats.mxBlocked++;
        stats.skipped++;
        onLog(`[MX INVALIDE] ${company.nom_marque} (${email}) : ${mx.reason} — ignoré pour protéger SMTP.`);
        onProgress({ ...stats, currentCompany: company.nom_marque });
        continue;
      }
    }

    const tpl = selectTemplateForCompany(company, templates, {
      templateId,
      autoMatchSector,
      isFollowup,
    });
    const rendered = buildEmailContent(company, profile, tpl);
    const baseAttachments = resolveActiveAttachments(
      rendered,
      allAttachments,
      fallbackAttachments,
      isFollowup
    );
    const coverLetterAtt = await resolveCoverLetterAttachment(company, profile, {
      attachCoverLetter,
      autoGenerateCoverLetter,
      isFollowup,
      dryRun,
      signal,
      onLog,
    });
    const activeAttachments = coverLetterAtt ? [...baseAttachments, coverLetterAtt] : baseAttachments;
    const { inReplyTo, references, finalSubject, followupStep } = await resolveFollowupMeta(
      company,
      rendered.subject,
      isFollowup
    );

    if (dryRun) {
      recordDryRunPreview({
        company,
        rendered,
        finalSubject,
        activeAttachments,
        stats,
        index: i,
        total: queue.length,
        onLog,
        onProgress,
      });
      continue;
    }

    const outcome = await dispatchRealEmail({
      company,
      profile,
      rendered,
      finalSubject,
      inReplyTo,
      references,
      activeAttachments,
      isFollowup,
      followupStep,
      stats,
      sentToday,
      dailyLimit,
      index: i,
      total: queue.length,
      onLog,
      onProgress,
    });
    sentToday += outcome.sentIncrement;
    if (outcome.fatal) break;

    if (i < queue.length - 1 && !signal?.aborted) {
      await waitAntiSpamDelay(delayMinMs, delayMaxMs, onLog, signal);
    }
  }

  return stats;
}
