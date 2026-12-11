import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const NAF_TABLE = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, './naf.json'), 'utf8')
);
const ALL_LEVEL5_NAF = Object.keys(NAF_TABLE).filter((k) => /^\d{2}\.\d{2}[A-Z]$/.test(k));

/**
 * Codes NAF considérés comme "bruit" pour une recherche d'emploi classique
 * (sociétés patrimoniales, holdings financières pures, SCI de location).
 */
export const NOISE_NAF_CODES = [
  '64.20Z', // Sociétés holding
  '70.10Z', // Sièges sociaux (souvent structures holdings sans opérationnel)
  '68.10Z', // Marchands de biens immobiliers
  '68.20A', // Location de logements (SCI)
  '68.20B', // Location de terrains et autres biens immobiliers (SCI)
  '64.30Z', // Fonds de placement
  '64.99Z', // Autres services financiers (hors assurance)
];

/**
 * 16 grandes catégories métier couvrant l'ensemble de l'économie française.
 * Les codes NAF de niveau 5 sont résolus dynamiquement depuis `naf.json`
 * afin de ne manquer aucune sous-classe INSEE.
 */
const RAW_ACTIVITY_CATEGORIES = [
  {
    id: 'tech',
    label: 'Informatique, Tech & Télécoms',
    shortLabel: 'Tech & IT',
    description: 'Développement, ESN, éditeurs logiciels, intégrateurs IT (46.51Z), hébergement, infogérance, télécoms',
    nafPrefixes: ['62.', '63.1', '58.2', '46.51', '95.11', '61.'],
  },
  {
    id: 'agences',
    label: 'Communication, Marketing, Médias & Design',
    shortLabel: 'Com, Pub & Design',
    description: 'Agences pub/digitales, marketing, design, audiovisuel, édition, médias',
    nafPrefixes: ['73.', '74.10', '59.', '60.', '58.1', '63.9'],
  },
  {
    id: 'commerce-retail',
    label: 'Commerce, Distribution & E-commerce',
    shortLabel: 'Commerce & Retail',
    description: 'Magasins, grande distribution, commerce de gros, e-commerce (47.91), automobile',
    nafPrefixes: ['45.', '46.', '47.'],
    excludePrefixes: ['46.51'],
  },
  {
    id: 'btp-artisanat',
    label: 'BTP, Construction & Artisanat',
    shortLabel: 'BTP & Construction',
    description: 'Bâtiment, travaux publics, électricité, plomberie, menuiserie, gros œuvre',
    nafSection: 'F',
    nafPrefixes: ['41.', '42.', '43.'],
  },
  {
    id: 'industrie-nautisme',
    label: 'Industrie, Fabrication & Nautisme',
    shortLabel: 'Industrie & Nautisme',
    description: 'Industrie manufacturière, agroalimentaire, mécanique, électronique, construction navale/nautique',
    nafSection: 'C',
    nafPrefixes: [
      '10.', '11.', '12.', '13.', '14.', '15.', '16.', '17.', '18.', '19.', '20.',
      '22.', '23.', '24.', '25.', '26.', '27.', '28.', '29.', '30.', '31.', '32.', '33.',
    ],
    excludePrefixes: ['32.50'],
  },
  {
    id: 'tourisme-restauration',
    label: 'Hôtellerie, Restauration & Tourisme',
    shortLabel: 'Hôtellerie & Resto',
    description: 'Restaurants, hôtels, campings, traiteurs, agences de voyages, tourisme',
    nafPrefixes: ['55.', '56.', '79.'],
  },
  {
    id: 'conseil-juridique',
    label: 'Conseil, Juridique, Compta & RH',
    shortLabel: 'Conseil, Droit & RH',
    description: 'Avocats, notaires, experts-comptables, cabinets conseil, recrutement, intérim',
    nafPrefixes: ['69.', '70.2', '78.', '74.20', '74.30', '74.90'],
  },
  {
    id: 'ingenierie-archi',
    label: 'Ingénierie, Architecture & R&D',
    shortLabel: 'Ingénierie & Archi',
    description: 'Bureaux d’études techniques, architectes, géomètres, contrôle technique, R&D',
    nafPrefixes: ['71.', '72.'],
  },
  {
    id: 'sante-social',
    label: 'Santé, Médical, Pharma & Social',
    shortLabel: 'Santé & Social',
    description: 'Cliniques, laboratoires, pharmacies, industrie pharma, matériel médical, aide à la personne',
    nafPrefixes: ['86.', '87.', '88.', '21.', '32.50'],
  },
  {
    id: 'transport-logistique',
    label: 'Transport & Logistique',
    shortLabel: 'Transport & Logist.',
    description: 'Transport routier/maritime, entreposage, fret, supply chain, messagerie',
    nafSection: 'H',
    nafPrefixes: ['49.', '50.', '51.', '52.', '53.'],
  },
  {
    id: 'banque-assurance',
    label: 'Banque, Assurance & Mutuelle',
    shortLabel: 'Banque & Assurance',
    description: 'Banques, assurances, mutuelles, courtage, gestion d’actifs',
    nafPrefixes: ['64.1', '65.', '66.'],
  },
  {
    id: 'immobilier',
    label: 'Immobilier (Agences & Promotion)',
    shortLabel: 'Immobilier',
    description: 'Agences immobilières, administrateurs de biens, syndics, promoteurs (hors SCI)',
    nafPrefixes: ['68.31', '68.32', '41.10'],
  },
  {
    id: 'education-formation',
    label: 'Éducation, Formation & Écoles',
    shortLabel: 'Formation & Écoles',
    description: 'Organismes de formation, écoles privées, enseignement supérieur, auto-écoles',
    nafSection: 'P',
    nafPrefixes: ['85.'],
  },
  {
    id: 'energie-environnement',
    label: 'Énergie, Eau & Environnement',
    shortLabel: 'Énergie & Environ.',
    description: 'Énergies renouvelables, eau, gestion des déchets, dépollution, recyclage',
    nafPrefixes: ['35.', '36.', '37.', '38.', '39.'],
  },
  {
    id: 'agriculture-mer',
    label: 'Agriculture, Viticulture & Mer',
    shortLabel: 'Agriculture & Mer',
    description: 'Exploitations agricoles, viticulture, ostréiculture, pêche, sylviculture',
    nafSection: 'A',
    nafPrefixes: ['01.', '02.', '03.'],
  },
  {
    id: 'services-culture',
    label: 'Services, Propreté, Culture & Sport',
    shortLabel: 'Services & Culture',
    description: 'Sécurité, propreté, location, événementiel, loisirs, sport, bien-être, beauté',
    nafPrefixes: ['77.', '80.', '81.', '82.', '90.', '91.', '92.', '93.', '95.2', '96.'],
  },
];

