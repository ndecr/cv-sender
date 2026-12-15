import crypto from 'node:crypto';
import {
  createSearchRun,
  getBlacklistSets,
  getSenderProfile,
  isCompanyBlacklisted,
  listCompanies,
  listCompanySirensByRunId,
  listEmailTemplates,
  updateSearchRunTotal,
  upsertCompanies,
} from '../../models/index.js';
import { HttpError } from '../../middleware/index.js';
import { getResourceLimits, sleep } from '../../utils/index.js';
import { resolvePostalCodeAndCommunes } from '../companies/geoService.js';
import { fetchEntreprisesInRadius } from '../companies/entreprisesService.js';
import { buildCollectFiltersFromBody } from '../companies/companyService.js';
import { collectBoampCompanies } from '../companies/boampService.js';
import { collectBodaccCompanies } from '../companies/bodaccService.js';
import { collectFranceTravailOffers } from '../companies/franceTravailService.js';
import { collectLaBonneBoiteCompanies } from '../companies/laBonneBoiteService.js';
import { collectLbaCompanies } from '../companies/lbaService.js';
import { closeSharedBrowser } from '../enrichment/browserScraperService.js';
import { enrichEntreprises } from '../enrichment/enricherService.js';
import { buildOsmIndex, fetchOsmContacts } from '../enrichment/osmService.js';
import { runBatchAiPreparation } from '../mailer/batchAiService.js';
import { runMailerCampaign } from '../mailer/mailerService.js';

const jobs = new Map();
const JOB_TTL_MS = 60 * 60 * 1000; // 1 heure de rétention après fin d'un job
const JOB_SWEEP_INTERVAL_MS = 10 * 60 * 1000;

export function purgeExpiredJobs(ttlMs = JOB_TTL_MS, now = Date.now()) {
  let removed = 0;
  for (const [id, job] of jobs.entries()) {
    if (job.finishedAt && now - job.finishedAt >= ttlMs && job.clients.size === 0) {
      jobs.delete(id);
      removed++;
    }
  }
  return removed;
}

const sweepTimer = setInterval(() => {
  purgeExpiredJobs();
}, JOB_SWEEP_INTERVAL_MS);
if (typeof sweepTimer.unref === 'function') {
  sweepTimer.unref();
}

function markJobFinished(job, status) {
  job.status = status;
  job.phase = status;
  job.finishedAt = Date.now();
}

export function listActiveJobs() {
  purgeExpiredJobs();
  const active = [];
  for (const job of jobs.values()) {
    if (job.status !== 'running') continue;
    active.push({
      jobId: job.id,
      type: job.type,
      status: job.status,
      phase: job.phase,
      progress: job.progress || null,
      createdAt: job.createdAt,
    });
  }
  active.sort((a, b) => b.createdAt - a.createdAt);
  return active;
}

export function _getJobsRegistryForTest() {
  return jobs;
}

