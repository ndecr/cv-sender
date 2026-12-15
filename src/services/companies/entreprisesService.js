import {
  RateLimiter,
  fetchWithRetry,
  getResourceLimits,
  isAbortError,
  mapEntrepriseRecord,
  isNoiseCompany,
} from '../../utils/index.js';
import { SECTIONS_NAF } from '../../data/index.js';

const SEARCH_API_URL = 'https://recherche-entreprises.api.gouv.fr/search';
const MAX_RESULTS_PER_QUERY = 10000;
const PER_PAGE = 25;

/**
 * Construit l'URL de requête vers API Recherche d'Entreprises.
 */
function buildSearchUrl({ communeCodes, page, filters, sectionOverride, nafOverride }) {
  const params = new URLSearchParams();
  params.set('code_commune', communeCodes.join(','));
  params.set('etat_administratif', 'A');
  params.set('per_page', String(PER_PAGE));
  params.set('page', String(page));
  params.set('limite_matching_etablissements', '10');

  const nafValue = nafOverride !== undefined ? nafOverride : filters.naf;
  if (nafValue) {
    params.set('activite_principale', nafValue);
  }
  if (sectionOverride) {
    params.set('section_activite_principale', sectionOverride);
  } else if (filters.section && !nafValue) {
    params.set('section_activite_principale', filters.section);
  }
  if (filters.effectif) {
    params.set('tranche_effectif_salarie', filters.effectif);
  }
  if (filters.categorie) {
    params.set('categorie_entreprise', filters.categorie);
  }
  if (filters.excludeAdmin) {
    params.set('est_administration', 'false');
  }
  if (filters.excludeAssociations) {
    params.set('est_association', 'false');
  }

  return `${SEARCH_API_URL}?${params.toString()}`;
}

/**
 * Récupère toutes les entreprises actives dans les communes cibles autour de `origin`,
 * en gérant automatiquement :
 * - le rate-limit officiel (7 req/s -> on cale à 6 req/s par sécurité),
 * - le découpage récursif si un lot atteint la limite API de 10 000 résultats,
 * - la déduplication par SIREN (en conservant le siège ou l'établissement actif le plus proche),
 * - le filtrage exact par distance Haversine <= radiusKm.
 */
function planNafQueryStrategy(rawNaf) {
  const allNafCodes = (rawNaf || '')
    .split(',')
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean);

  if (allNafCodes.length > 140) {
    return { nafChunks: [''], clientSideNafSet: new Set(allNafCodes) };
  }
  if (allNafCodes.length > 45) {
    const nafChunks = [];
    for (let i = 0; i < allNafCodes.length; i += 45) {
      nafChunks.push(allNafCodes.slice(i, i + 45).join(','));
    }
    return { nafChunks, clientSideNafSet: null };
  }
  return { nafChunks: [undefined], clientSideNafSet: null };
}

function buildInitialBatchQueue(communes, batchSize, nafChunks) {
  const queue = [];
  for (let i = 0; i < communes.length; i += batchSize) {
    const slice = communes.slice(i, i + batchSize);
    for (const nafChunk of nafChunks) {
      queue.push({ communes: slice, sectionOverride: null, nafOverride: nafChunk });
    }
  }
  return queue;
}

function trySplitOversizedJob(job, filters, queue) {
  if (job.communes.length > 1) {
    const mid = Math.ceil(job.communes.length / 2);
    queue.unshift(
      { communes: job.communes.slice(0, mid), sectionOverride: job.sectionOverride, nafOverride: job.nafOverride },
      { communes: job.communes.slice(mid), sectionOverride: job.sectionOverride, nafOverride: job.nafOverride }
    );
    return 1;
  }
  if (!job.sectionOverride && !filters.section && !job.nafOverride && !filters.naf) {
    const splits = SECTIONS_NAF.map((sec) => ({
      communes: job.communes,
      sectionOverride: sec,
      nafOverride: job.nafOverride,
    }));
    queue.unshift(...splits);
    return splits.length - 1;
  }
  return 0;
}

function ingestBatchResults(results, store, ctx) {
  if (!Array.isArray(results)) return;
  for (const raw of results) {
    if (ctx.excludeOptout && raw.opposition_diffusion_commerciale) continue;
    const mapped = mapEntrepriseRecord(raw, ctx.origin, ctx.radiusKm, {
      siegeOnly: ctx.siegeOnly,
      preferredCategoryIds: ctx.preferredCategoryIds,
      poste: ctx.poste,
    });
    if (!mapped) continue;
    if (ctx.excludeNoise && isNoiseCompany(mapped.code_naf)) continue;
    if (ctx.clientSideNafSet && !ctx.clientSideNafSet.has((mapped.code_naf || '').toUpperCase())) {
      continue;
    }

    const existing = store.seenMeta.get(mapped.siren);
    const isSiege = mapped.est_siege_dans_rayon === 'oui';
    const shouldReplace =
      !existing ||
      (isSiege && !existing.isSiege) ||
      mapped.distance_km < existing.distanceKm;
    if (shouldReplace) {
      store.seenMeta.set(mapped.siren, { isSiege, distanceKm: mapped.distance_km });
      store.pending.set(mapped.siren, mapped);
    }

    if (ctx.limit > 0 && store.seenMeta.size >= ctx.limit) return;
  }
}

