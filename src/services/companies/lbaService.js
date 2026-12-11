import crypto from 'node:crypto';
import {
  attachJobOffersToCompany,
  createSearchRun,
  insertCompanyActivity,
  upsertCompanies,
} from '../../models/index.js';
import { categorizeNaf } from '../../data/index.js';
import {
  fetchWithRetry,
  formatBrandName,
  haversineKm,
  normalizeFrenchPhone,
  normalizeText,
} from '../../utils/index.js';
import { isValidEmail } from '../mailer/mailerService.js';
import { computeEmailTrustScore } from '../enrichment/emailReliabilityService.js';

const LBA_SEARCH_URL = 'https://api.apprentissage.beta.gouv.fr/api/job/v1/search';
const DEFAULT_TECH_ROMES = 'M1805,M1802,M1806,M1810,E1104';

export function getLbaStatus() {
  return {
    configured: Boolean(process.env.LBA_API_KEY?.trim()),
  };
}

async function resolveInseeOrigin(codePostal, signal = null) {
  const cp = String(codePostal || '').trim();
  if (!/^\d{5}$/.test(cp)) {
    throw new Error(`Code postal invalide : "${cp}" (5 chiffres attendus).`);
  }
  const res = await fetchWithRetry(
    `https://geo.api.gouv.fr/communes?codePostal=${cp}&fields=nom,code,centre,population`,
    { timeoutMs: 12000, signal }
  );
  if (!res.ok) {
    throw new Error(`Impossible de résoudre ${cp} via geo.api.gouv.fr (HTTP ${res.status}).`);
  }
  const list = await res.json();
  if (!Array.isArray(list) || list.length === 0) {
    throw new Error(`Aucune commune trouvée pour le code postal ${cp}.`);
  }
  list.sort((a, b) => (b.population || 0) - (a.population || 0));
  const best = list[0];
  const [lon, lat] = best.centre?.coordinates || [null, null];
  return {
    codePostal: cp,
    codeInsee: best.code,
    commune: best.nom,
    lat,
    lon,
  };
}

function buildLbaSyntheticSiren(name, cp) {
  const hash = crypto
    .createHash('sha1')
    .update(`${normalizeText(name)}|${String(cp || '').trim()}`)
    .digest('hex')
    .slice(0, 10)
    .toUpperCase();
  return `LBA-${hash}`;
}

function extractRawItemsFromLbaPayload(payload) {
  const items = [];
  const pushAll = (arr, kind) => {
    if (!Array.isArray(arr)) return;
    for (const item of arr) items.push({ item, kind });
  };

  pushAll(payload?.jobs, 'job');
  pushAll(payload?.recruiters, 'company');
  pushAll(payload?.lbaJobs?.results, 'job');
  pushAll(payload?.partnerJobs?.results, 'job');
  pushAll(payload?.peJobs?.results, 'job');
  pushAll(payload?.lbaCompanies?.results, 'company');
  return items;
}

