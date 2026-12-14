import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import PDFDocument from 'pdfkit';
import {
  deleteCoverLetter,
  getCoverLetterBySiren,
  updateCompanyFields,
  upsertCoverLetter,
} from '../../models/index.js';
import { fetchWithRetry } from '../../utils/index.js';
import { callLlmWithFallback, resolveActiveLlmProvider } from '../enrichment/llmExtractorService.js';
import { scrapeWebsiteContacts } from '../enrichment/websiteScraperService.js';
import { buildCandidateContextText, getSignatureFilePath } from './candidateProfileService.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_COVER_LETTERS_DIR = path.resolve(__dirname, '../../../data/cover-letters');

export function getCoverLettersDir() {
  const custom = process.env.COVER_LETTERS_DIR?.trim();
  return custom ? path.resolve(custom) : DEFAULT_COVER_LETTERS_DIR;
}

function ensureDir(dir) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

export function formatFrenchLongDate(date = new Date()) {
  const day = date.getDate();
  const month = date.toLocaleString('fr-FR', { month: 'long' });
  const year = date.getFullYear();
  return `${day} ${month} ${year}`;
}

export function buildCoverLetterAttachmentName(company) {
  const raw = String(company?.nom_marque || company?.raison_sociale || 'Entreprise')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 40);
  return `Lettre_Motivation_${raw || 'Entreprise'}.pdf`;
}

export function getCoverLetterPdfPath(siren) {
  const safe = String(siren || '').replace(/[^a-zA-Z0-9_-]/g, '');
  if (!safe) return '';
  return path.join(getCoverLettersDir(), `${safe}.pdf`);
}

async function fetchSerperCompanySnippets(company, signal = null) {
  const apiKey = (process.env.SERPER_API_KEY || '').trim();
  if (!apiKey || signal?.aborted) return '';
  const name = company.nom_marque || company.raison_sociale || '';
  const q = `"${name}" ${company.commune || ''} services métiers activité`.trim();
  try {
    const res = await fetchWithRetry('https://google.serper.dev/search', {
      method: 'POST',
      timeoutMs: 9000,
      retries: 0,
      signal,
      headers: { 'X-API-KEY': apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ q, gl: 'fr', hl: 'fr', num: 4 }),
    });
    if (!res.ok) return '';
    const json = await res.json();
    const snippets = (json.organic || [])
      .slice(0, 4)
      .map((item) => `- ${item.title || ''} : ${item.snippet || ''}`)
      .join('\n');
    return snippets.trim();
  } catch {
    return '';
  }
}

/**
 * Rassemble le dossier de recherche concret sur une entreprise (BDD + site web live + Serper optionnel).
 */
export async function researchCompanyForWriting(company, signal = null) {
  const lines = [
    `Nom de l’entreprise : ${company.nom_marque || company.raison_sociale}`,
    `Raison sociale : ${company.raison_sociale || ''}`,
    `Secteur / Activité NAF : ${company.secteur || ''} (${company.code_naf || ''} — ${company.activite || ''})`,
    `Localisation : ${company.adresse_postale || ''} ${company.code_postal || ''} ${company.commune || ''}`.trim(),
    `Effectif / Taille : ${company.effectif || 'non précisé'} (${company.categorie_entreprise || ''})`,
  ];
  if (company.contact_name) lines.push(`Contact identifié : ${company.contact_name}`);
  if (company.poste) lines.push(`Poste cible noté : ${company.poste}`);
  if (Array.isArray(company.detected_keywords) && company.detected_keywords.length > 0) {
    lines.push(`Mots-clés / technologies détectés sur le site : ${company.detected_keywords.join(', ')}`);
  }
  if (company.notes) lines.push(`Notes manuelles : ${company.notes}`);

  let siteText = '';
  if (company.site_web && !signal?.aborted) {
    const scraped = await scrapeWebsiteContacts(company.site_web, {
      needEmail: false,
      needPhone: false,
      jobMode: true,
      signal,
    });
    siteText = (scraped.textDigest || '').slice(0, 3500);
    if (siteText) {
      lines.push(`\n=== CONTENU DU SITE WEB (${company.site_web}) ===\n${siteText}`);
    }
  }

  if (siteText.length < 400 && !signal?.aborted) {
    const webSnippets = await fetchSerperCompanySnippets(company, signal);
    if (webSnippets) {
      lines.push(`\n=== RECHERCHE WEB SUR L’ENTREPRISE ===\n${webSnippets}`);
    }
  }

  return lines.join('\n').trim();
}

/**
 * Génère une accroche personnalisée (1 à 2 phrases) pour la variable {{icebreaker}}.
 */