function resolveCategoryNafCodes(cat) {
  const prefixes = cat.nafPrefixes || [];
  const excludes = cat.excludePrefixes || [];
  return ALL_LEVEL5_NAF.filter((code) => {
    if (NOISE_NAF_CODES.includes(code)) return false;
    if (excludes.some((ex) => code.startsWith(ex))) return false;
    return prefixes.some((p) => code.startsWith(p));
  });
}

export const ACTIVITY_CATEGORIES = RAW_ACTIVITY_CATEGORIES.map((cat) => ({
  ...cat,
  nafCodes: resolveCategoryNafCodes(cat),
}));

export const TARGETING_PRESETS = [
  {
    id: 'pme-tous-secteurs',
    label: 'PME & ETI tous secteurs (10–250)',
    description: 'Ciblage universel : toutes les PME/ETI actives qui recrutent, hors holdings/SCI/admin.',
    categories: [],
    effectifs: ['11', '12', '21', '22', '31'],
    categoriesEntreprise: [],
    siegeOnly: false,
    excludeAdmin: true,
    excludeAssociations: true,
    excludeNoise: true,
    excludeOptout: false,
    jobMode: true,
  },
  {
    id: 'toutes-actives',
    label: 'Large : toutes entreprises (1+ & récentes)',
    description: 'Inclut dès 1 salarié + les entreprises récentes (effectif NN) pour ne rien manquer.',
    categories: [],
    effectifs: ['NN', '01', '02', '03', '11', '12', '21', '22', '31', '32', '41', '42', '51', '52', '53'],
    categoriesEntreprise: [],
    siegeOnly: false,
    excludeAdmin: true,
    excludeAssociations: true,
    excludeNoise: true,
    excludeOptout: false,
    jobMode: true,
  },
  {
    id: 'tpe-proximite',
    label: 'TPE, Commerces & Artisans (1–19)',
    description: 'Idéal pour commerces, restauration, BTP, services de proximité et petites structures.',
    categories: [],
    effectifs: ['01', '02', '03', '11'],
    categoriesEntreprise: [],
    siegeOnly: false,
    excludeAdmin: true,
    excludeAssociations: true,
    excludeNoise: true,
    excludeOptout: false,
    jobMode: true,
  },
  {
    id: 'grands-comptes',
    label: 'Grandes entreprises & ETI (50+)',
    description: 'Structures de 50 salariés et plus tous secteurs (équipes structurées, RH dédiés).',
    categories: [],
    effectifs: ['21', '22', '31', '32', '41', '42', '51', '52', '53'],
    categoriesEntreprise: [],
    siegeOnly: false,
    excludeAdmin: true,
    excludeAssociations: true,
    excludeNoise: true,
    excludeOptout: false,
    jobMode: true,
  },
  {
    id: 'tech-agences',
    label: 'Tech, IT, Agences & Digital (3+)',
    description: 'ESN, éditeurs logiciels, intégrateurs IT (46.51Z), agences digitales, design et télécoms.',
    categories: ['tech', 'agences'],
    effectifs: ['02', '03', '11', '12', '21', '22', '31', '32', '41', '42', '51', '52', '53'],
    categoriesEntreprise: [],
    siegeOnly: false,
    excludeAdmin: true,
    excludeAssociations: true,
    excludeNoise: true,
    excludeOptout: false,
    jobMode: true,
  },
  {
    id: 'custom',
    label: 'Personnalisé',
    description: 'Composez librement vos secteurs, codes NAF précis, effectifs et exclusions.',
    categories: [],
    effectifs: [],
    categoriesEntreprise: [],
    siegeOnly: false,
    excludeAdmin: true,
    excludeAssociations: true,
    excludeNoise: true,
    excludeOptout: false,
    jobMode: true,
  },
];

