import test from 'node:test';
import assert from 'node:assert/strict';
import { jobService } from '../../src/services/index.js';

test('jobService.purgeExpiredJobs purge les jobs terminés expirés sans clients SSE et conserve les actifs', () => {
  const registry = jobService._getJobsRegistryForTest();
  registry.clear();

  const now = Date.now();
  const makeJob = (id, finishedAt, hasClient = false) => ({
    id,
    type: 'collect',
    status: finishedAt ? 'done' : 'running',
    phase: finishedAt ? 'done' : 'fetch',
    progress: {},
    logs: [],
    clients: hasClient ? new Set([{ write: () => {} }]) : new Set(),
    controller: new AbortController(),
    createdAt: now - 3 * 60 * 60 * 1000,
    finishedAt,
  });

  registry.set('job-running', makeJob('job-running', null));
  registry.set('job-recent', makeJob('job-recent', now - 5 * 60 * 1000));
  registry.set('job-expired', makeJob('job-expired', now - 2 * 60 * 60 * 1000));
  registry.set('job-expired-with-client', makeJob('job-expired-with-client', now - 2 * 60 * 60 * 1000, true));

  const purged = jobService.purgeExpiredJobs(60 * 60 * 1000, now);

  assert.equal(purged, 1);
  assert.equal(registry.has('job-running'), true, 'Le job en cours doit être conservé');
  assert.equal(registry.has('job-recent'), true, 'Le job récemment terminé doit être conservé');
  assert.equal(registry.has('job-expired'), false, 'Le job expiré sans clients doit être purgé');
  assert.equal(
    registry.has('job-expired-with-client'),
    true,
    'Le job avec client SSE actif doit être conservé'
  );

  registry.clear();
});

test('jobService.cancelJobById annule le AbortController, journalise l’arrêt et rejette les ID inconnus', () => {
  const registry = jobService._getJobsRegistryForTest();
  registry.clear();

  const controller = new AbortController();
  const job = {
    id: 'job-cancel-test',
    type: 'fetch',
    status: 'running',
    phase: 'fetch',
    progress: {},
    logs: [],
    clients: new Set(),
    controller,
    createdAt: Date.now(),
    finishedAt: null,
  };
  registry.set(job.id, job);

  const res = jobService.cancelJobById(job.id);
  assert.equal(res.ok, true);
  assert.equal(controller.signal.aborted, true);
  assert.equal(job.logs.length, 1);
  assert.match(job.logs[0].msg, /Arrêt demandé/i);

  assert.throws(() => jobService.cancelJobById('unknown-id'), /introuvable/i);
  registry.clear();
});

test('jobService.streamJobEvents rejoue event: error si le client SSE se connecte après un échec immédiat', () => {
  const registry = jobService._getJobsRegistryForTest();
  registry.clear();

  const job = {
    id: 'job-instant-err',
    type: 'mailer',
    status: 'error',
    phase: 'error',
    progress: {},
    logs: [],
    clients: new Set(),
    controller: new AbortController(),
    error: 'Complétez votre profil expéditeur',
    createdAt: Date.now(),
    finishedAt: Date.now(),
  };
  registry.set(job.id, job);

  const chunks = [];
  const fakeReq = { on: () => {} };
  const fakeRes = {
    writeHead: () => {},
    write: (chunk) => chunks.push(chunk),
  };

  jobService.streamJobEvents(job.id, fakeReq, fakeRes);
  const fullStream = chunks.join('');
  assert.match(fullStream, /event: init/);
  assert.match(fullStream, /event: error/);
  assert.match(fullStream, /Complétez votre profil expéditeur/);

  registry.clear();
});


test('launchLaBonneBoiteJob et launchBoampJob acceptent un code postal 5 chiffres valide et rejettent les formats invalides', async () => {
  const { launchBoampJob, launchLaBonneBoiteJob, cancelJobById } = await import('../../src/services/system/jobService.js');
  assert.throws(() => launchLaBonneBoiteJob({ codePostal: 'abc' }), /Code postal invalide/);
  assert.throws(() => launchBoampJob({ codePostal: 'ddddd' }), /Code postal invalide/);

  const lbb = launchLaBonneBoiteJob({ codePostal: '17139', radiusKm: 20 });
  assert.ok(lbb.jobId);
  cancelJobById(lbb.jobId);

  const boamp = launchBoampJob({ codePostal: '17139', days: 30 });
  assert.ok(boamp.jobId);
  cancelJobById(boamp.jobId);
});


test('jobService.listActiveJobs retourne uniquement les jobs en cours (running) pour la reconnexion SSE', async () => {
  const { listActiveJobs, _getJobsRegistryForTest } = await import('../../src/services/system/jobService.js');
  const registry = _getJobsRegistryForTest();
  registry.set('active-test-1', {
    id: 'active-test-1',
    type: 'enrich',
    status: 'running',
    phase: 'enrich',
    progress: { completed: 120, total: 5000 },
    logs: [],
    clients: new Set(),
    controller: new AbortController(),
    createdAt: Date.now(),
    finishedAt: null,
  });
  registry.set('done-test-1', {
    id: 'done-test-1',
    type: 'enrich',
    status: 'done',
    phase: 'done',
    progress: null,
    logs: [],
    clients: new Set(),
    controller: new AbortController(),
    createdAt: Date.now() - 1000,
    finishedAt: Date.now(),
  });
  try {
    const active = listActiveJobs();
    assert.ok(active.some((j) => j.jobId === 'active-test-1' && j.progress.completed === 120));
    assert.ok(!active.some((j) => j.jobId === 'done-test-1'));
  } finally {
    registry.delete('active-test-1');
    registry.delete('done-test-1');
  }
});