export async function generateCompanyIcebreaker(company, profile, signal = null) {
  if (!resolveActiveLlmProvider()) {
    throw new Error('Aucun provider LLM configuré. Ajoutez une clé gratuite dans Configuration.');
  }
  const [companyResearch, candidateBrief] = await Promise.all([
    researchCompanyForWriting(company, signal),
    Promise.resolve(buildCandidateContextText(profile)),
  ]);

  const systemPrompt = [
    'Tu rédiges une accroche personnalisée (icebreaker) de 1 à 2 phrases maximum en français pour un email de candidature spontanée.',
    'Style : naturel, professionnel, concret, zéro cliché creux (« leader de son secteur », « dynamique et passionné »).',
    'Relie un élément RÉEL de l’entreprise (métier, outil, clientèle, localisation) à une compétence RÉELLE du candidat.',
    'Réponds uniquement en JSON : { "icebreaker": "..." }',
  ].join('\n');

  const userPrompt = `${candidateBrief}\n\n${companyResearch}`;
  const outcome = await callLlmWithFallback(systemPrompt, userPrompt, signal);
  const icebreaker = String(outcome?.parsed?.icebreaker || '').trim();
  if (!icebreaker) {
    throw new Error('Le LLM n’a pas retourné d’accroche exploitable.');
  }

  await updateCompanyFields(company.siren, { icebreaker });
  return { icebreaker, provider: outcome.provider.id };
}

function drawCandidateHeaderBlock(doc, profile, marginX, startY) {
  const fullName = `${profile?.firstName || ''} ${profile?.lastName || ''}`.trim() || 'Candidat';
  doc.font('Helvetica-Bold').fontSize(10.5).fillColor('#111827').text(fullName, marginX, startY);

  const lines = [
    profile?.addressLine || '',
    `${profile?.postalCode || ''} ${profile?.city || ''}`.trim(),
    profile?.phone || '',
    profile?.email || '',
  ].filter(Boolean);

  doc.font('Helvetica').fontSize(9.8).fillColor('#111827');
  for (const line of lines) {
    doc.text(line, marginX, doc.y + 1.5);
  }
  return doc.y;
}

function drawRecipientAndDateBlock(doc, company, profile, marginX, contentWidth, startY) {
  const companyName = company?.nom_marque || company?.raison_sociale || 'Entreprise';
  const attention = company?.contact_name
    ? `À l’attention de ${company.contact_name}`
    : 'À l’attention du service recrutement';
  const cityLine = `${company?.code_postal || ''} ${company?.commune || ''}`.trim();

  doc
    .font('Helvetica-Bold')
    .fontSize(10.5)
    .fillColor('#111827')
    .text(companyName, marginX, startY, { width: contentWidth, align: 'right' });

  doc.font('Helvetica').fontSize(9.8);
  const recipientLines = [attention, company?.adresse_postale || '', cityLine].filter(Boolean);
  for (const line of recipientLines) {
    doc.text(line, marginX, doc.y + 1.5, { width: contentWidth, align: 'right' });
  }

  const cityPrefix = profile?.city ? `${profile.city}, ` : '';
  const dateLine = `${cityPrefix}le ${formatFrenchLongDate(new Date())}`;
  doc.text(dateLine, marginX, doc.y + 14, { width: contentWidth, align: 'right' });
  return doc.y;
}

/**
 * Rend le PDF A4 exact (1 page) fidèle au modèle :
 * - Coordonnées candidat en haut à gauche
 * - Coordonnées entreprise + date en haut à droite
 * - Objet en gras
 * - Paragraphes aérés
 * - Nom en gras en bas à gauche + image de signature apposée à droite
 */
