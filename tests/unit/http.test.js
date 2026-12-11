import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchWithRetry, isAbortError, mapWithConcurrency, sleep } from '../../src/utils/index.js';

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
