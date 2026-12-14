import crypto from 'node:crypto';
import {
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

const FT_TOKEN_URL =
  'https://entreprise.francetravail.fr/connexion/oauth2/access_token?realm=%2Fpartenaire';
const LBB_SEARCH_URL = 'https://api.francetravail.io/partenaire/labonneboite/v2/recherche';
const LBB_SCOPES = ['api_labonneboitev2 search office', 'api_labonneboitev2'];
const DEFAULT_TECH_ROMES = 'M1805,M1802,M1806';

let cachedToken = { accessToken: '', expiresAt: 0 };

export function getLaBonneBoiteStatus() {
  const clientId = (process.env.FRANCE_TRAVAIL_CLIENT_ID || '').trim();
  const clientSecret = (process.env.FRANCE_TRAVAIL_CLIENT_SECRET || '').trim();
  return {
    configured: Boolean(clientId && clientSecret),
  };
}

export function resetLaBonneBoiteTokenCache() {
  cachedToken = { accessToken: '', expiresAt: 0 };
}

async function resolveInseeOrigin(codePostal, signal = null) {
  const cp = String(codePostal || '').trim();
  if (!/^\d{5}$/.test(cp)) {
    throw new Error(`Code postal invalide : ${cp} (5 chiffres attendus).`);
  }
  const res = await fetchWithRetry(
    `https://geo.api.gouv.fr/communes?codePostal=${cp}&fields=nom,code,centre,population`,
    { timeoutMs: 12000, signal }
  );
  if (!res.ok) {
    throw new Error(`Impossible de résoudre la commune INSEE pour ${cp} (HTTP ${res.status}).`);
  }
  const list = await res.json();
  if (!Array.isArray(list) || list.length === 0) {
    throw new Error(`Aucune commune trouvée pour le code postal ${cp}.`);
  }
  list.sort((a, b) => (b.population || 0) - (a.population || 0));
  const best = list[0];
  const [lon, lat] = best.centre?.coordinates || [null, null];
  return {
    codeInsee: best.code,
    commune: best.nom,
    lat,
    lon,
    codePostal: cp,
  };
}

async function requestLbbTokenForScope(clientId, clientSecret, scope, signal) {
  const body = new URLSearchParams({
    grant_type: 'client_credentials',
    client_id: clientId,
    client_secret: clientSecret,
    scope,
  });

  const res = await fetchWithRetry(FT_TOKEN_URL, {
    method: 'POST',
    timeoutMs: 15000,
    retries: 0,
    signal,
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });

  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    return { ok: false, status: res.status, text: txt };
  }
  const json = await res.json();
  return {
    ok: true,
    accessToken: json.access_token || '',
    expiresIn: Number(json.expires_in) || 1400,
  };
}

async function getLaBonneBoiteAccessToken(signal = null) {
  if (cachedToken.accessToken && Date.now() < cachedToken.expiresAt - 30_000) {
    return cachedToken.accessToken;
  }
  const clientId = (process.env.FRANCE_TRAVAIL_CLIENT_ID || '').trim();
  const clientSecret = (process.env.FRANCE_TRAVAIL_CLIENT_SECRET || '').trim();
  if (!clientId || !clientSecret) {
    throw new Error(
      'API France Travail non configurée. Renseignez FRANCE_TRAVAIL_CLIENT_ID et FRANCE_TRAVAIL_CLIENT_SECRET dans Configuration.'
    );
  }

  let lastError = null;
  for (const scope of LBB_SCOPES) {
    const attempt = await requestLbbTokenForScope(clientId, clientSecret, scope, signal);
    if (attempt.ok && attempt.accessToken) {
      cachedToken = {
        accessToken: attempt.accessToken,
        expiresAt: Date.now() + attempt.expiresIn * 1000,
      };
      return cachedToken.accessToken;
    }
    lastError = attempt;
  }

  throw new Error(
    `Authentification La Bonne Boîte v2 refusée (HTTP ${lastError?.status || 403}). Vérifiez que l’API « La Bonne Boîte v2 » est bien ajoutée à votre application sur francetravail.io (${String(lastError?.text || '').slice(0, 120)}).`
  );
}

function buildSyntheticSiren(name, postalCode) {
  const digest = crypto
    .createHash('sha1')
    .update(`${normalizeText(name)}|${String(postalCode || '').trim()}`)
    .digest('hex')
    .slice(0, 10)
    .toUpperCase();
  return `LBB-${digest}`;
}

function parseHiringPotential(item) {
  const numeric = Number(item?.hiring_potential ?? item?.score ?? item?.stars ?? 0);
  if (Number.isFinite(numeric) && numeric > 0) {
    if (numeric <= 5) return Math.round(numeric * 20);
    return Math.min(100, Math.round(numeric));
  }
  const label = normalizeText(item?.potentiel_embauche || '');
  if (label.includes('fort') || label.includes('eleve')) return 85;
  if (label.includes('moyen')) return 65;
  return 70;
}