export async function renderCoverLetterPdf({
  company,
  profile,
  subject,
  salutation,
  paragraphs,
  outputPath,
}) {
  ensureDir(path.dirname(outputPath));

  const totalChars = (paragraphs || []).reduce((acc, p) => acc + String(p || '').length, 0);
  const bodyFontSize = totalChars > 2200 ? 9.1 : 9.8;
  const paragraphGap = totalChars > 2200 ? 7.5 : 10.5;
  const lineGap = totalChars > 2200 ? 1.8 : 2.5;

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margins: { top: 48, bottom: 44, left: 56, right: 56 },
      autoFirstPage: true,
    });
    const stream = fs.createWriteStream(outputPath);
    stream.on('finish', () => resolve(outputPath));
    stream.on('error', reject);
    doc.on('error', reject);
    doc.pipe(stream);

    const marginX = 56;
    const contentWidth = doc.page.width - marginX * 2;

    const leftEndY = drawCandidateHeaderBlock(doc, profile, marginX, 48);
    const rightStartY = Math.max(leftEndY + 8, 128);
    const headerEndY = drawRecipientAndDateBlock(doc, company, profile, marginX, contentWidth, rightStartY);

    const cleanSubject = String(subject || '').trim();
    const subjectText = cleanSubject.toLowerCase().startsWith('objet')
      ? cleanSubject
      : `Objet : ${cleanSubject || 'Candidature spontanée'}`;

    doc
      .font('Helvetica-Bold')
      .fontSize(10.3)
      .fillColor('#111827')
      .text(subjectText, marginX, headerEndY + 18, { width: contentWidth });

    doc
      .font('Helvetica')
      .fontSize(bodyFontSize)
      .fillColor('#111827')
      .text(salutation || 'Madame, Monsieur,', marginX, doc.y + 13, { width: contentWidth });

    doc.y += 10;
    for (const para of paragraphs || []) {
      const text = String(para || '').trim();
      if (!text) continue;
      doc
        .font('Helvetica')
        .fontSize(bodyFontSize)
        .fillColor('#111827')
        .text(text, marginX, doc.y, {
          width: contentWidth,
          align: 'left',
          lineGap,
        });
      doc.y += paragraphGap;
    }

    const fullName = `${profile?.firstName || ''} ${profile?.lastName || ''}`.trim() || 'Candidat';
    const sigY = Math.min(doc.y + 14, doc.page.height - 142);

    doc.font('Helvetica-Bold').fontSize(10.5).fillColor('#111827').text(fullName, marginX, sigY + 26);

    const signaturePath = getSignatureFilePath(profile?.signatureFilename);
    if (signaturePath) {
      try {
        doc.image(signaturePath, marginX + contentWidth * 0.42, sigY - 12, {
          fit: [245, 112],
          align: 'center',
          valign: 'center',
        });
      } catch {
        // Ignore invalid image file cleanly
      }
    }

    doc.end();
  });
}

/**
 * Passe 2 : recherche entreprise + rédaction LLM calibrée 1 page A4 + génération PDF + sauvegarde DB.
 */
export async function generateCoverLetterForCompany(company, profile, { signal = null } = {}) {
  if (!resolveActiveLlmProvider()) {
    throw new Error('Aucun provider LLM configuré. Ajoutez une clé gratuite dans Configuration.');
  }

  const candidateBrief = buildCandidateContextText(profile);
  const companyResearch = await researchCompanyForWriting(company, signal);
  const targetPoste = String(company.poste || profile?.defaultPoste || 'Poste à pourvoir').trim();
  const salutationDefault = company.contact_name
    ? `Bonjour ${company.contact_name},`
    : 'Madame, Monsieur,';

  const systemPrompt = [
    'Tu es un rédacteur senior spécialisé dans les lettres de motivation françaises sobres, crédibles et humaines.',
    'Rédige une lettre de motivation personnalisée qui tienne STRICTEMENT sur UNE page A4 (240 à 320 mots au total, 5 à 6 paragraphes fluides).',
    'RÈGLES ABSOLUES (NON NÉGOCIABLES) :',
    `1. OBJET STRICT : l’objet DOIT cibler exactement le poste visé (« ${targetPoste} ») sans JAMAIS inventer ni accoler un autre titre (interdiction absolue d’ajouter « & Architecte Logiciel », « Senior », « Expert », « Consultant », etc. s’ils ne figurent pas dans « ${targetPoste} »).`,
    '2. ZÉRO INVENTION DE POSTE OU D’EXPÉRIENCE : n’utilise QUE les intitulés exacts des postes, entreprises et compétences présents dans le CV/LinkedIn fourni. Ne qualifie JAMAIS le candidat d’« architecte », de « consultant » ou d’un autre titre qui n’est pas écrit noir sur blanc dans son CV.',
    '3. COHÉRENCE TEMPORELLE : ne te contredis jamais sur le poste actuel du candidat entre le début et la fin de la lettre.',
    '4. STYLE HUMAIN ET SOBRE : bannis totalement le jargon IA et LinkedIn creux (« à l’intersection de », « résonne avec », « irritants utilisateurs », « chaîne de valeur numérique », « écosystème moderne », « enjeux critiques », « posture de partenaire », « passionné depuis toujours », « leader incontournable »). Utilise des phrases simples, directes, concrètes et naturelles.',
    '5. Structure attendue :',
    '   - Paragraphe 1 : Ancrage géographique (si pertinent) + raison concrète et crédible de postuler chez CETTE entreprise (métier réel, produits/clients ou secteur repérés dans la recherche).',
    '   - Paragraphe 2 : Expérience actuelle/principale du candidat (avec son vrai intitulé du CV) et réalisations concrètes en lien avec le poste visé.',
    '   - Paragraphe 3 : Expérience(s) précédente(s) pertinentes issues du CV renforçant la crédibilité terrain.',
    '   - Paragraphe 4 : Compétences complémentaires et façon de travailler au quotidien (sans inventer de nouveau titre).',
    '   - Paragraphe 5 : Proposition sobre d’échange mentionnant le nom de l’entreprise.',
    '   - Paragraphe 6 : Formule de politesse française classique (« Je vous prie d’agréer, Madame, Monsieur, l’expression de mes salutations les plus sincères. »).',
    '6. Réponds UNIQUEMENT en JSON valide :',
    `{ "subject": "Candidature spontanée – ${targetPoste}", "salutation": "${salutationDefault}", "paragraphs": ["p1", "p2", "p3", "p4", "p5", "p6"] }`,
  ].join('\n');

  const userPrompt = [
    `Poste visé exact : ${targetPoste}`,
    '',
    candidateBrief || 'Profil candidat non encore analysé (utilise le poste visé ci-dessus sans rien inventer).',
    '',
    '=== DOSSIER ENTREPRISE CIBLE ===',
    companyResearch,
  ].join('\n');

  const outcome = await callLlmWithFallback(systemPrompt, userPrompt, signal);
  const parsed = outcome?.parsed;
  const paragraphs = Array.isArray(parsed?.paragraphs)
    ? parsed.paragraphs.map((p) => String(p || '').trim()).filter(Boolean)
    : [];

  if (paragraphs.length < 2) {
    throw new Error('Le LLM n’a pas pu générer une lettre complète. Réessayez ou vérifiez votre quota LLM.');
  }

  const subject =
    String(parsed.subject || '').trim() ||
    `Candidature spontanée – ${company.poste || profile?.defaultPoste || 'Poste à pourvoir'}`;
  const salutation = String(parsed.salutation || salutationDefault).trim();

  const pdfPath = getCoverLetterPdfPath(company.siren);
  await renderCoverLetterPdf({
    company,
    profile,
    subject,
    salutation,
    paragraphs,
    outputPath: pdfPath,
  });

  const saved = await upsertCoverLetter({
    siren: company.siren,
    subject,
    salutation,
    paragraphs,
    companyResearch,
    pdfFilename: path.basename(pdfPath),
    generatedBy: outcome.provider.id,
  });

  return { coverLetter: saved, pdfPath };
}

