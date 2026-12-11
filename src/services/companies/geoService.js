import { fetchWithRetry, haversineKm } from '../../utils/index.js';

const GEO_API_BASE = 'https://geo.api.gouv.fr';

/**
 * Résout un code postal français vers son centre géographique (lat/lon)
 * et liste toutes les communes françaises situées dans le rayon demandé.
 */
export async function resolvePostalCodeAndCommunes(codePostal, radiusKm, signal = null) {
  const cp = String(codePostal).trim();
  if (!/^\d{5}$/.test(cp)) {
    throw new Error(`Code postal invalide : "${cp}" (attendu : 5 chiffres, ex: 75001).`);
  }

  // 1. Télécharger le référentiel des communes françaises (rapide : ~1s, ~35 000 communes)
  const url = `${GEO_API_BASE}/communes?fields=nom,code,codesPostaux,centre,codeDepartement,population`;
  const response = await fetchWithRetry(url, { timeoutMs: 25000, signal });
  if (!response.ok) {
    throw new Error(`Impossible de contacter geo.api.gouv.fr (HTTP ${response.status}).`);
  }
  const allCommunes = await response.json();

  // 2. Trouver la ou les communes correspondant au code postal demandé
  const matchingOrigins = allCommunes.filter(
    (c) => Array.isArray(c.codesPostaux) && c.codesPostaux.includes(cp) && c.centre?.coordinates
  );

  if (matchingOrigins.length === 0) {
    throw new Error(`Aucune commune trouvée pour le code postal ${cp}.`);
  }

  // Moyenne pondérée par la population si plusieurs communes partagent le même code postal
  let totalWeight = 0;
  let sumLat = 0;
  let sumLon = 0;
  for (const c of matchingOrigins) {
    const w = Math.max(c.population || 1, 1);
    const [lon, lat] = c.centre.coordinates;
    sumLat += lat * w;
    sumLon += lon * w;
    totalWeight += w;
  }

  const origin = {
    codePostal: cp,
    lat: sumLat / totalWeight,
    lon: sumLon / totalWeight,
    communes: matchingOrigins.map((c) => c.nom),
    primaryCommune: matchingOrigins.sort((a, b) => (b.population || 0) - (a.population || 0))[0].nom,
  };

  // 3. Sélectionner les communes dans le rayon (+ marge de 4 km pour les communes limitrophes
  //    dont certains établissements sont plus proches que le centroïde ; le filtrage exact
  //    sur les coordonnées GPS de chaque établissement est fait ensuite).
  const searchBufferKm = radiusKm + 4;
  const communesInRadius = [];

  for (const c of allCommunes) {
    if (!c.centre?.coordinates) continue;
    const [lon, lat] = c.centre.coordinates;
    const dist = haversineKm(origin.lat, origin.lon, lat, lon);
    if (dist <= searchBufferKm) {
      communesInRadius.push({
        code: c.code,
        nom: c.nom,
        codesPostaux: c.codesPostaux || [],
        departement: c.codeDepartement || '',
        lat,
        lon,
        distanceKm: dist,
        population: c.population || 0,
      });
    }
  }

  // Trier par distance croissante depuis le code postal d'origine
  communesInRadius.sort((a, b) => a.distanceKm - b.distanceKm);

  return { origin, communes: communesInRadius };
}