function formatHeadcount(item) {
  if (item?.headcount_text || item?.nombre_salarie) {
    return String(item.headcount_text || item.nombre_salarie).trim();
  }
  const min = Number(item?.headcount_min);
  const max = Number(item?.headcount_max);
  if (Number.isFinite(min) && Number.isFinite(max) && max > 0) {
    return `${min} à ${max} salariés`;
  }
  return '';
}

function extractLbbCoordinates(item) {
  const lat = Number(item?.location?.lat ?? item?.latitude ?? item?.lat);
  const lon = Number(item?.location?.lon ?? item?.longitude ?? item?.lon);
  return {
    lat: Number.isFinite(lat) ? lat : null,
    lon: Number.isFinite(lon) ? lon : null,
  };
}

function extractLbbEmail(item) {
  const raw = String(item?.email || item?.contact?.email || '').trim().toLowerCase();
  return isValidEmail(raw) ? raw : '';
}

function extractLbbWebsite(item) {
  const raw = String(item?.website || item?.site_web || item?.url || '').trim();
  if (!raw || raw.includes('francetravail.fr')) return '';
  return /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
}

/**
 * Convertit une entrée brute de l'API La Bonne Boîte v2 en fiche entreprise normalisée.
 */
export function mapLaBonneBoiteEntryToCompany(item, origin = null) {
  const rawName = String(
    item?.company_name || item?.name || item?.raison_sociale || item?.office_name || item?.enseigne || ''
  ).trim();
  if (!rawName) return null;

  const siret = String(item?.siret || '').replace(/\D/g, '');
  const postalCode = String(item?.postcode || item?.code_postal || origin?.codePostal || '').trim();
  const siren = siret.length >= 9 ? siret.slice(0, 9) : buildSyntheticSiren(rawName, postalCode);
  const commune = String(item?.city || item?.ville || origin?.commune || '').trim();
  const nafCode = String(item?.naf || item?.code_naf || '').trim();
  const nafLabel = String(item?.naf_label || item?.libelle_naf || '').trim();
  const sector = categorizeNaf(nafCode);

  const { lat, lon } = extractLbbCoordinates(item);
  let distanceKm = 0;
  if (origin && Number.isFinite(origin.lat) && Number.isFinite(origin.lon) && lat !== null && lon !== null) {
    distanceKm = Math.round(haversineKm(origin.lat, origin.lon, lat, lon) * 10) / 10;
  }

  const hiringPotential = parseHiringPotential(item);
  const email = extractLbbEmail(item);
  const phone = normalizeFrenchPhone(item?.phone || item?.telephone || '');
  const siteWeb = extractLbbWebsite(item);
  const brand = formatBrandName(item?.office_name || item?.enseigne || rawName) || rawName;
  const score = Math.min(100, 62 + Math.round(hiringPotential * 0.25) + (email ? 12 : 0));
  const priorite = score >= 75 ? 'A' : 'B';
  const romeLabel = String(item?.rome || item?.libelle_rome || '').trim();
  const contactMode = String(item?.contact_mode || '').trim();
  const noteParts = [
    `La Bonne Boîte (potentiel embauche ${hiringPotential}/100)`,
    romeLabel ? `ROME: ${romeLabel}` : '',
    contactMode ? `Contact: ${contactMode}` : '',
  ].filter(Boolean);

  return {
    siren,
    siret: siret.slice(0, 14),
    raison_sociale: rawName,
    nom_commercial: String(item?.office_name || item?.enseigne || '').trim(),
    nom_marque: brand,
    code_naf: nafCode,
    activite: nafLabel || sector.label,
    secteur_id: sector.id,
    secteur: sector.label,
    score,
    priorite,
    email,
    all_emails: email ? [email] : [],
    telephone: phone,
    site_web: siteWeb,
    adresse_postale: String(item?.address || item?.adresse || '').trim(),
    code_postal: postalCode,
    commune,
    effectif: formatHeadcount(item),
    distance_km: distanceKm,
    latitude: lat,
    longitude: lon,
    is_hiring_tech: true,
    source_contact: 'la-bonne-boite',
    email_trust_score: email ? 88 : 0,
    email_trust_grade: email ? 'A' : '',
    notes: noteParts.join(' · '),
    hiringPotential,
  };
}

/**
 * Extrait et dédoublonne les entreprises d'une réponse JSON La Bonne Boîte v2.
 */
