import test from 'node:test';
import assert from 'node:assert/strict';
import {
  fetchWithRetry,
  getResourceLimits,
  isAbortError,
  mapWithConcurrency,
  readResponseTextLimited,
  sleep,
} from '../../src/utils/index.js';

test('sleep(ms, signal) se résout immédiatement lorsque AbortSignal est déclenché', async () => {
  const controller = new AbortController();
  const started = Date.now();
  setTimeout(() => controller.abort(), 25);

  await sleep(5000, controller.signal);
  const elapsed = Date.now() - started;

  assert.ok(elapsed < 500, `sleep aurait dû s’interrompre vite (durée: ${elapsed}ms)`);
});

test('mapWithConcurrency s’arrête immédiatement dès que signal est annulé', async () => {
  const controller = new AbortController();
  const items = Array.from({ length: 20 }, (_, i) => i + 1);
  const processed = [];

  await mapWithConcurrency(
    items,
    2,
    async (item) => {
      processed.push(item);
      if (processed.length >= 3) {
        controller.abort();
      }
      await sleep(10, controller.signal);
      return item;
    },
    null,
    controller.signal
  );

  assert.ok(processed.length <= 5, `Trop d’items traités après abort (${processed.length})`);
});

test('fetchWithRetry rejette immédiatement avec AbortError si signal est déjà annulé', async () => {
  const controller = new AbortController();
  controller.abort();

  await assert.rejects(
    () => fetchWithRetry('http://127.0.0.1:1/never-called', { signal: controller.signal }),
    (err) => isAbortError(err)
  );
});


test('getResourceLimits active le mode économie RAM sur une machine <= 4 Go (Raspberry Pi) et respecte les surcharges env', () => {
  const piLimits = getResourceLimits(2 * 1024 ** 3, {});
  assert.equal(piLimits.lowMemory, true);
  assert.equal(piLimits.maxConcurrency, 2);
  assert.equal(piLimits.enrichChunkSize, 30);
  assert.equal(piLimits.fetchFlushSize, 200);
  assert.equal(piLimits.browserRecycleEvery, 15);

  const desktopLimits = getResourceLimits(16 * 1024 ** 3, {});
  assert.equal(desktopLimits.lowMemory, false);
  assert.equal(desktopLimits.maxConcurrency, 8);
  assert.equal(desktopLimits.enrichChunkSize, 100);

  const overridden = getResourceLimits(2 * 1024 ** 3, {
    MAX_ENRICH_CONCURRENCY: '3',
    ENRICH_CHUNK_SIZE: '40',
  });
  assert.equal(overridden.maxConcurrency, 3);
  assert.equal(overridden.enrichChunkSize, 40);
});

test('readResponseTextLimited interrompt le flux HTTP dès maxBytes sans lire la suite', async () => {
  let chunksPulled = 0;
  let cancelled = false;
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    pull(controller) {
      chunksPulled++;
      controller.enqueue(encoder.encode('A'.repeat(100)));
    },
    cancel() {
      cancelled = true;
    },
  });

  const text = await readResponseTextLimited(new Response(stream), 250);
  assert.equal(text.length, 250);
  assert.equal(cancelled, true);
  assert.ok(chunksPulled <= 4, `Trop de chunks lus : ${chunksPulled}`);
});