export async function saveEditedCoverLetter(company, profile, { subject, salutation, paragraphs }) {
  const cleanParagraphs = Array.isArray(paragraphs)
    ? paragraphs.map((p) => String(p || '').trim()).filter(Boolean)
    : [];
  if (cleanParagraphs.length === 0) {
    throw new Error('La lettre doit contenir au moins un paragraphe.');
  }

  const pdfPath = getCoverLetterPdfPath(company.siren);
  await renderCoverLetterPdf({
    company,
    profile,
    subject,
    salutation,
    paragraphs: cleanParagraphs,
    outputPath: pdfPath,
  });

  const existing = await getCoverLetterBySiren(company.siren);
  return upsertCoverLetter({
    siren: company.siren,
    subject,
    salutation,
    paragraphs: cleanParagraphs,
    companyResearch: existing?.companyResearch || '',
    pdfFilename: path.basename(pdfPath),
    generatedBy: existing?.generatedBy || 'manual',
  });
}

/**
 * Supprime sur disque les PDF de lettres de motivation correspondant aux fiches fournies.
 */
export function deleteCoverLetterFiles(entries = []) {
  if (!Array.isArray(entries) || entries.length === 0) return 0;
  const dir = getCoverLettersDir();
  let removed = 0;

  for (const entry of entries) {
    const siren = typeof entry === 'string' ? entry : entry?.siren || '';
    const pdfFilename = typeof entry === 'object' ? entry?.pdfFilename || '' : '';
    const candidatePath = pdfFilename
      ? path.resolve(dir, path.basename(pdfFilename))
      : getCoverLetterPdfPath(siren);
    if (!candidatePath || !candidatePath.startsWith(dir + path.sep)) continue;
    if (fs.existsSync(candidatePath)) {
      try {
        fs.unlinkSync(candidatePath);
        removed++;
      } catch {
        // Ne pas bloquer la suppression SQL sur un fichier déjà absent/verrouillé
      }
    }
  }
  return removed;
}

export async function removeCoverLetterForCompany(siren) {
  const oldFile = await deleteCoverLetter(siren);
  deleteCoverLetterFiles([{ siren, pdfFilename: oldFile }]);
  return { ok: true };
}