export function mapLaBonneBoiteResponseToCompanies(payload, origin = null) {
  let rawList = [];
  if (Array.isArray(payload?.items)) {
    rawList = payload.items;
  } else if (Array.isArray(payload?.resultats)) {
    rawList = payload.resultats;
  } else if (Array.isArray(payload?.companies)) {
    rawList = payload.companies;
  }

  const bySiren = new Map();
  for (const item of rawList) {
    const mapped = mapLaBonneBoiteEntryToCompany(item, origin);
    if (!mapped) continue;
    const prev = bySiren.get(mapped.siren);
    if (!prev || mapped.score > prev.score) {
      bySiren.set(mapped.siren, mapped);
    }
  }
  return [...bySiren.values()];
}

/**
 * Collecte les entreprises à fort potentiel d'embauche CDI/CDD via l'API France Travail La Bonne Boîte v2.
 */
export async function collectLaBonneBoiteCompanies({
  codePostal,
  radiusKm = 30,
  romes = DEFAULT_TECH_ROMES,
  limit = 60,
  signal = null,
  onLog = () => {},
  onProgress = () => {},
}) {
  onLog(`Résolution commune INSEE pour ${codePostal}…`);
  const origin = await resolveInseeOrigin(codePostal, signal);
  onProgress({ step: 'geo', percent: 15, message: `${origin.commune} (${origin.codeInsee})` });

  const token = await getLaBonneBoiteAccessToken(signal);
  const safeRadius = Math.max(5, Math.min(100, Math.round(Number(radiusKm) || 30)));
  const maxItems = Math.max(10, Math.min(200, Number(limit) || 60));
  const romeList = String(romes || DEFAULT_TECH_ROMES)
    .split(/[\s,;]+/)
    .map((r) => r.trim().toUpperCase())
    .filter(Boolean)
    .slice(0, 6);
  const targetRomes = romeList.length > 0 ? romeList : DEFAULT_TECH_ROMES.split(',');

  const bySiren = new Map();
  for (let i = 0; i < targetRomes.length; i++) {
    if (signal?.aborted) break;
    const rome = targetRomes[i];
    const params = new URLSearchParams({
      rome,
      latitude: String(origin.lat),
      longitude: String(origin.lon),
      distance: String(safeRadius),
      page: '1',
      page_size: String(Math.min(50, maxItems)),
    });

    onLog(`Interrogation La Bonne Boîte v2 (ROME ${rome}, rayon ${safeRadius} km)…`);
    const res = await fetchWithRetry(`${LBB_SEARCH_URL}?${params.toString()}`, {
      timeoutMs: 20000,
      retries: 1,
      signal,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
      },
    });

    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(`API La Bonne Boîte v2 HTTP ${res.status} : ${txt.slice(0, 140)}`);
    }

    const payload = await res.json();
    const batch = mapLaBonneBoiteResponseToCompanies(payload, origin);
    for (const company of batch) {
      const prev = bySiren.get(company.siren);
      if (!prev || company.score > prev.score) {
        bySiren.set(company.siren, company);
      }
    }

    const pct = 25 + Math.round(((i + 1) / targetRomes.length) * 50);
    onProgress({ step: 'fetch', percent: pct, message: `${bySiren.size} entreprises fort potentiel` });
    if (bySiren.size >= maxItems) break;
  }

  const companies = [...bySiren.values()].slice(0, maxItems);
  if (companies.length === 0) {
    return {
      run: null,
      origin,
      companiesSaved: 0,
      emailsFound: 0,
      message: 'Aucune entreprise trouvée via La Bonne Boîte v2 pour ces codes ROME / ce rayon.',
    };
  }

  const run = await createSearchRun({
    codePostal: origin.codePostal,
    communeOrigine: origin.commune,
    rayonKm: safeRadius,
    preset: 'la-bonne-boite',
    filters: { source: 'la-bonne-boite', romes: targetRomes.join(',') },
    origin,
    totalFound: companies.length,
  });

  await upsertCompanies(companies, run.id, false);

  for (const company of companies) {
    await insertCompanyActivity({
      companySiren: company.siren,
      type: 'job_offer',
      title: `La Bonne Boîte : potentiel embauche ${company.hiringPotential}/100`,
      content: company.notes,
      metadata: { source: 'la-bonne-boite', hiringPotential: company.hiringPotential },
    }).catch(() => {});
  }

  const emailsFound = companies.filter((c) => Boolean(c.email)).length;
  onProgress({ step: 'done', percent: 100, message: `${companies.length} entreprises importées` });
  onLog(`Terminé : ${companies.length} entreprises La Bonne Boîte importées (${emailsFound} emails directs).`);

  return {
    run,
    origin,
    companiesSaved: companies.length,
    emailsFound,
    message: `${companies.length} entreprise(s) à fort potentiel CDI/CDD importées via La Bonne Boîte v2.`,
  };
}