function broadcastEvent(job, eventName, data) {
  const payload = `event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const client of job.clients) {
    try {
      client.write(payload);
    } catch {
      job.clients.delete(client);
    }
  }
}

function createJobRecord(type, phase, initialProgress = {}) {
  const id = crypto.randomUUID();
  const job = {
    id,
    type,
    status: 'running',
    phase,
    progress: initialProgress,
    logs: [],
    clients: new Set(),
    controller: new AbortController(),
    result: undefined,
    error: undefined,
    createdAt: Date.now(),
    finishedAt: null,
  };
  purgeExpiredJobs();
  jobs.set(id, job);
  return job;
}

function createLogPusher(job, maxLogs = 150) {
  return (msg) => {
    const entry = { ts: new Date().toISOString(), msg };
    job.logs.push(entry);
    if (job.logs.length > maxLogs) job.logs.shift();
    broadcastEvent(job, 'log', entry);
  };
}

function computeGeoCentroid(companies) {
  const withGeo = companies.filter(
    (c) => Number.isFinite(c.latitude) && Number.isFinite(c.longitude)
  );
  if (withGeo.length === 0) return null;
  return {
    lat: withGeo.reduce((acc, c) => acc + c.latitude, 0) / withGeo.length,
    lon: withGeo.reduce((acc, c) => acc + c.longitude, 0) / withGeo.length,
  };
}

function accumulateEnrichStats(totalStats, chunkStats) {
  totalStats.totalProcessed += chunkStats.totalProcessed;
  totalStats.skippedAlreadyEnriched += chunkStats.skippedAlreadyEnriched;
  totalStats.emailsFound += chunkStats.emailsFound;
  totalStats.phonesFound += chunkStats.phonesFound;
  totalStats.websitesFound += chunkStats.websitesFound;
  totalStats.hiringTechFound += chunkStats.hiringTechFound;
  totalStats.inpiEnriched += chunkStats.inpiEnriched || 0;
}

/**
 * Enrichit une liste de SIREN par petits lots chargés depuis PostgreSQL (empreinte RAM O(1)).
 */
async function runChunkedEnrichment({
  job,
  sirens,
  runId = null,
  origin = null,
  radiusKm = 50,
  params = {},
  stackKeywords,
  preferredCategoryIds = [],
  skipAlreadyEnriched = true,
  pushLog,
}) {
  const limits = getResourceLimits();
  const chunkSize = limits.enrichChunkSize;
  const requestedConcurrency = Math.max(1, Math.min(12, Number(params.concurrency) || 5));
  const safeConcurrency = Math.min(requestedConcurrency, limits.maxConcurrency);
  const maxToEnrich = Math.max(0, Number(params.enrichLimit) || 0);
  const useOsm = params.useOsm !== false;

  if (limits.lowMemory) {
    pushLog(
      `Mode économie RAM (${limits.totalMemMb} Mo) : lots de ${chunkSize} fiches, parallélisme max ${safeConcurrency}, pause ${limits.chunkPauseMs} ms.`
    );
  }

  const totalStats = {
    totalProcessed: 0,
    skippedAlreadyEnriched: 0,
    osmLoaded: 0,
    emailsFound: 0,
    phonesFound: 0,
    websitesFound: 0,
    hiringTechFound: 0,
    inpiEnriched: 0,
  };

  let osmIndex = null;
  let osmFetched = false;
  let loadedAny = false;
  let scannedCount = 0;
  const targetTotal = maxToEnrich > 0 ? Math.min(maxToEnrich, sirens.length) : sirens.length;

  try {
    for (let offset = 0; offset < sirens.length && !job.controller.signal.aborted; offset += chunkSize) {
      if (maxToEnrich > 0 && totalStats.totalProcessed >= maxToEnrich) break;

      const sliceSirens = sirens.slice(offset, offset + chunkSize);
      const chunk = await listCompanies({ sirens: sliceSirens });
      if (chunk.length === 0) continue;
      loadedAny = true;

      if (useOsm && !osmFetched && !job.controller.signal.aborted) {
        osmFetched = true;
        const osmOrigin = origin || computeGeoCentroid(chunk);
        if (osmOrigin) {
          pushLog('Chargement unique des contacts OpenStreetMap (Overpass) pour tous les lots…');
          const osmRecords = await fetchOsmContacts(osmOrigin, radiusKm, job.controller.signal);
          totalStats.osmLoaded = osmRecords.length;
          if (osmRecords.length > 0) {
            osmIndex = buildOsmIndex(osmRecords);
          }
        }
      }

      const remainingBudget =
        maxToEnrich > 0 ? Math.max(0, maxToEnrich - totalStats.totalProcessed) : 0;
      const baseProcessed = scannedCount;
      const chunkStats = await enrichEntreprises({
        entreprises: chunk,
        origin,
        radiusKm,
        concurrency: safeConcurrency,
        maxToEnrich: remainingBudget,
        useOsm,
        preloadedOsmIndex: osmIndex,
        skipOsmFetch: true,
        closeBrowserOnFinish: false,
        useDomainGuess: params.useDomainGuess !== false,
        useSerper: params.useSerper !== false,
        useBrave: params.useBrave !== false,
        useGooglePlaces: params.useGooglePlaces !== false,
        useWebsiteCrawl: params.useWebsiteCrawl !== false,
        useHunter: params.useHunter !== false,
        useLlm: params.useLlm !== false,
        useInpi: params.useInpi !== false,
        useHeadlessBrowser: Boolean(params.useHeadlessBrowser),
        skipAlreadyEnriched,
        onlyMissingEmail: Boolean(params.onlyMissingEmail),
        jobMode: params.jobMode !== false,
        stackKeywords,
        preferredCategoryIds,
        signal: job.controller.signal,
        checkpointEvery: chunk.length,
        onCheckpoint: async (deltaBatch) => {
          await upsertCompanies(deltaBatch, runId, true);
        },
        onProgress: (p) => {
          job.progress = {
            phase: 'enrich',
            completed: Math.min(targetTotal, baseProcessed + p.completed),
            total: targetTotal,
            emailsFound: totalStats.emailsFound + p.emailsFound,
            phonesFound: totalStats.phonesFound + p.phonesFound,
            websitesFound: totalStats.websitesFound + p.websitesFound,
            hiringTechFound: totalStats.hiringTechFound + p.hiringTechFound,
          };
          broadcastEvent(job, 'progress', job.progress);
        },
      });

      accumulateEnrichStats(totalStats, chunkStats);
      scannedCount += chunk.length;

      job.progress = {
        phase: 'enrich',
        completed: Math.min(targetTotal, scannedCount),
        total: targetTotal,
        emailsFound: totalStats.emailsFound,
        phonesFound: totalStats.phonesFound,
        websitesFound: totalStats.websitesFound,
        hiringTechFound: totalStats.hiringTechFound,
      };
      broadcastEvent(job, 'progress', job.progress);

      if (offset + chunkSize < sirens.length && !job.controller.signal.aborted) {
        await sleep(limits.chunkPauseMs, job.controller.signal);
      }
    }
  } finally {
    await closeSharedBrowser();
  }

  return { stats: totalStats, loadedAny };
}

async function executeFetchJob(job, params) {
  const { categoryIds, apiFilters } = buildCollectFiltersFromBody(params);
  const cp = String(params.codePostal || '').trim();
  const radiusKm = Math.max(1, Math.min(500, Number(params.radiusKm) || 50));
  const limit = Math.max(0, Number(params.limit) || 0);
  const poste = String(params.poste || '').trim();
  const pushLog = createLogPusher(job, 150);
  const limits = getResourceLimits();

  try {
    job.phase = 'geo';
    broadcastEvent(job, 'phase', { phase: 'geo', message: `Résolution du code postal ${cp}…` });
    pushLog(`Résolution géographique de ${cp} (rayon ${radiusKm} km)…`);

    const { origin, communes } = await resolvePostalCodeAndCommunes(
      cp,
      radiusKm,
      job.controller.signal
    );
    if (job.controller.signal.aborted) {
      pushLog('Collecte annulée avant la création du lot.');
      markJobFinished(job, 'cancelled');
      broadcastEvent(job, 'done', { status: 'cancelled', count: 0 });
      return;
    }
    const run = await createSearchRun({
      codePostal: cp,
      communeOrigine: origin.primaryCommune,
      rayonKm: radiusKm,
      preset: params.preset || 'custom',
      filters: { ...apiFilters, categories: categoryIds, poste },
      origin,
    });
    job.runId = run.id;

    pushLog(`Centre : ${origin.primaryCommune} — ${communes.length} communes dans le rayon.`);

    job.phase = 'fetch';
    broadcastEvent(job, 'phase', {
      phase: 'fetch',
      message: 'Collecte en streaming (API Recherche d’Entreprises)…',
    });

    const blacklistSets = await getBlacklistSets();
    let savedTotal = 0;
    let blSkipped = 0;

    await fetchEntreprisesInRadius({
      origin,
      communes,
      radiusKm,
      filters: apiFilters,
      siegeOnly: Boolean(params.siegeOnly),
      excludeOptout: Boolean(params.excludeOptout),
      excludeNoise: Boolean(params.excludeNoise),
      preferredCategoryIds: categoryIds,
      poste,
      limit,
      flushSize: limits.fetchFlushSize,
      onBatchFlush: async (batch) => {
        const allowed = batch.filter((e) => !isCompanyBlacklisted(e, blacklistSets));
        blSkipped += batch.length - allowed.length;
        if (allowed.length > 0) {
          await upsertCompanies(allowed, run.id, false);
          savedTotal += allowed.length;
        }
      },
      signal: job.controller.signal,
      onProgress: (p) => {
        job.progress = { ...p, phase: 'fetch' };
        broadcastEvent(job, 'progress', job.progress);
      },
    });

    if (blSkipped > 0) {
      pushLog(`${blSkipped} entreprise(s) ignorée(s) via votre Blacklist.`);
    }

    await updateSearchRunTotal(run.id, savedTotal);
    pushLog(`${savedTotal} entreprises enregistrées en streaming dans PostgreSQL (run #${run.id}).`);

    if (params.enrich && savedTotal > 0 && !job.controller.signal.aborted) {
      const profile = await getSenderProfile();
      const stackKeywords = params.stackKeywords || profile?.stackKeywords || undefined;
      const runSirens = await listCompanySirensByRunId(run.id);

      job.phase = 'enrich';
      broadcastEvent(job, 'phase', {
        phase: 'enrich',
        message: `Enrichissement par lots (${runSirens.length} entreprises)…`,
      });
      pushLog(`Démarrage de l’enrichissement par lots sur ${runSirens.length} entreprises…`);

      const { stats: enrichStats } = await runChunkedEnrichment({
        job,
        sirens: runSirens,
        runId: run.id,
        origin,
        radiusKm,
        params,
        stackKeywords,
        preferredCategoryIds: categoryIds,
        skipAlreadyEnriched: Boolean(params.skipAlreadyEnriched),
        pushLog,
      });

      pushLog(
        `Enrichissement terminé : ${enrichStats.emailsFound} emails, ${enrichStats.hiringTechFound} recrutent tech, ${enrichStats.websitesFound} sites.`
      );
    }

    markJobFinished(job, job.controller.signal.aborted ? 'cancelled' : 'done');
    broadcastEvent(job, 'done', {
      status: job.status,
      runId: run.id,
      count: savedTotal,
    });
  } catch (err) {
    if (job.controller.signal.aborted) {
      pushLog('Collecte stoppée par l’utilisateur.');
      markJobFinished(job, 'cancelled');
      broadcastEvent(job, 'done', { status: 'cancelled', runId: job.runId || null, count: 0 });
      return;
    }
    markJobFinished(job, 'error');
    job.error = err.message;
    pushLog(`Erreur : ${err.message}`);
    broadcastEvent(job, 'error', { message: err.message });
  }
}

