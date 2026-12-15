import { configService, jobService } from '../../services/index.js';

export async function getConfig(_req, res) {
  const payload = await configService.getAppConfigPayload();
  res.status(200).json(payload);
}

export async function getCredits(_req, res) {
  const credits = await configService.buildCreditsPayload();
  res.status(200).json(credits);
}

export function getEnvSettings(_req, res) {
  res.status(200).json(configService.readEnvSettings());
}

export async function updateEnvSettings(req, res) {
  const payload = await configService.saveEnvSettings(req.body || {});
  res.status(200).json(payload);
}

export async function runDbInit(_req, res) {
  const payload = await configService.reinitializeDatabase();
  res.status(200).json(payload);
}

export async function testLlm(_req, res) {
  const result = await configService.runLlmConnectionTest();
  res.status(result.ok ? 200 : 400).json(result);
}

export function startCollectJob(req, res) {
  const result = jobService.launchCollectJob(req.body || {});
  res.status(202).json(result);
}

export function getActiveJobs(_req, res) {
  res.status(200).json({ jobs: jobService.listActiveJobs() });
}

export function streamJob(req, res) {
  jobService.streamJobEvents(req.params.jobId, req, res);
}

export function cancelJob(req, res) {
  const result = jobService.cancelJobById(req.params.jobId);
  res.status(200).json(result);
}

export function startFranceTravailJob(req, res) {
  const result = jobService.launchFranceTravailJob(req.body || {});
  res.status(202).json(result);
}

export function startBatchAiJob(req, res) {
  const result = jobService.launchBatchAiJob(req.body || {});
  res.status(202).json(result);
}

export function startBodaccJob(req, res) {
  const result = jobService.launchBodaccJob(req.body || {});
  res.status(202).json(result);
}

export function startLbaJob(req, res) {
  const result = jobService.launchLbaJob(req.body || {});
  res.status(202).json(result);
}

export function startLaBonneBoiteJob(req, res) {
  const result = jobService.launchLaBonneBoiteJob(req.body || {});
  res.status(202).json(result);
}

export function startBoampJob(req, res) {
  const result = jobService.launchBoampJob(req.body || {});
  res.status(202).json(result);
}
