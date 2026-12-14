import crypto from 'node:crypto';
import {
  attachJobOffersToCompany,
  createSearchRun,
  getCompanyBySiren,
  insertCompanyActivity,
  upsertCompanies,
} from '../../models/index.js';
import { categorizeNaf } from '../../data/index.js';
import {
  fetchWithRetry,
  formatBrandName,
  haversineKm,
  normalizeText,
} from '../../utils/index.js';
import { isValidEmail } from '../mailer/mailerService.js';

const FT_TOKEN_URL =
  'https://entreprise.francetravail.fr/connexion/oauth2/access_token?realm=%2Fpartenaire';
const FT_OFFERS_URL = 'https://api.francetravail.io/partenaire/offresdemploi/v2/offres/search';
const FT_SCOPE = 'api_offresdemploiv2 o2dsoffre';

let cachedToken = { accessToken: '', expiresAt: 0 };

export function getFranceTravailStatus() {
  const clientId = (process.env.FRANCE_TRAVAIL_CLIENT_ID || '').trim();
  const clientSecret = (process.env.FRANCE_TRAVAIL_CLIENT_SECRET || '').trim();
  return {
    configured: Boolean(clientId && clientSecret),
  };
}

async function resolveInseeCommune(codePostal, signal = null) {
  const cp = String(codePostal || '').trim();
  if (!/^\d{5}$/.test(cp)) {
    throw new Error(`Code postal invalide : "${cp}" (5 chiffres attendus).`);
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

async function getFranceTravailAccessToken(signal = null) {
  if (cachedToken.accessToken && Date.now() < cachedToken.expiresAt - 30_000) {
    return cachedToken.accessToken;
  }
  const clientId = (process.env.FRANCE_TRAVAIL_CLIENT_ID || '').trim();
  const clientSecret = (process.env.FRANCE_TRAVAIL_CLIENT_SECRET || '').trim();
  if (!clientId || !clientSecret) {
    throw new Error(
      'API France Travail non configurée. Créez une application gratuite sur francetravail.io et renseignez FRANCE_TRAVAIL_CLIENT_ID et FRANCE_TRAVAIL_CLIENT_SECRET dans Configuration.'
    );
  }

  const body = new URLSearchParams({
    grant_type: 'client_credentials',
    client_id: clientId,
    client_secret: clientSecret,
    scope: FT_SCOPE,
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
    const hint = txt.includes('invalid_scope')
      ? ' Vérifiez que l’API « Offres d’emploi v2 » est bien ajoutée à votre application sur francetravail.io.'
      : '';
    throw new Error(`Authentification France Travail échouée (HTTP ${res.status}) :${hint} ${txt.slice(0, 140)}`);
  }

  const json = await res.json();
  cachedToken = {
    accessToken: json.access_token || '',
    expiresAt: Date.now() + (Number(json.expires_in) || 1400) * 1000,
  };
  return cachedToken.accessToken;
}

function extractOfferContactEmail(offer) {
  const candidates = [
    offer?.contact?.courriel,
    offer?.contact?.coordonnees1,
    offer?.contact?.coordonnees2,
    offer?.contact?.coordonnees3,
  ];
  for (const raw of candidates) {
    const tokens = String(raw || '').split(/[\s,;<>()]+/);
    for (const token of tokens) {
      const cleaned = token.replace(/^mailto:/i, '').trim();
      if (isValidEmail(cleaned)) {
        return cleaned.toLowerCase();
      }
    }
  }
  return '';
}

function buildSyntheticSiren(companyName, postalCode) {
  const digest = crypto
    .createHash('sha1')
    .update(`${normalizeText(companyName)}|${String(postalCode || '').trim()}`)
    .digest('hex')
    .slice(0, 10)
    .toUpperCase();
  return `FT-${digest}`;
}

/**
 * Convertit une offre brute France Travail v2 en fiche entreprise + objet offre structuré.
 */
export function mapFranceTravailOfferToCompany(offer, origin = null) {
  const rawName = String(offer?.entreprise?.nom || '').trim();
  if (!rawName || /^confidentiel|anonyme$/i.test(rawName)) {
    return null;
  }

  const siret = String(offer?.entreprise?.siret || '').replace(/\D/g, '');
  const postalCode = String(offer?.lieuTravail?.codePostal || origin?.codePostal || '').trim();
  const siren = siret.length >= 9 ? siret.slice(0, 9) : buildSyntheticSiren(rawName, postalCode);
  const commune = String(offer?.lieuTravail?.libelle || origin?.commune || '')
    .replace(/^\d{2}\s*-\s*/, '')
    .trim();

  const lat = Number(offer?.lieuTravail?.latitude);
  const lon = Number(offer?.lieuTravail?.longitude);
  const hasCoords = Number.isFinite(lat) && Number.isFinite(lon);
  const distanceKm =
    hasCoords && origin?.lat != null && origin?.lon != null
      ? Number(haversineKm(origin.lat, origin.lon, lat, lon).toFixed(2))
      : 0;

  const codeNaf = String(offer?.secteurActivite || '').trim();
  const cat = categorizeNaf(codeNaf);
  const email = extractOfferContactEmail(offer);
  const offerUrl = String(offer?.origineOffre?.urlOrigine || offer?.contact?.urlPostulation || '').trim();
  const title = String(offer?.intitule || '').trim();
  const score = email ? 88 : 72;

  const structuredOffer = {
    id: String(offer?.id || ''),
    title,
    contractType: String(offer?.typeContratLibelle || offer?.typeContrat || '').trim(),
    salary: String(offer?.salaire?.libelle || '').trim(),
    location: commune,
    url: offerUrl,
    publishedAt: offer?.dateCreation || new Date().toISOString(),
    source: 'france-travail',
  };

  const company = {
    siren,
    siret: siret.length === 14 ? siret : '',
    raison_sociale: rawName,
    nom_commercial: rawName,
    nom_marque: formatBrandName(rawName),
    dirigeant: String(offer?.contact?.nom || '').trim(),
    contact_name: String(offer?.contact?.nom || '').trim(),
    poste: title,
    code_naf: codeNaf,
    activite: String(offer?.secteurActiviteLibelle || offer?.appellationlibelle || 'Recrutement actif').trim(),
    secteur_id: cat.id,
    secteur: cat.label,
    score,
    priorite: 'A',
    email,
    all_emails: email ? [email] : [],
    telephone: '',
    site_web: '',
    page_recrutement: offerUrl,
    linkedin_url: '',
    detected_keywords: title ? [title] : [],
    is_hiring_tech: true,
    adresse_postale: `${postalCode} ${commune}`.trim(),
    code_postal: postalCode,
    commune,
    effectif: '',
    tranche_effectif_code: 'NN',
    categorie_entreprise: '',
    date_creation: '',
    est_siege_dans_rayon: 'oui',
    distance_km: distanceKm,
    latitude: hasCoords ? lat : null,
    longitude: hasCoords ? lon : null,
    opposition_prospection: 'non',
    source_contact: email ? 'france-travail' : 'france-travail-offre',
    status: 'new',
    notes: structuredOffer.contractType ? `Offre France Travail : ${title} (${structuredOffer.contractType})` : '',
  };

  return { company, offer: structuredOffer };
}

/**
 * Collecte les offres d'emploi actives France Travail autour d'un code postal et les fusionne en PostgreSQL.
 */
export async function collectFranceTravailOffers({
  codePostal,
  radiusKm = 30,
  keywords = '',
  limit = 50,
  signal = null,
  onLog = () => {},
  onProgress = () => {},
}) {
  onLog(`Résolution commune INSEE pour ${codePostal}…`);
  const origin = await resolveInseeCommune(codePostal, signal);
  onProgress({ step: 'geo', percent: 15, message: `${origin.commune} (${origin.codeInsee})` });

  onLog('Authentification OAuth2 France Travail…');
  const accessToken = await getFranceTravailAccessToken(signal);
  onProgress({ step: 'auth', percent: 30, message: 'Token OAuth2 France Travail actif' });

  const safeLimit = Math.max(1, Math.min(150, Number(limit) || 50));
  const safeRadius = Math.max(0, Math.min(100, Math.round(Number(radiusKm) || 30)));
  const params = new URLSearchParams({
    commune: origin.codeInsee,
    distance: String(safeRadius),
    range: `0-${safeLimit - 1}`,
    sort: '1',
  });
  if (String(keywords || '').trim()) {
    params.set('motsCles', String(keywords).trim());
  }

  onLog(`Recherche d'offres actives dans un rayon de ${safeRadius} km autour de ${origin.commune}…`);
  const res = await fetchWithRetry(`${FT_OFFERS_URL}?${params.toString()}`, {
    timeoutMs: 20000,
    retries: 1,
    signal,
    headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
  });

  if (res.status === 204) {
    return {
      run: null,
      origin,
      offersFound: 0,
      companiesSaved: 0,
      matchedExisting: 0,
      message: 'Aucune offre active trouvée sur France Travail pour ces critères.',
    };
  }
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`API France Travail HTTP ${res.status} : ${txt.slice(0, 140)}`);
  }

  const json = await res.json();
  const rawOffers = Array.isArray(json.resultats) ? json.resultats : [];
  onProgress({ step: 'parse', percent: 60, message: `${rawOffers.length} offres reçues` });

  const bySiren = new Map();
  for (const rawOffer of rawOffers) {
    const mapped = mapFranceTravailOfferToCompany(rawOffer, origin);
    if (!mapped) continue;
    const existingEntry = bySiren.get(mapped.company.siren);
    if (existingEntry) {
      existingEntry.offers.push(mapped.offer);
    } else {
      bySiren.set(mapped.company.siren, { company: mapped.company, offers: [mapped.offer] });
    }
  }

  const companiesToUpsert = [...bySiren.values()].map((e) => e.company);
  if (companiesToUpsert.length === 0) {
    return {
      run: null,
      origin,
      offersFound: rawOffers.length,
      companiesSaved: 0,
      matchedExisting: 0,
      message: `${rawOffers.length} offre(s) trouvée(s), mais toutes avec employeur confidentiel/anonyme.`,
    };
  }

  const run = await createSearchRun({
    codePostal: origin.codePostal,
    communeOrigine: origin.commune,
    rayonKm: safeRadius,
    preset: 'france-travail',
    filters: { source: 'france-travail', keywords: String(keywords || '').trim() },
    origin,
    totalFound: companiesToUpsert.length,
  });

  let matchedExisting = 0;
  for (const c of companiesToUpsert) {
    const prev = await getCompanyBySiren(c.siren);
    if (prev) matchedExisting += 1;
  }

  await upsertCompanies(companiesToUpsert, run.id, { overwriteEnriched: false });

  for (const [siren, entry] of bySiren.entries()) {
    await attachJobOffersToCompany(siren, entry.offers, {
      boostScore: 25,
      suggestedPoste: entry.offers[0]?.title || '',
    });
    await insertCompanyActivity({
      companySiren: siren,
      type: 'job_offer',
      title: `Offre active France Travail : ${entry.offers[0]?.title || 'Recrutement'}`,
      content: entry.offers
        .map((o) => {
          const contractPart = o.contractType ? ` (${o.contractType})` : '';
          const urlPart = o.url ? ` — ${o.url}` : '';
          return `• ${o.title}${contractPart}${urlPart}`;
        })
        .join('\n'),
      metadata: { source: 'france-travail', offersCount: entry.offers.length },
    });
  }

  onProgress({ step: 'done', percent: 100, message: `${companiesToUpsert.length} entreprises synchronisées` });
  onLog(
    `Terminé : ${rawOffers.length} offres analysées → ${companiesToUpsert.length} entreprises (dont ${matchedExisting} déjà en base boostées en Priorité A).`
  );

  return {
    run,
    origin,
    offersFound: rawOffers.length,
    companiesSaved: companiesToUpsert.length,
    matchedExisting,
    message: `${companiesToUpsert.length} entreprise(s) recrutant activement importées depuis France Travail.`,
  };
}