async function flushPendingIfNeeded(store, onBatchFlush, flushSize, force = false) {
  if (!onBatchFlush || store.pending.size === 0) return;
  if (!force && store.pending.size < flushSize) return;
  const batch = Array.from(store.pending.values());
  store.pending.clear();
  await onBatchFlush(batch);
}

async function fetchRemainingBatchPages({
  job,
  communeCodes,
  totalPages,
  filters,
  rateLimiter,
  signal,
  limit,
  store,
  ingestCtx,
  progressState,
  onBatchFlush,
  flushSize,
  onProgress,
}) {
  for (let page = 2; page <= totalPages; page++) {
    if (signal?.aborted || (limit > 0 && store.seenMeta.size >= limit)) break;
    const pageUrl = buildSearchUrl({
      communeCodes,
      page,
      filters,
      sectionOverride: job.sectionOverride,
      nafOverride: job.nafOverride,
    });
    let pageRes;
    try {
      pageRes = await fetchWithRetry(pageUrl, { rateLimiter, timeoutMs: 20000, signal });
    } catch (err) {
      if (signal?.aborted || isAbortError(err)) break;
      continue;
    }
    progressState.apiCalls++;
    if (!pageRes.ok) continue;

    const pageData = await pageRes.json();
    ingestBatchResults(pageData.results, store, ingestCtx);
    await flushPendingIfNeeded(store, onBatchFlush, flushSize, false);

    if (page % 5 === 0 || page === totalPages) {
      onProgress({
        processedBatches: progressState.processedBatches,
        totalBatches: progressState.totalBatches,
        count: store.seenMeta.size,
        apiCalls: progressState.apiCalls,
        currentPage: page,
        currentTotalPages: totalPages,
        currentLabel: job.communes[0]?.nom || '',
      });
    }
  }
}

export async function fetchEntreprisesInRadius({
  origin,
  communes,
  radiusKm,
  filters = {},
  siegeOnly = false,
  excludeOptout = false,
  excludeNoise = false,
  preferredCategoryIds = [],
  poste = '',
  limit = 0,
  batchSize = 10,
  flushSize = getResourceLimits().fetchFlushSize,
  onBatchFlush = null,
  signal = null,
  onProgress = () => {},
}) {
  const rateLimiter = new RateLimiter(6);
  const store = {
    seenMeta: new Map(),
    pending: new Map(),
  };
  const { nafChunks, clientSideNafSet } = planNafQueryStrategy(filters.naf);
  const queue = buildInitialBatchQueue(communes, batchSize, nafChunks);
  const ingestCtx = {
    origin,
    radiusKm,
    siegeOnly,
    excludeOptout,
    excludeNoise,
    preferredCategoryIds,
    poste,
    clientSideNafSet,
    limit,
  };

  const progressState = {
    processedBatches: 0,
    totalBatches: queue.length,
    apiCalls: 0,
  };

  while (queue.length > 0 && !signal?.aborted && (limit === 0 || store.seenMeta.size < limit)) {
    const job = queue.shift();
    const communeCodes = job.communes.map((c) => c.code);
    const firstPageUrl = buildSearchUrl({
      communeCodes,
      page: 1,
      filters,
      sectionOverride: job.sectionOverride,
      nafOverride: job.nafOverride,
    });

    let res;
    try {
      res = await fetchWithRetry(firstPageUrl, { rateLimiter, timeoutMs: 20000, signal });
    } catch (err) {
      if (signal?.aborted || isAbortError(err)) break;
      throw err;
    }
    progressState.apiCalls++;
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`Erreur API Recherche d'Entreprises (HTTP ${res.status}): ${text.slice(0, 200)}`);
    }

    const firstData = await res.json();
    if ((firstData.total_results || 0) >= MAX_RESULTS_PER_QUERY) {
      const addedBatches = trySplitOversizedJob(job, filters, queue);
      if (addedBatches > 0) {
        progressState.totalBatches += addedBatches;
        continue;
      }
    }

    ingestBatchResults(firstData.results, store, ingestCtx);
    await flushPendingIfNeeded(store, onBatchFlush, flushSize, false);

    const totalPages = Math.min(firstData.total_pages || 1, Math.ceil(MAX_RESULTS_PER_QUERY / PER_PAGE));
    await fetchRemainingBatchPages({
      job,
      communeCodes,
      totalPages,
      filters,
      rateLimiter,
      signal,
      limit,
      store,
      ingestCtx,
      progressState,
      onBatchFlush,
      flushSize,
      onProgress,
    });

    await flushPendingIfNeeded(store, onBatchFlush, flushSize, true);

    progressState.processedBatches++;
    onProgress({
      processedBatches: progressState.processedBatches,
      totalBatches: progressState.totalBatches,
      count: store.seenMeta.size,
      apiCalls: progressState.apiCalls,
      currentPage: totalPages,
      currentTotalPages: totalPages,
      currentLabel: job.communes[0]?.nom || '',
    });
  }

  if (onBatchFlush) {
    await flushPendingIfNeeded(store, onBatchFlush, flushSize, true);
    return { streamed: true, count: store.seenMeta.size };
  }

  const list = Array.from(store.pending.values());
  list.sort((a, b) => a.distance_km - b.distance_km || a.raison_sociale.localeCompare(b.raison_sociale, 'fr'));
  return limit > 0 ? list.slice(0, limit) : list;
}
