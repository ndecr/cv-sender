import { fetchWithRetry, haversineKm, normalizeFrenchPhone, normalizeText } from '../../utils/index.js';

const FALLBACK_OVERPASS_ENDPOINTS = [
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass-api.de/api/interpreter',
];

function getOverpassEndpoints() {
  const custom = process.env.OVERPASS_URL?.trim();
  return custom ? [custom, ...FALLBACK_OVERPASS_ENDPOINTS] : FALLBACK_OVERPASS_ENDPOINTS;
}

const OSM_LEGAL_FORMS = new Set([
  'sarl',
  'sas',
  'sasu',
  'eurl',
  'sa',
  'sci',
  'snc',
  'scop',
  'selarl',
  'scp',
  'earl',
  'gaec',
  'scea',
  'ei',
  'eirl',
  'gie',
  'association',
  'societe',
  'ets',
  'etablissement',
  'etablissements',
  'entreprise',
  'groupe',
  'holding',
  'cabinet',
  'atelier',
]);

function cleanBusinessName(name) {
  return normalizeText(name)
    .split(' ')
    .filter((token) => token.length > 0 && !OSM_LEGAL_FORMS.has(token))
    .join(' ')
    .trim();
}

function tokenSimilarity(a, b) {
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (a.length >= 5 && b.length >= 5 && (a.includes(b) || b.includes(a))) {
    return 0.88;
  }
  const tokensA = new Set(a.split(' ').filter((t) => t.length >= 2));
  const tokensB = new Set(b.split(' ').filter((t) => t.length >= 2));
  if (tokensA.size === 0 || tokensB.size === 0) return 0;

  let common = 0;
  for (const t of tokensA) {
    if (tokensB.has(t)) common++;
  }
  const union = new Set([...tokensA, ...tokensB]).size;
  return common / union;
}

/**
 * Récupère en un seul appel les POI / commerces / entreprises OpenStreetMap
 * ayant un email, téléphone ou site web dans le rayon demandé.
 */
export async function fetchOsmContacts(origin, radiusKm, signal = null) {
  if (signal?.aborted) return [];
  // Overpass devient lourd au-delà de 50 km en une requête : on borne à 50 km max
  const radiusMeters = Math.min(Math.round(radiusKm * 1000), 50000);
  const query = `
[out:json][timeout:30];
(
  node(around:${radiusMeters},${origin.lat},${origin.lon})["name"]["email"];
  node(around:${radiusMeters},${origin.lat},${origin.lon})["name"]["contact:email"];
  node(around:${radiusMeters},${origin.lat},${origin.lon})["name"]["phone"];
  node(around:${radiusMeters},${origin.lat},${origin.lon})["name"]["contact:phone"];
  node(around:${radiusMeters},${origin.lat},${origin.lon})["name"]["website"];
  node(around:${radiusMeters},${origin.lat},${origin.lon})["name"]["contact:website"];
  way(around:${radiusMeters},${origin.lat},${origin.lon})["name"]["email"];
  way(around:${radiusMeters},${origin.lat},${origin.lon})["name"]["contact:email"];
  way(around:${radiusMeters},${origin.lat},${origin.lon})["name"]["phone"];
  way(around:${radiusMeters},${origin.lat},${origin.lon})["name"]["contact:phone"];
  way(around:${radiusMeters},${origin.lat},${origin.lon})["name"]["website"];
  way(around:${radiusMeters},${origin.lat},${origin.lon})["name"]["contact:website"];
);
out center;
`.trim();

  for (const endpoint of getOverpassEndpoints()) {
    if (signal?.aborted) return [];
    try {
      const res = await fetchWithRetry(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json',
        },
        body: new URLSearchParams({ data: query }).toString(),
        timeoutMs: 35000,
        retries: 1,
        signal,
      });

      if (!res.ok) continue;
      const text = await res.text();
      if (!text.trim().startsWith('{')) continue;

      const data = JSON.parse(text);
      if (!Array.isArray(data.elements)) continue;

      return data.elements
        .map((el) => {
          const tags = el.tags || {};
          const lat = el.lat ?? el.center?.lat;
          const lon = el.lon ?? el.center?.lon;
          const name = tags.name || '';
          const email = (tags.email || tags['contact:email'] || '').trim().toLowerCase();
          const phone = normalizeFrenchPhone(tags.phone || tags['contact:phone'] || '');
          let website = (tags.website || tags['contact:website'] || '').trim();
          if (website && !/^https?:\/\//i.test(website)) {
            website = `https://${website}`;
          }
          if (!name || (!email && !phone && !website)) return null;

          return {
            name,
            cleanName: cleanBusinessName(name),
            postcode: (tags['addr:postcode'] || '').trim(),
            lat: Number.isFinite(lat) ? lat : null,
            lon: Number.isFinite(lon) ? lon : null,
            email,
            phone,
            website,
          };
        })
        .filter(Boolean);
    } catch {
      // On essaie le miroir Overpass suivant
    }
  }

  return [];
}

/**
 * Construit un index rapide par tokens pour associer efficacement les POI OSM aux entreprises SIRENE.
 */
export function buildOsmIndex(osmRecords) {
  const byToken = new Map();
  for (const rec of osmRecords) {
    const tokens = rec.cleanName.split(' ').filter((t) => t.length >= 3);
    for (const token of tokens) {
      if (!byToken.has(token)) byToken.set(token, []);
      byToken.get(token).push(rec);
    }
  }
  return { records: osmRecords, byToken };
}

function collectOsmCandidates(namesToTest, byToken) {
  const candidateSet = new Set();
  for (const name of namesToTest) {
    for (const token of name.split(' ').filter((t) => t.length >= 3)) {
      const list = byToken.get(token);
      if (!list) continue;
      for (const rec of list) candidateSet.add(rec);
    }
  }
  return candidateSet;
}

function evaluateGeoDistance(entreprise, rec) {
  let distKm = 999;
  if (rec.lat !== null && rec.lon !== null && entreprise.latitude && entreprise.longitude) {
    distKm = haversineKm(entreprise.latitude, entreprise.longitude, rec.lat, rec.lon);
    if (distKm <= 1.2) return { ok: true, distKm };
  }
  const samePostcode = Boolean(
    rec.postcode && entreprise.code_postal && rec.postcode === entreprise.code_postal
  );
  return { ok: samePostcode, distKm };
}

/**
 * Cherche la meilleure correspondance OpenStreetMap pour une entreprise SIRENE donnée.
 */
export function matchEntrepriseInOsm(entreprise, osmIndex) {
  if (!osmIndex || osmIndex.records.length === 0) return null;

  const namesToTest = [entreprise.nom_commercial, entreprise.raison_sociale]
    .filter(Boolean)
    .map(cleanBusinessName)
    .filter((n) => n.length >= 3);

  if (namesToTest.length === 0) return null;

  const candidateSet = collectOsmCandidates(namesToTest, osmIndex.byToken);
  let bestMatch = null;
  let bestScore = 0;

  for (const rec of candidateSet) {
    const geo = evaluateGeoDistance(entreprise, rec);
    if (!geo.ok) continue;

    let sim = 0;
    for (const name of namesToTest) {
      sim = Math.max(sim, tokenSimilarity(name, rec.cleanName));
    }

    const minThreshold = geo.distKm <= 0.25 ? 0.55 : 0.72;
    if (sim >= minThreshold && sim > bestScore) {
      bestScore = sim;
      bestMatch = rec;
    }
  }

  return bestMatch;
}
