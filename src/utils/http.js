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