async function executeSelectiveEnrichJob(job, sirens, params) {
  const pushLog = createLogPusher(job, 150);

  try {
    job.phase = 'enrich';
    const profile = await getSenderProfile();
    const stackKeywords = params.stackKeywords || profile?.stackKeywords || undefined;
    const skipAlreadyEnriched = params.skipAlreadyEnriched !== false;

    pushLog(
      `Enrichissement ciblé par lots sur ${sirens.length} entreprises (${skipAlreadyEnriched ? 'ignore celles déjà enrichies' : 'force ré-enrichissement'})…`
    );
    broadcastEvent(job, 'phase', {
      phase: 'enrich',
      message: `Enrichissement par lots de ${sirens.length} entreprises sélectionnées…`,
    });

    const { stats: enrichStats, loadedAny } = await runChunkedEnrichment({
      job,
      sirens,
      runId: null,
      origin: null,
      radiusKm: Number(params.radiusKm) || 50,
      params,
      stackKeywords,
      preferredCategoryIds: [],
      skipAlreadyEnriched,
      pushLog,
    });

    if (!loadedAny) {
      throw new Error('Aucune entreprise correspondante en base.');
    }

    pushLog(
      `Enrichissement sauvegardé : ${enrichStats.emailsFound} emails, ${enrichStats.hiringTechFound} recrutent tech` +
        (enrichStats.skippedAlreadyEnriched > 0
          ? ` (${enrichStats.skippedAlreadyEnriched} déjà enrichies ignorées)`
          : '')
    );

    job.result = enrichStats;
    markJobFinished(job, job.controller.signal.aborted ? 'cancelled' : 'done');
    broadcastEvent(job, 'done', {
      status: job.status,
      stats: enrichStats,
    });
  } catch (err) {
    if (job.controller.signal.aborted) {
      pushLog('Enrichissement stoppé par l’utilisateur.');
      markJobFinished(job, 'cancelled');
      broadcastEvent(job, 'done', { status: 'cancelled', stats: job.result || {} });
      return;
    }
    markJobFinished(job, 'error');
    job.error = err.message;
    pushLog(`Erreur : ${err.message}`);
    broadcastEvent(job, 'error', { message: err.message });
  }
}