function mapSingleLbaEntry(item, kind, origin) {
  const rawName = String(item?.company?.name || item?.workplace?.brand || item?.workplace?.legal_name || '').trim();
  if (!rawName || /^confidentiel|anonyme$/i.test(rawName)) return null;

  const siret = String(item?.company?.siret || item?.workplace?.siret || '').replace(/\D/g, '');
  const postalCode = String(
    item?.place?.zipCode || item?.workplace?.location?.address?.split(/\s+/).find((t) => /^\d{5}$/.test(t)) || origin?.codePostal || ''
  ).trim();
  const siren = siret.length >= 9 ? siret.slice(0, 9) : buildLbaSyntheticSiren(rawName, postalCode);
  const commune = String(item?.place?.city || item?.workplace?.location?.city || origin?.commune || '').trim();
  const address = String(item?.place?.fullAddress || item?.workplace?.location?.address || `${postalCode} ${commune}`).trim();

  const rawEmail = String(item?.contact?.email || item?.apply?.email || '').trim().toLowerCase();
  const email = isValidEmail(rawEmail) ? rawEmail : '';
  const phone = normalizeFrenchPhone(item?.contact?.phone || item?.apply?.phone || '') || '';
  const naf = String(item?.nafs?.[0]?.code || item?.workplace?.domain?.naf?.code || '').trim();
  const cat = categorizeNaf(naf);

  const lat = Number(item?.place?.latitude ?? item?.workplace?.location?.geopoint?.coordinates?.[1]);
  const lon = Number(item?.place?.longitude ?? item?.workplace?.location?.geopoint?.coordinates?.[0]);
  const hasCoords = Number.isFinite(lat) && Number.isFinite(lon);
  const distanceKm =
    hasCoords && origin?.lat != null && origin?.lon != null
      ? Number(haversineKm(origin.lat, origin.lon, lat, lon).toFixed(2))
      : Number(item?.place?.distance || 0);

  const title = String(item?.title || item?.offer?.title || '').trim();
  const url = String(item?.url || item?.apply?.url || '').trim();
  const trust = computeEmailTrustScore({
    email,
    siteWeb: '',
    companyName: rawName,
    verificationStatus: email ? 'mx_only' : 'unknown',
    mxValid: email ? true : null,
    sourceContact: 'lba',
  });

  const company = {
    siren,
    siret: siret.length === 14 ? siret : '',
    raison_sociale: rawName,
    nom_commercial: rawName,
    nom_marque: formatBrandName(rawName),
    dirigeant: String(item?.contact?.name || '').trim(),
    contact_name: String(item?.contact?.name || '').trim(),
    poste: title,
    code_naf: naf,
    activite: String(item?.nafs?.[0]?.label || item?.workplace?.domain?.naf?.label || 'Fort potentiel d’embauche (LBA)').trim(),
    secteur_id: cat.id,
    secteur: cat.label,
    score: email ? 86 : 68,
    priorite: email ? 'A' : 'B',
    email,
    all_emails: email ? [email] : [],
    mx_valid: email ? true : null,
    email_verification_status: email ? 'mx_only' : 'unknown',
    email_trust_score: trust.score,
    email_trust_grade: trust.grade,
    telephone: phone,
    site_web: String(item?.company?.url || item?.workplace?.website || '').trim(),
    page_recrutement: url,
    linkedin_url: '',
    detected_keywords: [kind === 'job' ? 'Offre LBA' : 'Fort potentiel embauche (DSN/LBA)'],
    is_hiring_tech: true,
    adresse_postale: address,
    code_postal: postalCode,
    commune,
    effectif: String(item?.company?.size || item?.workplace?.size || '').trim(),
    tranche_effectif_code: 'NN',
    categorie_entreprise: '',
    date_creation: '',
    est_siege_dans_rayon: 'oui',
    distance_km: distanceKm,
    latitude: hasCoords ? lat : null,
    longitude: hasCoords ? lon : null,
    opposition_prospection: 'non',
    source_contact: email ? 'lba' : 'lba-potentiel',
    status: 'new',
    notes:
      kind === 'job'
        ? `Offre La Bonne Alternance : ${title}`
        : 'Entreprise à fort potentiel d’embauche identifiée par La Bonne Alternance (données DSN/DPAE).',
  };

  const offer = title
    ? {
        id: String(item?.id || item?.identifier?.id || title),
        title,
        contractType: String(item?.job?.contractType || item?.contract?.type || 'Emploi / Alternance').trim(),
        salary: '',
        location: commune,
        url,
        publishedAt: item?.job?.creationDate || new Date().toISOString(),
        source: 'lba',
      }
    : null;

  return { company, offer };
}

/**
 * Parse une réponse brute de l'API La Bonne Alternance en entreprises + offres structurées.
 */
export function mapLbaResponseToCompanies(payload, origin = null) {
  const rawItems = extractRawItemsFromLbaPayload(payload);
  const bySiren = new Map();

  for (const { item, kind } of rawItems) {
    const mapped = mapSingleLbaEntry(item, kind, origin);
    if (!mapped) continue;
    const prev = bySiren.get(mapped.company.siren);
    if (prev) {
      if (mapped.offer) prev.offers.push(mapped.offer);
      if (!prev.company.email && mapped.company.email) prev.company.email = mapped.company.email;
    } else {
      bySiren.set(mapped.company.siren, {
        company: mapped.company,
        offers: mapped.offer ? [mapped.offer] : [],
      });
    }
  }

  return [...bySiren.values()];
}

