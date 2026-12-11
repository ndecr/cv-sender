import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatEffectif } from '../data/index.js';

export const JOB_EMAIL_EXACT_REGEX =
  /^(rh|drh|hr|recrutement|recrute|job|jobs|career|careers|carriere|carrieres|candidature|candidatures|talent|talents|embauche|emploi|emplois)$/;

export const JOB_EMAIL_PARTIAL_REGEX =
  /recrut|candidat|talent|carriere|career|emploi|embauche|(^|[._-])(rh|drh|hr|jobs?)([._-]|$)/;

export function isJobEmail(email) {
  if (!email) return false;
  const local = String(email).toLowerCase().split('@')[0] || '';
  return JOB_EMAIL_EXACT_REGEX.test(local) || JOB_EMAIL_PARTIAL_REGEX.test(local);
}
import { applyTargetingMetadata } from './targeting.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const NAF_TABLE = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, '../data/naf.json'), 'utf8')
);

const EARTH_RADIUS_KM = 6371;

/**
 * Calcule la distance Haversine (en km) entre deux coordonnées GPS.
 */
export function haversineKm(lat1, lon1, lat2, lon2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Normalise une chaîne pour comparaison (minuscules, sans accents ni ponctuation).
 */
export function normalizeText(str) {
  if (!str) return '';
  return String(str)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Résout le libellé complet d'un code NAF rév. 2 (ex: "62.01Z" -> "Programmation informatique").
 */
export function getNafLabel(codeNaf) {
  if (!codeNaf) return '';
  const cleaned = String(codeNaf).trim().toUpperCase();
  if (NAF_TABLE[cleaned]) return NAF_TABLE[cleaned];
  // Fallback si code sans point (ex: "6201Z" -> "62.01Z")
  if (/^\d{4}[A-Z]$/.test(cleaned)) {
    const dotted = `${cleaned.slice(0, 2)}.${cleaned.slice(2)}`;
    if (NAF_TABLE[dotted]) return NAF_TABLE[dotted];
  }
  return '';
}

const LEADER_PRIORITY = [
  /pr[eé]sident(?!.*suppl)/i,
  /g[eé]rant/i,
  /directeur g[eé]n[eé]ral(?!.*d[eé]l[eé]gu)/i,
  /directeur/i,
  /entrepreneur/i,
  /associ[eé]/i,
  /administrateur/i,
];

const EXCLUDED_LEADER_ROLES = /commissaire aux comptes|liquidateur|mandataire ad hoc/i;

function leaderScore(qualite) {
  if (!qualite) return 50;
  if (EXCLUDED_LEADER_ROLES.test(qualite)) return 999;
  for (let i = 0; i < LEADER_PRIORITY.length; i++) {
    if (LEADER_PRIORITY[i].test(qualite)) return i;
  }
  return 20;
}

/**
 * Formate proprement le(s) dirigeant(s) principaux d'une entreprise.
 */
export function formatDirigeants(dirigeants, maxCount = 3) {
  if (!Array.isArray(dirigeants) || dirigeants.length === 0) return '';

  const ranked = dirigeants
    .map((d) => {
      const score = leaderScore(d.qualite);
      let label;
      if (d.type_dirigeant === 'personne morale' || d.denomination) {
        label = (d.denomination || '').trim();
      } else {
        const prenoms = (d.prenoms || '').trim();
        const nom = (d.nom || '').trim();
        label = [prenoms, nom].filter(Boolean).join(' ');
      }
      if (!label) return null;
      const qualite = (d.qualite || '').trim();
      return {
        score,
        text: qualite && qualite.toLowerCase() !== 'autre' ? `${label} (${qualite})` : label,
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.score - b.score);

  // On ignore les commissaires aux comptes si on a déjà au moins un vrai dirigeant
  const withoutAuditors = ranked.filter((item) => item.score < 999);
  const selected = (withoutAuditors.length > 0 ? withoutAuditors : ranked)
    .slice(0, maxCount)
    .map((item) => item.text);

  // Déduplication
  return [...new Set(selected)].join(' ; ');
}

/**
 * Normalise un numéro de téléphone français vers "0X XX XX XX XX".
 */
export function normalizeFrenchPhone(raw) {
  if (!raw) return '';
  let digits = String(raw).replace(/[^\d+]/g, '');
  if (digits.startsWith('0033')) {
    digits = '0' + digits.slice(4);
  } else if (digits.startsWith('+33')) {
    digits = '0' + digits.slice(3);
  } else if (digits.startsWith('33') && digits.length === 11) {
    digits = '0' + digits.slice(2);
  }
  digits = digits.replace(/\D/g, '');
  if (!/^0[1-9]\d{8}$/.test(digits)) return '';
  // Exclure les faux numéros évidents (0000000000, 0123456789, etc.)
  if (/^0\d(\d)\1{7}$/.test(digits) || digits === '0123456789') return '';
  return digits.replace(/(\d{2})(?=\d)/g, '$1 ').trim();
}

/**
 * Choisit le meilleur établissement (siège ou établissement actif le plus proche dans le rayon)
 * et construit l'objet entreprise normalisé.
 */
export function mapEntrepriseRecord(raw, origin, radiusKm, options = {}) {
  const { siegeOnly = false } = options;
  const candidates = [];

  const evalEtab = (etab, isSiege) => {
    if (!etab) return null;
    if (etab.etat_administratif && etab.etat_administratif !== 'A') return null;
    const lat = Number.parseFloat(etab.latitude);
    const lon = Number.parseFloat(etab.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
    const distance = haversineKm(origin.lat, origin.lon, lat, lon);
    if (distance > radiusKm) return null;
    return { etab, isSiege, lat, lon, distance };
  };

  const siegeMatch = evalEtab(raw.siege, true);
  if (siegeMatch) {
    candidates.push(siegeMatch);
  }

  if (!siegeOnly && Array.isArray(raw.matching_etablissements)) {
    for (const etab of raw.matching_etablissements) {
      const m = evalEtab(etab, Boolean(etab.est_siege));
      if (m) candidates.push(m);
    }
  }

  if (candidates.length === 0) return null;

  // Priorité : le siège s'il est dans le rayon, sinon l'établissement actif le plus proche
  candidates.sort((a, b) => {
    if (a.isSiege !== b.isSiege) return a.isSiege ? -1 : 1;
    return a.distance - b.distance;
  });

  const best = candidates[0];
  const etab = best.etab;

  const codeNaf = etab.activite_principale || raw.activite_principale || '';
  const libelleNaf = getNafLabel(codeNaf);
  const activite = libelleNaf ? `${codeNaf} - ${libelleNaf}` : codeNaf;

  const trancheCode =
    (raw.tranche_effectif_salarie && raw.tranche_effectif_salarie !== 'NN'
      ? raw.tranche_effectif_salarie
      : etab.tranche_effectif_salarie) || 'NN';

  const enseigne =
    etab.nom_commercial ||
    (Array.isArray(etab.liste_enseignes) && etab.liste_enseignes[0]) ||
    '';

  const raisonSociale = (raw.nom_raison_sociale || raw.nom_complet || '').trim();
  const nomComplet = (raw.nom_complet || raisonSociale).trim();

  const record = {
    siren: raw.siren || '',
    siret: etab.siret || raw.siege?.siret || '',
    raison_sociale: raisonSociale || nomComplet,
    nom_commercial: enseigne && enseigne.toUpperCase() !== raisonSociale.toUpperCase() ? enseigne : '',
    dirigeant: formatDirigeants(raw.dirigeants),
    code_naf: codeNaf,
    activite,
    email: '',
    telephone: '',
    site_web: '',
    page_recrutement: '',
    adresse_postale: (etab.adresse || etab.geo_adresse || '').trim(),
    code_postal: (etab.code_postal || '').trim(),
    commune: (etab.libelle_commune || '').trim(),
    effectif: formatEffectif(trancheCode),
    tranche_effectif_code: trancheCode,
    categorie_entreprise: raw.categorie_entreprise || '',
    date_creation: raw.date_creation || etab.date_creation || '',
    est_siege_dans_rayon: best.isSiege ? 'oui' : 'non',
    distance_km: Number(best.distance.toFixed(2)),
    latitude: best.lat,
    longitude: best.lon,
    opposition_prospection: raw.opposition_diffusion_commerciale ? 'oui' : 'non',
    source_contact: '',
  };

  return applyTargetingMetadata(record, {
    dirigeantsRaw: raw.dirigeants,
    preferredCategoryIds: options.preferredCategoryIds || [],
    poste: options.poste || '',
  });
}