async function executeCampaignJob(job, params) {
  const pushLog = createLogPusher(job, 200);

  try {
    job.phase = 'mailer';
    const [profile, templates] = await Promise.all([getSenderProfile(), listEmailTemplates()]);
    if (!profile || !profile.firstName || !profile.lastName || !profile.email) {
      throw new Error('Complétez votre profil expéditeur (Prénom, Nom, Email) avant de lancer une campagne.');
    }

    const sirens = Array.isArray(params.sirens) ? params.sirens : [];
    const companies = sirens.length > 0 ? await listCompanies({ sirens }) : await listCompanies();

    const stats = await runMailerCampaign({
      companies,
      profile,
      templates,
      templateId: params.templateId || null,
      autoMatchSector: params.autoMatchSector !== false,
      isFollowup: Boolean(params.isFollowup),
      attachmentNames: Array.isArray(params.attachments) ? params.attachments : null,
      verifyMx: params.verifyMx !== false,
      respectDailyLimit: params.respectDailyLimit !== false,
      attachCoverLetter: Boolean(params.attachCoverLetter),
      autoGenerateCoverLetter: Boolean(params.autoGenerateCoverLetter),
      businessHoursOnly: Boolean(params.businessHoursOnly),
      scheduledAt: params.scheduledAt || null,
      dryRun: Boolean(params.dryRun),
      force: Boolean(params.force),
      limit: Math.max(0, Number(params.limit) || 0),
      delayMinMs: Number(params.delayMinMs) || Number(process.env.DELAY_MIN_MS) || 5000,
      delayMaxMs: Number(params.delayMaxMs) || Number(process.env.DELAY_MAX_MS) || 12000,
      signal: job.controller.signal,
      onProgress: (p) => {
        job.progress = { ...p, phase: 'mailer' };
        broadcastEvent(job, 'progress', job.progress);
      },
      onLog: pushLog,
    });

    job.result = stats;
    markJobFinished(job, job.controller.signal.aborted ? 'cancelled' : 'done');
    broadcastEvent(job, 'done', {
      status: job.status,
      stats,
    });
  } catch (err) {
    if (job.controller.signal.aborted) {
      pushLog('Campagne stoppée par l’utilisateur.');
      markJobFinished(job, 'cancelled');
      broadcastEvent(job, 'done', { status: 'cancelled', stats: job.result || {} });
      return;
    }
    markJobFinished(job, 'error');
    job.error = err.message;
    pushLog(`Erreur : ${err.message}`);
    broadcastEvent(job, 'error', { message: err.message });
  }
}

