import { categorizeNaf, NOISE_NAF_CODES } from '../data/index.js';
import { isJobEmail } from './format.js';

const LEGAL_FORM_TOKENS = new Set([
  'sas',
  'sasu',
  'sarl',
  'eurl',
  'sa',
  'sci',
  'snc',
  'scop',
  'selarl',
  'earl',
  'gaec',
  'societe',
  'etablissement',
  'etablissements',
  'ets',
]);

function stripLegalFormTokens(text) {
  return text
    .split(/\s+/)
    .filter((token) => {
      const normalized = token
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/\./g, '')
        .toLowerCase();
      return normalized.length > 0 && !LEGAL_FORM_TOKENS.has(normalized);
    })
    .join(' ');
}

const KEEP_UPPERCASE = new Set([
  'IT', 'AI', 'IA', 'RH', 'DRH', 'BTP', 'PME', 'ETI', 'ESN', 'DSI', 'CRM', 'ERP',
  'WEB', 'SEO', 'UX', 'UI', '3D', '2D', 'TV', 'FM', 'SNCF', 'MAIF', 'MAAF', 'MACIF',
  'IMA', 'EDF', 'GDF', 'BIO', 'LAB', 'PRO', 'TECH', 'DEV', 'SAS', 'SARL', 'AG2R',
]);

const LOWERCASE_WORDS = new Set(['de', 'du', 'des', 'la', 'le', 'les', 'et', 'en', 'au', 'aux', 'sur', 'sous', 'pour', 'par', 'd', 'l']);

