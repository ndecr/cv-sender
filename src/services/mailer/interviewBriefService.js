import {
  getCompanyBySiren,
  getCoverLetterBySiren,
  getSenderProfile,
  saveCompanyInterviewBrief,
} from '../../models/index.js';
import { callLlmWithFallback, resolveActiveLlmProvider } from '../enrichment/llmExtractorService.js';
import { buildCandidateContextText } from './candidateProfileService.js';
import { researchCompanyForWriting } from './coverLetterService.js';

function normalizeInterviewBrief(raw, providerId) {
  const likelyQuestions = Array.isArray(raw?.likelyQuestions)
    ? raw.likelyQuestions
        .map((q) => {
          if (typeof q === 'string') return { question: q.trim(), suggestedAnswer: '' };
          return {
            question: String(q?.question || '').trim(),
            suggestedAnswer: String(q?.suggestedAnswer || q?.answer || '').trim(),
          };
        })
        .filter((q) => q.question)
        .slice(0, 6)
    : [];

  return {
    companySummary: String(raw?.companySummary || '').trim(),
    pitch30s: String(raw?.pitch30s || '').trim(),
    keyArguments: Array.isArray(raw?.keyArguments) ? raw.keyArguments.map(String).filter(Boolean).slice(0, 6) : [],
    likelyQuestions,
    questionsToAsk: Array.isArray(raw?.questionsToAsk)
      ? raw.questionsToAsk.map(String).filter(Boolean).slice(0, 6)
      : [],
    watchouts: Array.isArray(raw?.watchouts) ? raw.watchouts.map(String).filter(Boolean).slice(0, 5) : [],
    generatedBy: providerId || 'fallback',
    generatedAt: new Date().toISOString(),
  };
}

function buildFallbackInterviewBrief(company, profile) {
  const brand = company.nom_marque || company.raison_sociale;
  const poste = company.poste || profile?.defaultPoste || 'le poste visé';
  return normalizeInterviewBrief(
    {
      companySummary: `${brand} évolue dans le secteur ${company.secteur || 'local'} (${company.activite || 'activité non précisée'}) à ${company.commune || 'proximité'}.`,
      pitch30s: `Je suis ${profile?.senderName || 'candidat'}, spécialisé sur les sujets liés au poste de ${poste}. Je m’intéresse particulièrement à ${brand} pour son ancrage local et son activité.`,
      keyArguments: [
        `Adéquation directe avec le poste de ${poste}.`,
        'Connaissance du tissu économique local et disponibilité rapide.',
        'Expériences concrètes et autonomie opérationnelle démontrées sur le CV.',
      ],
      likelyQuestions: [
        {
          question: `Pourquoi souhaitez-vous rejoindre ${brand} ?`,
          suggestedAnswer: 'Reliez leur activité concrète à un projet ou une compétence forte de votre CV.',
        },
        {
          question: 'Pouvez-vous présenter une réalisation dont vous êtes particulièrement fier ?',
          suggestedAnswer: 'Utilisez la méthode STAR : Situation, Tâche, Action menée, Résultat mesurable.',
        },
        {
          question: 'Quelles sont vos prétentions salariales et votre disponibilité ?',
          suggestedAnswer: 'Donnez une fourchette réaliste alignée sur le marché local et votre date de disponibilité.',
        },
      ],
      questionsToAsk: [
        'Quels seront les 2 ou 3 enjeux prioritaires des 6 premiers mois sur ce poste ?',
        'Comment est organisée l’équipe au quotidien ?',
        'Quelles sont les prochaines étapes du processus de recrutement ?',
      ],
      watchouts: [
        'Relire le site web et l’actualité récente de l’entreprise la veille de l’entretien.',
        'Préparer 2 exemples chiffrés tirés de vos expériences récentes.',
      ],
    },
    'fallback'
  );
}

export async function getInterviewBriefForCompany(siren) {
  const company = await getCompanyBySiren(siren);
  if (!company) throw new Error('Entreprise introuvable.');
  return {
    siren: company.siren,
    companyName: company.nom_marque || company.raison_sociale,
    brief: company.interview_brief || null,
  };
}

/**
 * Génère (ou régénère) une fiche complète de préparation d'entretien IA pour une entreprise.
 */
export async function generateInterviewBriefForCompany(siren, { signal = null } = {}) {
  const [company, profile, coverLetter] = await Promise.all([
    getCompanyBySiren(siren),
    getSenderProfile(),
    getCoverLetterBySiren(siren),
  ]);
  if (!company) throw new Error('Entreprise introuvable.');

  if (!resolveActiveLlmProvider()) {
    const fallback = buildFallbackInterviewBrief(company, profile);
    await saveCompanyInterviewBrief(company.siren, fallback);
    return { siren: company.siren, companyName: company.nom_marque || company.raison_sociale, brief: fallback };
  }

  const [research, candidateContext] = await Promise.all([
    researchCompanyForWriting(company, signal),
    Promise.resolve(buildCandidateContextText(profile)),
  ]);

  const brand = company.nom_marque || company.raison_sociale;
  const poste = company.poste || profile?.defaultPoste || 'le poste visé';
  const offersList = Array.isArray(company.job_offers)
    ? company.job_offers.map((o) => `${o.title} (${o.contractType || ''})`).join(' | ')
    : '';
  const offersText = offersList ? `\nOffres actives repérées : ${offersList}` : '';
  const letterText = coverLetter?.paragraphs?.length
    ? `\nLettre de motivation envoyée :\n${coverLetter.paragraphs.join('\n')}`
    : '';

  const systemPrompt = [
    'Tu es un coach carrière senior qui prépare un candidat français à un entretien d’embauche.',
    'RÈGLE ABSOLUE : ne jamais inventer d’expérience absente du CV/LinkedIn du candidat.',
    'Réponds UNIQUEMENT en JSON valide respectant exactement ce schéma :',
    '{',
    '  "companySummary": "Synthèse claire en 3-4 phrases de l’entreprise, son marché et ses enjeux probables",',
    '  "pitch30s": "Pitch de présentation orale de 30 secondes sur-mesure à la 1re personne",',
    '  "keyArguments": ["4 à 5 arguments clés reliant un fait précis du CV à un besoin de l’entreprise"],',
    '  "likelyQuestions": [',
    '    { "question": "Question probable du recruteur", "suggestedAnswer": "Piste de réponse concrète basée sur le parcours" }',
    '  ],',
    '  "questionsToAsk": ["5 questions intelligentes et précises à poser au recruteur"],',
    '  "watchouts": ["3 points de vigilance ou éléments à vérifier avant l’entretien"]',
    '}',
  ].join('\n');

  const userPrompt = [
    `Entreprise : ${brand}`,
    `Poste visé : ${poste}`,
    `Secteur : ${company.secteur || ''} — ${company.activite || ''}`,
    `Localisation : ${company.commune || ''} (${company.effectif || 'effectif NC'})`,
    company.notes ? `Notes candidat : ${company.notes}` : '',
    offersText,
    `\n=== RECHERCHE ENTREPRISE ===\n${research}`,
    `\n=== PROFIL CANDIDAT ===\n${candidateContext || 'Non renseigné'}`,
    letterText,
  ]
    .filter(Boolean)
    .join('\n');

  const outcome = await callLlmWithFallback(systemPrompt, userPrompt, signal);
  const brief = outcome?.parsed
    ? normalizeInterviewBrief(outcome.parsed, outcome.provider.id)
    : buildFallbackInterviewBrief(company, profile);

  await saveCompanyInterviewBrief(company.siren, brief);
  return {
    siren: company.siren,
    companyName: brand,
    brief,
  };
}