export function launchCollectJob(params) {
  if (!params?.codePostal || !/^\d{5}$/.test(String(params.codePostal).trim())) {
    throw new HttpError(400, 'Code postal invalide (5 chiffres attendus, ex: 75001).');
  }
  const job = createJobRecord('fetch', 'starting', {});
  void executeFetchJob(job, params);
  return { jobId: job.id };
}

export function launchLaBonneBoiteJob(params = {}) {
  const cp = String(params.codePostal || '').trim();
  if (!/^\d{5}$/.test(cp)) {
    throw new HttpError(400, 'Code postal invalide (5 chiffres attendus, ex: 17139).');
  }

  const job = createJobRecord('la-bonne-boite', 'geo', { percent: 0 });
  const pushLog = createLogPusher(job, 200);

  void (async () => {
    try {
      const result = await collectLaBonneBoiteCompanies({
        codePostal: cp,
        radiusKm: params.radiusKm,
        romes: params.romes,
        limit: params.limit,
        signal: job.controller.signal,
        onLog: pushLog,
        onProgress: (p) => {
          job.progress = p;
          broadcastEvent(job, 'progress', p);
        },
      });
      job.result = result;
      markJobFinished(job, job.controller.signal.aborted ? 'cancelled' : 'done');
      broadcastEvent(job, 'done', { status: job.status, stats: result, run: result.run });
    } catch (err) {
      job.error = err.message;
      markJobFinished(job, 'error');
      pushLog(`ERREUR : ${err.message}`);
      broadcastEvent(job, 'error', { message: err.message });
    }
  })();

  return { jobId: job.id };
}

