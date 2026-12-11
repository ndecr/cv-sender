import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractText } from 'unpdf';
import {
  getSenderProfile,
  saveCvParsedProfile,
  saveLinkedinProfileData,
  savePersonaCvParsed,
  saveSignatureFilename,
} from '../../models/index.js';
import { fetchWithRetry, sleep } from '../../utils/index.js';
import { callLlmWithFallback, resolveActiveLlmProvider } from '../enrichment/llmExtractorService.js';
import { getAttachmentsDir } from './mailerService.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_SIGNATURES_DIR = path.resolve(__dirname, '../../../data/signatures');
const ALLOWED_SIGNATURE_EXTS = new Set(['.png', '.jpg', '.jpeg']);

export function getSignaturesDir() {
  const custom = process.env.SIGNATURES_DIR?.trim();
  return custom ? path.resolve(custom) : DEFAULT_SIGNATURES_DIR;
}

function ensureDir(dir) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

export function getSignatureFilePath(filename) {
  if (!filename) return '';
  const safe = path.basename(filename);
  const full = path.join(getSignaturesDir(), safe);
  return fs.existsSync(full) ? full : '';
}

export async function saveSignatureImageBase64(originalFilename, base64Content) {
  const safeName = path.basename(String(originalFilename || 'signature.png')).replace(/[^a-zA-Z0-9._-]/g, '_');
  const ext = path.extname(safeName).toLowerCase();
  if (!ALLOWED_SIGNATURE_EXTS.has(ext)) {
    throw new Error('Format de signature non supporté (PNG ou JPG requis pour apposition PDF).');
  }
  const cleanBase64 = String(base64Content || '').replace(/^data:[^;]+;base64,/, '');
  const buffer = Buffer.from(cleanBase64, 'base64');
  if (buffer.length === 0 || buffer.length > 5 * 1024 * 1024) {
    throw new Error('Image de signature vide ou trop volumineuse (max 5 Mo).');
  }

  const dir = getSignaturesDir();
  ensureDir(dir);
  const finalName = `signature${ext}`;
  fs.writeFileSync(path.join(dir, finalName), buffer);
  return saveSignatureFilename(finalName);
}