/**
 * Collecte les offres et entreprises à fort potentiel d'embauche via l'API officielle La Bonne Alternance.
 */
export async function collectLbaCompanies({
  codePostal,
  radiusKm = 30,
  romes = DEFAULT_TECH_ROMES,
  signal = null,
  onLog = () => {},
  onProgress = () => {},
}) {
  const apiKey = (process.env.LBA_API_KEY || '').trim();
  if (!apiKey) {
    throw new Error(
      'Clé LBA_API_KEY manquante. Créez une clé gratuite sur api.apprentissage.beta.gouv.fr et ajoutez-la dans Configuration.'
    );
  }

  onLog(`Résolution commune INSEE pour ${codePostal}…`);
  const origin = await resolveInseeOrigin(codePostal, signal);
  onProgress({ step: 'geo', percent: 20, message: `${origin.commune} (${origin.codeInsee})` });

  const safeRadius = Math.max(10, Math.min(100, Math.round(Number(radiusKm) || 30)));
  const cleanRomes = String(romes || DEFAULT_TECH_ROMES)
    .split(/[\s,;]+/)
    .map((r) => r.trim().toUpperCase())
    .filter(Boolean)
    .join(',');

  const params = new URLSearchParams({
    romes: cleanRomes || DEFAULT_TECH_ROMES,
    latitude: String(origin.lat),
    longitude: String(origin.lon),
    radius: String(safeRadius),
    insee: origin.codeInsee,
  });

  onLog(`Interrogation API La Bonne Alternance (ROME: ${cleanRomes}, rayon ${safeRadius} km)…`);
  const res = await fetchWithRetry(`${LBA_SEARCH_URL}?${params.toString()}`, {
    timeoutMs: 20000,
    retries: 1,
    signal,
    headers: {
      Authorization: `Bearer ${apiKey}`,
      Accept: 'application/json',
    },
  });

  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`API La Bonne Alternance HTTP ${res.status} : ${txt.slice(0, 140)}`);
  }

  const payload = await res.json();
  const entries = mapLbaResponseToCompanies(payload, origin);
  onProgress({ step: 'parse', percent: 65, message: `${entries.length} entreprises LBA trouvées` });

  if (entries.length === 0) {
    return {
      run: null,
      origin,
      companiesSaved: 0,
      emailsFound: 0,
      message: 'Aucune entreprise trouvée sur La Bonne Alternance pour ces codes ROME / ce rayon.',
    };
  }

  const companies = entries.map((e) => e.company);
  const emailsFound = companies.filter((c) => Boolean(c.email)).length;

  const run = await createSearchRun({
    codePostal: origin.codePostal,
    communeOrigine: origin.commune,
    rayonKm: safeRadius,
    preset: 'lba',
    filters: { source: 'lba', romes: cleanRomes },
    origin,
    totalFound: companies.length,
  });

  await upsertCompanies(companies, run.id, { overwriteEnriched: false });

  for (const entry of entries) {
    if (entry.offers.length > 0) {
      await attachJobOffersToCompany(entry.company.siren, entry.offers, {
        boostScore: 20,
        suggestedPoste: entry.offers[0]?.title || '',
      });
    }
    await insertCompanyActivity({
      companySiren: entry.company.siren,
      type: 'job_offer',
      title: `La Bonne Alternance : ${entry.offers[0]?.title || 'Fort potentiel d’embauche'}`,
      content: entry.company.notes,
      metadata: { source: 'lba' },
    }).catch(() => {});
  }

  onProgress({ step: 'done', percent: 100, message: `${companies.length} entreprises (${emailsFound} emails directs)` });
  onLog(`Terminé : ${companies.length} entreprises LBA importées (${emailsFound} emails directs).`);

  return {
    run,
    origin,
    companiesSaved: companies.length,
    emailsFound,
    message: `${companies.length} entreprise(s) à fort potentiel importées via La Bonne Alternance (${emailsFound} emails directs).`,
  };
}