export function launchBoampJob(params = {}) {
  const cp = String(params.codePostal || '').trim();
  if (!/^\d{5}$/.test(cp)) {
    throw new HttpError(400, 'Code postal invalide (5 chiffres attendus, ex: 17139).');
  }

  const job = createJobRecord('boamp', 'geo', { percent: 0 });
  const pushLog = createLogPusher(job, 200);

  void (async () => {
    try {
      const result = await collectBoampCompanies({
        codePostal: cp,
        days: params.days,
        keywords: params.keywords,
        limit: params.limit,
        signal: job.controller.signal,
        onLog: pushLog,
        onProgress: (p) => {
          job.progress = p;
          broadcastEvent(job, 'progress', p);
        },
      });
      job.result = result;
      markJobFinished(job, job.controller.signal.aborted ? 'cancelled' : 'done');
      broadcastEvent(job, 'done', { status: job.status, stats: result, run: result.run });
    } catch (err) {
      job.error = err.message;
      markJobFinished(job, 'error');
      pushLog(`ERREUR : ${err.message}`);
      broadcastEvent(job, 'error', { message: err.message });
    }
  })();

  return { jobId: job.id };
}

export function launchSelectiveEnrichJob(params) {
  const sirens = Array.isArray(params?.sirens) ? params.sirens : [];
  if (sirens.length === 0) {
    throw new HttpError(400, 'Sélectionnez au moins une entreprise à enrichir.');
  }
  const job = createJobRecord('enrich', 'enrich', {
    phase: 'enrich',
    completed: 0,
    total: sirens.length,
  });
  void executeSelectiveEnrichJob(job, sirens, params);
  return { jobId: job.id };
}

export function launchCampaignJob(params) {
  const job = createJobRecord('mailer', 'mailer', {
    phase: 'mailer',
    processed: 0,
    total: Array.isArray(params?.sirens) ? params.sirens.length : 0,
  });
  void executeCampaignJob(job, params || {});
  return { jobId: job.id };
}

export function streamJobEvents(jobId, req, res) {
  const job = jobs.get(jobId);
  if (!job) {
    throw new HttpError(404, 'Job introuvable');
  }

  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
    'Access-Control-Allow-Origin': '*',
  });

  job.clients.add(res);
  res.write(
    `event: init\ndata: ${JSON.stringify({
      type: job.type,
      status: job.status,
      phase: job.phase,
      progress: job.progress,
      logs: job.logs,
    })}\n\n`
  );

  if (job.status === 'done' || job.status === 'cancelled') {
    res.write(
      `event: done\ndata: ${JSON.stringify({
        status: job.status,
        stats: job.result,
      })}\n\n`
    );
  } else if (job.status === 'error') {
    res.write(
      `event: error\ndata: ${JSON.stringify({
        message: job.error || 'Erreur pendant le traitement.',
      })}\n\n`
    );
  }

  req.on('close', () => job.clients.delete(res));
}

export function cancelJobById(jobId) {
  const job = jobs.get(jobId);
  if (!job) {
    throw new HttpError(404, 'Job introuvable');
  }
  if (!job.controller.signal.aborted) {
    const pushLog = createLogPusher(job, 200);
    pushLog('Arrêt demandé par l’utilisateur… sauvegarde des données en cours.');
    job.controller.abort();
  }
  return { ok: true, status: job.status };
}

export function launchFranceTravailJob(params = {}) {
  const cp = String(params.codePostal || '').trim();
  if (!/^\d{5}$/.test(cp)) {
    throw new HttpError(400, 'Code postal invalide (5 chiffres attendus, ex: 17139).');
  }

  const job = createJobRecord('france-travail', 'geo', { percent: 0 });
  const pushLog = createLogPusher(job, 200);

  void (async () => {
    try {
      const result = await collectFranceTravailOffers({
        codePostal: cp,
        radiusKm: params.radiusKm,
        keywords: params.keywords,
        limit: params.limit,
        signal: job.controller.signal,
        onLog: pushLog,
        onProgress: (p) => {
          job.progress = p;
          broadcastEvent(job, 'progress', p);
        },
      });
      job.result = result;
      markJobFinished(job, job.controller.signal.aborted ? 'cancelled' : 'done');
      broadcastEvent(job, 'done', { status: job.status, stats: result, run: result.run });
    } catch (err) {
      job.error = err.message;
      markJobFinished(job, 'error');
      pushLog(`ERREUR : ${err.message}`);
      broadcastEvent(job, 'error', { message: err.message });
    }
  })();

  return { jobId: job.id };
}