export async function removeSignatureImage() {
  const profile = await getSenderProfile();
  if (profile?.signatureFilename) {
    const filePath = getSignatureFilePath(profile.signatureFilename);
    if (filePath && fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  }
  return saveSignatureFilename('');
}

async function extractPdfTextBuffer(buffer) {
  const result = await extractText(new Uint8Array(buffer), { mergePages: true });
  const text = Array.isArray(result.text) ? result.text.join('\n') : String(result.text || '');
  return text.replace(/\r\n/g, '\n').replace(/[ \t]+/g, ' ').trim();
}

function buildFallbackParsedProfile(rawText, sourceFilename) {
  return {
    headline: '',
    summary: rawText.slice(0, 600),
    currentRole: '',
    currentCompany: '',
    skills: [],
    experiences: [],
    education: [],
    languages: [],
    keyStrengths: [],
    rawTextExcerpt: rawText.slice(0, 5000),
    sourceFilename,
    parsedBy: 'text-only',
    parsedAt: new Date().toISOString(),
  };
}

async function structureProfileWithLlm(rawText, sourceLabel, sourceFilename) {
  if (!resolveActiveLlmProvider()) {
    return buildFallbackParsedProfile(rawText, sourceFilename);
  }

  const systemPrompt = [
    'Tu es un expert RH qui structure fidèlement le parcours d’un candidat à partir de son CV ou profil LinkedIn.',
    'RÈGLE ABSOLUE : n’invente AUCUNE expérience, compétence, diplôme ou entreprise. Extrais uniquement ce qui est écrit.',
    'Réponds UNIQUEMENT en JSON valide respectant ce schéma exact :',
    '{',
    '  "headline": "titre professionnel court",',
    '  "summary": "résumé fidèle en 3-4 phrases du profil et des domaines maîtrisés",',
    '  "currentRole": "poste actuel ou le plus récent",',
    '  "currentCompany": "entreprise actuelle ou la plus récente",',
    '  "skills": ["compétences techniques, outils et savoir-faire concrets (max 25)"],',
    '  "experiences": [',
    '    { "role": "...", "company": "...", "period": "...", "highlights": ["réalisations et missions concrètes"] }',
    '  ],',
    '  "education": ["diplômes / formations"],',
    '  "languages": ["langues"],',
    '  "keyStrengths": ["3 à 5 forces différenciantes concrètes (ex: relation client, gestion équipe, polyvalence...)"]',
    '}',
  ].join('\n');

  const userPrompt = `Source : ${sourceLabel}\n\n=== CONTENU EXTRAIT ===\n${rawText.slice(0, 12000)}`;
  const outcome = await callLlmWithFallback(systemPrompt, userPrompt);
  if (!outcome?.parsed) {
    return buildFallbackParsedProfile(rawText, sourceFilename);
  }

  const p = outcome.parsed;
  return {
    headline: String(p.headline || '').trim(),
    summary: String(p.summary || '').trim(),
    currentRole: String(p.currentRole || '').trim(),
    currentCompany: String(p.currentCompany || '').trim(),
    skills: Array.isArray(p.skills) ? p.skills.map(String).slice(0, 30) : [],
    experiences: Array.isArray(p.experiences) ? p.experiences.slice(0, 10) : [],
    education: Array.isArray(p.education) ? p.education.map(String).slice(0, 8) : [],
    languages: Array.isArray(p.languages) ? p.languages.map(String).slice(0, 6) : [],
    keyStrengths: Array.isArray(p.keyStrengths) ? p.keyStrengths.map(String).slice(0, 8) : [],
    rawTextExcerpt: rawText.slice(0, 5000),
    sourceFilename,
    parsedBy: outcome.provider.id,
    parsedAt: new Date().toISOString(),
  };
}

/**
 * Lit un CV PDF dans data/attachments/ et le structure via LLM (ou fallback texte brut).
 */
export async function extractAndStructureCvAttachment(filename) {
  const safeName = path.basename(String(filename || '').trim());
  if (!safeName || !safeName.toLowerCase().endsWith('.pdf')) {
    throw new Error('Sélectionnez un fichier CV au format PDF dans vos pièces jointes.');
  }
  const fullPath = path.join(getAttachmentsDir(), safeName);
  if (!fs.existsSync(fullPath)) {
    throw new Error(`Fichier CV introuvable : ${safeName}`);
  }

  const buffer = fs.readFileSync(fullPath);
  const rawText = await extractPdfTextBuffer(buffer);
  if (rawText.length < 30) {
    throw new Error(
      'Texte trop court extrait du PDF (vérifiez que votre CV n’est pas uniquement une image scannée).'
    );
  }

  const parsed = await structureProfileWithLlm(rawText, `CV PDF (${safeName})`, safeName);
  return { safeName, parsed };
}

/**
 * Passe 1 : lit le CV PDF dans data/attachments/, extrait les infos une seule fois et les met en cache en BDD.
 */
export async function parseCvAttachment(filename) {
  const { safeName, parsed } = await extractAndStructureCvAttachment(filename);
  const profile = await saveCvParsedProfile(safeName, parsed);
  if (profile?.activePersonaId) {
    await savePersonaCvParsed(profile.activePersonaId, safeName, parsed);
  }
  return { profile, parsed };
}

/**
 * Importe le PDF exporté depuis LinkedIn ("Plus -> Enregistrer au format PDF").
 */
export async function parseLinkedinPdfBase64(filename, base64Content, linkedinUrl = '') {
  const cleanBase64 = String(base64Content || '').replace(/^data:[^;]+;base64,/, '');
  const buffer = Buffer.from(cleanBase64, 'base64');
  if (buffer.length === 0) {
    throw new Error('PDF LinkedIn vide.');
  }
  const rawText = await extractPdfTextBuffer(buffer);
  if (rawText.length < 30) {
    throw new Error('Impossible d’extraire du texte depuis ce PDF LinkedIn.');
  }
  const parsed = await structureProfileWithLlm(rawText, 'Export PDF LinkedIn', filename || 'linkedin.pdf');
  const profile = await saveLinkedinProfileData(linkedinUrl, {
    ...parsed,
    source: 'linkedin-pdf',
  });
  return { profile, linkedinData: profile.linkedinData };
}

function extractLinkedinSlug(cleanUrl) {
  const slugPart = cleanUrl.split('/in/')[1] || '';
  const slashIdx = slugPart.indexOf('/');
  const withoutTrailing = slashIdx >= 0 ? slugPart.slice(0, slashIdx) : slugPart;
  const queryIdx = withoutTrailing.indexOf('?');
  return (queryIdx >= 0 ? withoutTrailing.slice(0, queryIdx) : withoutTrailing).trim();
}

function normalizeScrapingdogPayload(rawData) {
  const data = Array.isArray(rawData) ? rawData[0] || {} : rawData || {};
  const rawExps = Array.isArray(data.experience) ? data.experience : [];
  const experiences = rawExps.slice(0, 10).map((e) => ({
    role: e.position || e.title || '',
    company: e.company_name || e.company || '',
    period: `${e.starts_at || ''}-${e.ends_at || 'présent'}`.replace(/^-|-$/g, ''),
    highlights: e.summary || e.description ? [String(e.summary || e.description).slice(0, 350)] : [],
  }));

  const education = (Array.isArray(data.education) ? data.education : [])
    .map((ed) => `${ed.degree || ''} ${ed.field_of_study || ''} ${ed.school || ''}`.trim())
    .filter(Boolean);

  return {
    headline: String(data.headline || '').trim(),
    summary: String(data.about || data.summary || '').trim(),
    currentRole: experiences[0]?.role || '',
    currentCompany: experiences[0]?.company || '',
    skills: Array.isArray(data.skills) ? data.skills.map(String).slice(0, 25) : [],
    experiences,
    education,
    languages: Array.isArray(data.languages) ? data.languages.map(String) : [],
    keyStrengths: [],
    rawTextExcerpt: `${data.headline || ''}\n${data.about || data.summary || ''}`.trim(),
    source: 'scrapingdog',
    parsedAt: new Date().toISOString(),
  };
}

const SCRAPINGDOG_TIMEOUT_MS = 90000;
const SCRAPINGDOG_QUEUE_WAIT_MS = 10000;
const SCRAPINGDOG_MAX_QUEUE_RETRIES = 2;

function hasUsableLinkedinData(data) {
  return Boolean(
    data && (data.headline || data.summary || (Array.isArray(data.experiences) && data.experiences.length > 0))
  );
}

/**
 * Interroge l'API Scrapingdog /profile avec timeout long (90s) et gestion du statut 202 (file d'attente).
 */
export async function fetchScrapingdogProfile(slug, token, options = {}) {
  const timeoutMs = options.timeoutMs ?? SCRAPINGDOG_TIMEOUT_MS;
  const queueWaitMs = options.queueWaitMs ?? SCRAPINGDOG_QUEUE_WAIT_MS;
  const maxQueueRetries = options.maxQueueRetries ?? SCRAPINGDOG_MAX_QUEUE_RETRIES;
  const fetcher = options.fetcher || fetchWithRetry;
  const endpoint = `https://api.scrapingdog.com/profile?api_key=${encodeURIComponent(token)}&type=profile&id=${encodeURIComponent(slug)}`;

  for (let attempt = 0; attempt <= maxQueueRetries; attempt += 1) {
    let res;
    try {
      res = await fetcher(endpoint, { timeoutMs, retries: 0 });
    } catch (err) {
      const isTimeout = err?.name === 'TimeoutError' || /timeout|aborted/i.test(err?.message || '');
      return {
        ok: false,
        reason: isTimeout ? 'timeout' : 'network',
        message: isTimeout
          ? `Scrapingdog n’a pas répondu dans le délai imparti (${Math.round(timeoutMs / 1000)} s).`
          : `Erreur réseau Scrapingdog : ${err?.message || 'inconnue'}`,
      };
    }

    if (res.status === 202) {
      if (attempt < maxQueueRetries) {
        await sleep(queueWaitMs);
        continue;
      }
      return {
        ok: false,
        reason: 'queued',
        message: 'Scrapingdog a mis le profil en file d’attente (HTTP 202) trop longtemps.',
      };
    }

    if (res.status === 403) {
      const txt = await res.text().catch(() => '');
      return {
        ok: false,
        reason: 'quota',
        message: `Quota Scrapingdog atteint (HTTP 403 : ${txt.slice(0, 120) || 'crédits épuisés'}).`,
      };
    }

    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      return {
        ok: false,
        reason: 'http',
        message: `API Scrapingdog HTTP ${res.status} : ${txt.slice(0, 140)}`,
      };
    }

    const rawData = await res.json().catch(() => null);
    const normalized = normalizeScrapingdogPayload(rawData);
    if (!hasUsableLinkedinData(normalized)) {
      return {
        ok: false,
        reason: 'empty',
        message: 'Scrapingdog a répondu sans données exploitables (profil potentiellement privé).',
      };
    }
    return { ok: true, data: normalized };
  }

  return { ok: false, reason: 'unknown', message: 'Échec Scrapingdog.' };
}

