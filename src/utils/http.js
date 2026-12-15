import os from 'node:os';

export const DEFAULT_USER_AGENT =
  'EntreprisesRayonCLI/1.0 (+https://recherche-entreprises.api.gouv.fr; contact-bot)';

export function isAbortError(err) {
  if (!err) return false;
  return err.name === 'AbortError' || err.code === 'ABORT_ERR';
}

function createAbortError() {
  const err = new Error('Opération annulée par l’utilisateur.');
  err.name = 'AbortError';
  return err;
}

/**
 * Rate limiter simple basé sur un intervalle minimal entre requêtes (annulable).
 */
export class RateLimiter {
  constructor(requestsPerSecond = 6) {
    this.minIntervalMs = Math.ceil(1000 / requestsPerSecond);
    this.nextAllowedTime = 0;
  }

  async wait(signal = null) {
    if (signal?.aborted) throw createAbortError();
    const now = Date.now();
    const scheduled = Math.max(now, this.nextAllowedTime);
    this.nextAllowedTime = scheduled + this.minIntervalMs;
    const delay = scheduled - now;
    if (delay > 0) {
      await sleep(delay, signal);
    }
  }
}

export function sleep(ms, signal = null) {
  if (signal?.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function combineSignals(timeoutMs, signal) {
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  if (!signal) return timeoutSignal;
  return AbortSignal.any([timeoutSignal, signal]);
}

function isRetryableStatus(status) {
  return status === 429 || (status >= 500 && status < 600);
}

function computeRetryDelayMs(response, attempt) {
  const retryAfterHeader = response.headers.get('retry-after');
  if (retryAfterHeader) {
    const parsed = Number.parseFloat(retryAfterHeader) * 1000;
    if (Number.isFinite(parsed)) return parsed;
  }
  return Math.min(1000 * 2 ** attempt + Math.random() * 400, 10000);
}

async function sleepOrAbort(ms, signal) {
  await sleep(ms, signal);
  if (signal?.aborted) throw createAbortError();
}

/**
 * Wrapper fetch avec timeout, rate-limiting optionnel, annulation AbortSignal et retries sur 429 / 5xx.
 */
export async function fetchWithRetry(url, options = {}) {
  const {
    retries = 3,
    timeoutMs = 15000,
    rateLimiter = null,
    headers = {},
    method = 'GET',
    body = undefined,
    redirect = 'follow',
    signal = null,
  } = options;

  let lastError;

  for (let attempt = 0; attempt <= retries; attempt++) {
    if (signal?.aborted) throw createAbortError();
    if (rateLimiter) await rateLimiter.wait(signal);

    try {
      const response = await fetch(url, {
        method,
        body,
        redirect,
        headers: {
          'User-Agent': DEFAULT_USER_AGENT,
          ...headers,
        },
        signal: combineSignals(timeoutMs, signal),
      });

      if (isRetryableStatus(response.status) && attempt < retries) {
        await sleepOrAbort(computeRetryDelayMs(response, attempt), signal);
        continue;
      }

      return response;
    } catch (err) {
      if (signal?.aborted) throw createAbortError();
      lastError = err;
      if (attempt < retries) {
        await sleepOrAbort(Math.min(500 * 2 ** attempt, 5000), signal);
      }
    }
  }

  throw lastError || new Error(`Échec de la requête vers ${url}`);
}

/**
 * Exécute un traitement asynchrone sur un tableau avec concurrence bornée (annulable via signal).
 */
/**
 * Calcule des plafonds de mémoire/concurrence adaptés à la machine (ex. Raspberry Pi 2 Go).
 */
export function getResourceLimits(totalMemBytes = os.totalmem(), env = process.env) {
  const totalGb = totalMemBytes / (1024 ** 3);
  const forcedLow = env?.LOW_MEMORY_MODE === 'true';
  const forcedNormal = env?.LOW_MEMORY_MODE === 'false';
  const lowMemory = forcedLow || (!forcedNormal && totalGb <= 4.5);

  const envConcurrency = Number(env?.MAX_ENRICH_CONCURRENCY);
  const envChunk = Number(env?.ENRICH_CHUNK_SIZE);
  const envFlush = Number(env?.FETCH_FLUSH_SIZE);

  let maxConcurrency = lowMemory ? 2 : 8;
  if (Number.isFinite(envConcurrency) && envConcurrency > 0) {
    maxConcurrency = Math.max(1, Math.min(12, Math.round(envConcurrency)));
  }

  let enrichChunkSize = lowMemory ? 30 : 100;
  if (Number.isFinite(envChunk) && envChunk >= 5) {
    enrichChunkSize = Math.min(500, Math.round(envChunk));
  }

  let fetchFlushSize = lowMemory ? 200 : 500;
  if (Number.isFinite(envFlush) && envFlush >= 25) {
    fetchFlushSize = Math.min(2000, Math.round(envFlush));
  }

  return {
    lowMemory,
    totalMemMb: Math.round(totalMemBytes / (1024 * 1024)),
    maxConcurrency,
    enrichChunkSize,
    fetchFlushSize,
    chunkPauseMs: lowMemory ? 200 : 40,
    browserRecycleEvery: lowMemory ? 15 : 40,
  };
}

/**
 * Lit une réponse HTTP en streaming en stoppant dès maxBytes pour éviter tout pic RAM sur de grosses pages.
 */
export async function readResponseTextLimited(response, maxBytes = 500_000) {
  if (!response?.body || typeof response.body.getReader !== 'function') {
    const raw = await response.text();
    return raw.slice(0, maxBytes);
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let totalBytes = 0;
  let text = '';

  try {
    while (totalBytes < maxBytes) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      const remaining = maxBytes - totalBytes;
      const slice = value.byteLength > remaining ? value.subarray(0, remaining) : value;
      totalBytes += slice.byteLength;
      text += decoder.decode(slice, { stream: totalBytes < maxBytes });
      if (totalBytes >= maxBytes) {
        await reader.cancel().catch(() => {});
        break;
      }
    }
    text += decoder.decode();
    return text.slice(0, maxBytes);
  } finally {
    reader.releaseLock();
  }
}

export async function mapWithConcurrency(items, concurrency, worker, onProgress, signal = null) {
  const results = new Array(items.length);
  let nextIndex = 0;
  let completed = 0;

  async function runWorker() {
    while (!signal?.aborted) {
      const currentIndex = nextIndex++;
      if (currentIndex >= items.length) break;
      results[currentIndex] = await worker(items[currentIndex], currentIndex);
      completed++;
      if (onProgress) {
        await onProgress(completed, items.length, results[currentIndex]);
      }
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, items.length) }, () => runWorker());
  await Promise.all(workers);
  return results;
}