function toSmartTitleCase(str) {
  const words = str.trim().split(/\s+/);
  return words
    .map((word, index) => {
      const cleanUpper = word.toUpperCase();
      if (KEEP_UPPERCASE.has(cleanUpper) || /^[A-Z0-9]{1,3}$/.test(cleanUpper) && /\d/.test(cleanUpper)) {
        return cleanUpper;
      }
      // Gérer les mots composés avec tiret ou apostrophe (ex: "d'atlantique", "saint-jean")
      return word
        .toLowerCase()
        .split(/([-'])/)
        .map((part, pIdx) => {
          if (part === '-' || part === "'") return part;
          if (!part) return '';
          if (KEEP_UPPERCASE.has(part.toUpperCase())) return part.toUpperCase();
          if ((index > 0 || pIdx > 0) && LOWERCASE_WORDS.has(part)) return part;
          return part.charAt(0).toUpperCase() + part.slice(1);
        })
        .join('');
    })
    .join(' ');
}

/**
 * Produit un nom de marque propre et naturel pour {{companyName}} dans mailer
 * (priorise nom commercial, retire les formes juridiques, nettoie les MAJUSCULES).
 */
function stripParentheticals(str) {
  let out = '';
  let depth = 0;
  for (const ch of String(str || '')) {
    if (ch === '(') depth++;
    else if (ch === ')' && depth > 0) depth--;
    else if (depth === 0) out += ch;
  }
  return out.trim();
}

function trimEdgeDashes(str) {
  let s = str.trim();
  while (s.length > 0 && '-–— '.includes(s[0])) s = s.slice(1);
  while (s.length > 0 && '-–— '.includes(s[s.length - 1])) s = s.slice(0, -1);
  return s.trim();
}

export function formatBrandName(raisonSociale, nomCommercial = '') {
  const preferred = (nomCommercial || raisonSociale || '').trim();
  if (!preferred) return '';

  let cleaned = trimEdgeDashes(
    stripLegalFormTokens(preferred.replace(/[()]/g, ' '))
      .replace(/\s+/g, ' ')
  );

  if (cleaned.length < 2) {
    cleaned = preferred;
  }

  // Si tout est en MAJUSCULES (classique INSEE), on passe en casse lisible
  if (cleaned === cleaned.toUpperCase() && /[A-Z]{3,}/.test(cleaned)) {
    return toSmartTitleCase(cleaned);
  }
  return cleaned;
}

/**
 * Extrait un contactName humain propre (ex: "Camille Durand") uniquement si
 * le dirigeant principal est une personne physique (jamais une holding) et
 * que l'email n'est pas un email collectif RH/recrutement.
 */
export function extractSafeContactName(dirigeantsRaw, fallbackDirigeantStr = '', email = '') {
  // Si on envoie à un email RH/recrutement générique, mieux vaut "Madame, Monsieur," que le nom du PDG
  if (email && isJobEmail(email)) return '';

  if (Array.isArray(dirigeantsRaw) && dirigeantsRaw.length > 0) {
    const person = dirigeantsRaw.find(
      (d) =>
        d &&
        d.type_dirigeant !== 'personne morale' &&
        !d.denomination &&
        d.nom &&
        !/commissaire aux comptes|liquidateur/i.test(d.qualite || '')
    );
    if (person) {
      const firstToken = (person.prenoms || '').trim().split(/\s+/)[0] || '';
      const lastName = stripParentheticals(person.nom || '');
      const combined = [firstToken, lastName].filter(Boolean).join(' ');
      if (combined) return toSmartTitleCase(combined);
    }
    return '';
  }

  // Fallback si on recharge depuis un JSON sans tableau brut `dirigeants`
  if (fallbackDirigeantStr) {
    const first = fallbackDirigeantStr.split(';')[0].trim();
    const withoutRole = stripParentheticals(first);
    // Écarter les noms de sociétés évidents
    if (
      !withoutRole ||
      /\b(holding|sas|sarl|sa|sci|groupe|financiere|financière|management|invest|what|cjp|l&c)\b/i.test(withoutRole) ||
      withoutRole.split(/\s+/).length < 2 ||
      withoutRole.split(/\s+/).length > 4
    ) {
      return '';
    }
    return toSmartTitleCase(withoutRole);
  }

  return '';
}

const EFFECTIF_WEIGHT = {
  '00': 0,
  '01': 1,
  '02': 2,
  '03': 3,
  '11': 5,
  '12': 7,
  '21': 9,
  '22': 10,
  '31': 10,
  '32': 9,
  '41': 8,
  '42': 7,
  '51': 6,
  '52': 5,
  '53': 5,
};

/**
 * Calcule un score de pertinence (0..100) et une priorité (A / B / C) pour la prospection emploi.
 */
export function scoreEntrepriseLead(entreprise, preferredCategoryIds = []) {
  let score = 0;
  const cat = categorizeNaf(entreprise.code_naf);

  // 1. Qualité du contact email (jusqu'à 45 pts)
  if (entreprise.email) {
    score += isJobEmail(entreprise.email) ? 45 : 28;
  }

  // 2. Signal fort de recrutement actif (15 pts) + détection stack tech (+15 pts)
  if (entreprise.page_recrutement) {
    score += 15;
  }
  if (entreprise.is_hiring_tech) {
    score += 15;
  }

  // 3. Site web ou téléphone présent (5 pts)
  if (entreprise.site_web) score += 5;

  // 4. Effectif adapté (jusqu'à 20 pts — sweet spot 10 à 499 salariés)
  const effWeight = EFFECTIF_WEIGHT[entreprise.tranche_effectif_code] ?? 1;
  score += effWeight * 2;

  // 5. Secteur ciblé (10 pts)
  if (preferredCategoryIds.length > 0 && preferredCategoryIds.includes(cat.id)) {
    score += 10;
  } else if (['tech', 'agences', 'conseil', 'assurance-finance', 'ecommerce'].includes(cat.id)) {
    score += 7;
  }

  // 6. Proximité géographique (5 pts)
  if (typeof entreprise.distance_km === 'number') {
    if (entreprise.distance_km <= 15) score += 5;
    else if (entreprise.distance_km <= 30) score += 3;
    else score += 1;
  }

  // Malus si holding / immo / opposition prospection
  if (NOISE_NAF_CODES.includes((entreprise.code_naf || '').toUpperCase())) {
    score -= 25;
  }

  score = Math.max(0, Math.min(100, Math.round(score)));

  let priorite = 'C';
  if ((score >= 65 && entreprise.email) || (entreprise.is_hiring_tech && entreprise.email)) {
    priorite = 'A';
  } else if (score >= 40 && entreprise.email) {
    priorite = 'B';
  }

  return {
    secteur_id: cat.id,
    secteur: cat.label,
    score,
    priorite,
  };
}

/**
 * Enrichit les métadonnées de ciblage / formatage `mailer` sur un objet entreprise.
 */
export function applyTargetingMetadata(entreprise, options = {}) {
  const { preferredCategoryIds = [], dirigeantsRaw = null, poste = '' } = options;
  const scoring = scoreEntrepriseLead(entreprise, preferredCategoryIds);
  const brandName = entreprise.nom_marque || formatBrandName(entreprise.raison_sociale, entreprise.nom_commercial);
  const contactName =
    entreprise.contact_name !== undefined && entreprise.contact_name !== ''
      ? entreprise.contact_name
      : extractSafeContactName(dirigeantsRaw, entreprise.dirigeant, entreprise.email);

  return {
    ...entreprise,
    nom_marque: brandName,
    contact_name: contactName,
    poste: entreprise.poste || poste || '',
    secteur_id: scoring.secteur_id,
    secteur: scoring.secteur,
    score: scoring.score,
    priorite: scoring.priorite,
  };
}

export function isNoiseCompany(codeNaf) {
  return NOISE_NAF_CODES.includes((codeNaf || '').trim().toUpperCase());
}