async function fetchLinkedinViaSerper(slug, cleanUrl) {
  const serperKey = (process.env.SERPER_API_KEY || '').trim();
  if (!serperKey || !slug) return null;

  const res = await fetchWithRetry('https://google.serper.dev/search', {
    method: 'POST',
    timeoutMs: 12000,
    retries: 0,
    headers: { 'X-API-KEY': serperKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ q: `site:linkedin.com/in/${slug}`, gl: 'fr', hl: 'fr', num: 3 }),
  });
  if (!res.ok) return null;

  const json = await res.json();
  const snippets = (json.organic || [])
    .map((item) => `${item.title || ''}\n${item.snippet || ''}`)
    .join('\n\n')
    .trim();
  if (snippets.length < 30) return null;

  const parsed = await structureProfileWithLlm(snippets, 'Index public LinkedIn', cleanUrl);
  const profile = await saveLinkedinProfileData(cleanUrl, {
    ...parsed,
    source: 'linkedin-public-search',
  });
  return { profile, linkedinData: profile.linkedinData };
}

/**
 * Récupère les infos d'un profil LinkedIn via URL + LINKEDIN_API_TOKEN (Scrapingdog) avec fallback Serper.
 */
export async function syncLinkedinFromUrl(linkedinUrl) {
  const cleanUrl = String(linkedinUrl || '').trim();
  if (!cleanUrl || !cleanUrl.includes('linkedin.com/in/')) {
    throw new Error('URL LinkedIn invalide (format attendu : https://www.linkedin.com/in/votre-profil).');
  }

  const slug = extractLinkedinSlug(cleanUrl);
  const existingProfile = await getSenderProfile();
  if (existingProfile?.linkedinUrl !== cleanUrl) {
    await saveLinkedinProfileData(cleanUrl, existingProfile?.linkedinData || null);
  }

  let scrapingdogError = '';
  const token = (process.env.LINKEDIN_API_TOKEN || '').trim();
  if (token && slug) {
    const sdResult = await fetchScrapingdogProfile(slug, token);
    if (sdResult.ok) {
      const profile = await saveLinkedinProfileData(cleanUrl, sdResult.data);
      return { profile, linkedinData: profile.linkedinData, message: 'Profil LinkedIn synchronisé via Scrapingdog.' };
    }
    scrapingdogError = sdResult.message;
  }

  const serperResult = await fetchLinkedinViaSerper(slug, cleanUrl).catch(() => null);
  if (serperResult) {
    const prefix = scrapingdogError ? `${scrapingdogError} Bascule automatique sur l’aperçu public (Serper). ` : '';
    return {
      ...serperResult,
      message: `${prefix}Aperçu public LinkedIn récupéré. Pour un parcours 100 % complet et gratuit, utilisez « Import PDF LinkedIn » (LinkedIn → Plus → Enregistrer au format PDF).`,
    };
  }

  const detail = scrapingdogError ? `${scrapingdogError} ` : '';
  throw new Error(
    `${detail}Utilisez le bouton « Import PDF LinkedIn » (100 % gratuit et complet : sur votre profil LinkedIn → Plus → Enregistrer au format PDF) ou la saisie manuelle.`
  );
}