export function launchBatchAiJob(params = {}) {
  const sirens = Array.isArray(params.sirens) ? params.sirens.filter(Boolean) : [];
  if (sirens.length === 0) {
    throw new HttpError(400, 'Sélectionnez au moins une entreprise pour la préparation IA par lot.');
  }

  const job = createJobRecord('prepare-ai', 'prepare-ai', { done: 0, total: sirens.length, percent: 0 });
  const pushLog = createLogPusher(job, 250);

  void (async () => {
    try {
      const stats = await runBatchAiPreparation({
        sirens,
        generateIcebreaker: params.generateIcebreaker !== false,
        generateCoverLetter: params.generateCoverLetter !== false,
        overwriteExisting: Boolean(params.overwriteExisting),
        signal: job.controller.signal,
        onLog: pushLog,
        onProgress: (p) => {
          job.progress = p;
          broadcastEvent(job, 'progress', p);
        },
      });
      job.result = stats;
      markJobFinished(job, job.controller.signal.aborted ? 'cancelled' : 'done');
      broadcastEvent(job, 'done', { status: job.status, stats });
    } catch (err) {
      job.error = err.message;
      markJobFinished(job, 'error');
      pushLog(`ERREUR : ${err.message}`);
      broadcastEvent(job, 'error', { message: err.message });
    }
  })();

  return { jobId: job.id };
}


export function launchBodaccJob(params = {}) {
  const cp = String(params.codePostal || '').trim();
  if (!/^\d{5}$/.test(cp)) {
    throw new HttpError(400, 'Code postal invalide (5 chiffres attendus, ex: 17139).');
  }

  const job = createJobRecord('bodacc', 'geo', { percent: 0 });
  const pushLog = createLogPusher(job, 200);

  void (async () => {
    try {
      const result = await collectBodaccCompanies({
        codePostal: cp,
        days: params.days,
        limit: params.limit,
        companiesOnly: params.companiesOnly !== false,
        signal: job.controller.signal,
        onLog: pushLog,
        onProgress: (p) => {
          job.progress = p;
          broadcastEvent(job, 'progress', p);
        },
      });
      job.result = result;
      markJobFinished(job, job.controller.signal.aborted ? 'cancelled' : 'done');
      broadcastEvent(job, 'done', { status: job.status, stats: result, run: result.run });
    } catch (err) {
      job.error = err.message;
      markJobFinished(job, 'error');
      pushLog(`ERREUR : ${err.message}`);
      broadcastEvent(job, 'error', { message: err.message });
    }
  })();

  return { jobId: job.id };
}

export function launchLbaJob(params = {}) {
  const cp = String(params.codePostal || '').trim();
  if (!/^\d{5}$/.test(cp)) {
    throw new HttpError(400, 'Code postal invalide (5 chiffres attendus, ex: 17139).');
  }

  const job = createJobRecord('lba', 'geo', { percent: 0 });
  const pushLog = createLogPusher(job, 200);

  void (async () => {
    try {
      const result = await collectLbaCompanies({
        codePostal: cp,
        radiusKm: params.radiusKm,
        romes: params.romes,
        signal: job.controller.signal,
        onLog: pushLog,
        onProgress: (p) => {
          job.progress = p;
          broadcastEvent(job, 'progress', p);
        },
      });
      job.result = result;
      markJobFinished(job, job.controller.signal.aborted ? 'cancelled' : 'done');
      broadcastEvent(job, 'done', { status: job.status, stats: result, run: result.run });
    } catch (err) {
      job.error = err.message;
      markJobFinished(job, 'error');
      pushLog(`ERREUR : ${err.message}`);
      broadcastEvent(job, 'error', { message: err.message });
    }
  })();

  return { jobId: job.id };
}