export const EFFECTIF_GROUPS = [
  { code: 'NN', label: 'Non rens. (récentes)' },
  { code: '00', label: '0 salarié' },
  { code: '01', label: '1–2' },
  { code: '02', label: '3–5' },
  { code: '03', label: '6–9' },
  { code: '11', label: '10–19' },
  { code: '12', label: '20–49' },
  { code: '21', label: '50–99' },
  { code: '22', label: '100–199' },
  { code: '31', label: '200–249' },
  { code: '32', label: '250–499' },
  { code: '41', label: '500–999' },
  { code: '42', label: '1 000–1 999' },
  { code: '51', label: '2 000–4 999' },
  { code: '52', label: '5 000–9 999' },
  { code: '53', label: '10 000+' },
];

/**
 * Résout la catégorie métier lisible à partir d'un code NAF (ex: "46.51Z" -> "Tech & IT").
 */
export function categorizeNaf(codeNaf) {
  if (!codeNaf) return { id: 'autre', label: 'Autre activité' };
  const upper = String(codeNaf).trim().toUpperCase();

  if (NOISE_NAF_CODES.includes(upper)) {
    return { id: 'holding-immo', label: 'Holding / Immobilier' };
  }

  for (const cat of ACTIVITY_CATEGORIES) {
    if (cat.nafCodes.includes(upper)) {
      return { id: cat.id, label: cat.shortLabel };
    }
  }

  return { id: 'autre', label: 'Autre activité' };
}

/**
 * Convertit une liste d'IDs de catégories en filtres API optimaux
 * (sections NAF quand possible + codes NAF explicites pour éviter les URLs trop longues).
 */
export function expandCategoryIdsToApiFilters(categoryIds = [], customNafCodes = []) {
  const nafCodes = new Set(customNafCodes);
  const sections = new Set();

  for (const id of categoryIds) {
    const found = ACTIVITY_CATEGORIES.find((c) => c.id === id);
    if (!found) continue;
    // Si la catégorie correspond à une section entière (> 50 codes), utiliser la section évite les URLs géantes
    if (found.nafSection && found.nafCodes.length > 45 && customNafCodes.length === 0) {
      sections.add(found.nafSection);
    } else {
      for (const code of found.nafCodes) nafCodes.add(code);
    }
  }

  // Si on a un mélange sections + codes NAF (l'API applique un ET entre section et activite_principale !),
  // alors on ne met PAS section_activite_principale en même temps : on passe tout en lots de codes NAF !
  if (sections.size > 0 && nafCodes.size > 0) {
    for (const id of categoryIds) {
      const found = ACTIVITY_CATEGORIES.find((c) => c.id === id);
      if (found) {
        for (const code of found.nafCodes) nafCodes.add(code);
      }
    }
    sections.clear();
  }

  return {
    sections: [...sections],
    nafCodes: [...nafCodes],
  };
}

export function expandCategoryIdsToNafCodes(categoryIds = []) {
  const codes = new Set();
  for (const id of categoryIds) {
    const found = ACTIVITY_CATEGORIES.find((c) => c.id === id);
    if (found) {
      for (const code of found.nafCodes) codes.add(code);
    }
  }
  return [...codes];
}