export async function saveManualLinkedinProfile({ linkedinUrl = '', summary = '', headline = '', skills = [] }) {
  const existing = (await getSenderProfile())?.linkedinData || {};
  const next = {
    ...existing,
    headline: String(headline || existing.headline || '').trim(),
    summary: String(summary || '').trim(),
    skills: Array.isArray(skills)
      ? skills
      : String(skills || '')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
    rawTextExcerpt: String(summary || '').slice(0, 5000),
    source: 'manual',
    parsedAt: new Date().toISOString(),
  };
  const profile = await saveLinkedinProfileData(linkedinUrl, next);
  return { profile, linkedinData: profile.linkedinData };
}

/**
 * Construit le contexte unifié du candidat (coordonnées + CV en cache + LinkedIn) pour le LLM.
 */
export function buildCandidateContextText(profile) {
  if (!profile) return '';
  const parts = [];
  const fullName = `${profile.firstName || ''} ${profile.lastName || ''}`.trim();
  if (fullName) parts.push(`Candidat : ${fullName}`);
  if (profile.city || profile.postalCode) {
    parts.push(`Localisation candidat : ${profile.postalCode || ''} ${profile.city || ''}`.trim());
  }
  if (profile.defaultPoste) parts.push(`Poste visé par défaut : ${profile.defaultPoste}`);

  const appendBlock = (label, data) => {
    if (!data) return;
    parts.push(`\n=== ${label} ===`);
    if (data.headline) parts.push(`Titre : ${data.headline}`);
    if (data.currentRole || data.currentCompany) {
      parts.push(`Poste actuel/récent : ${data.currentRole || ''} chez ${data.currentCompany || ''}`.trim());
    }
    if (data.summary) parts.push(`Résumé : ${data.summary}`);
    if (Array.isArray(data.skills) && data.skills.length > 0) {
      parts.push(`Compétences : ${data.skills.join(', ')}`);
    }
    if (Array.isArray(data.experiences) && data.experiences.length > 0) {
      parts.push('Expériences :');
      for (const exp of data.experiences) {
        const hl = Array.isArray(exp.highlights) ? exp.highlights.join(' ; ') : '';
        parts.push(`- ${exp.role || ''} chez ${exp.company || ''} (${exp.period || ''}) : ${hl}`);
      }
    }
    if (Array.isArray(data.keyStrengths) && data.keyStrengths.length > 0) {
      parts.push(`Points forts : ${data.keyStrengths.join(', ')}`);
    }
    if (Array.isArray(data.education) && data.education.length > 0) {
      parts.push(`Formation : ${data.education.join(' ; ')}`);
    }
    if ((!data.experiences || data.experiences.length === 0) && data.rawTextExcerpt) {
      parts.push(`Extrait brut :\n${String(data.rawTextExcerpt).slice(0, 2200)}`);
    }
  };

  appendBlock('CV ANALYSÉ EN MÉMOIRE', profile.cvParsed);
  appendBlock('PROFIL LINKEDIN EN MÉMOIRE', profile.linkedinData);

  return parts.join('\n').trim();
}
