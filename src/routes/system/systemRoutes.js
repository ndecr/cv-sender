import { Router } from 'express';
import { systemController } from '../../controllers/index.js';
import { asyncHandler } from '../../middleware/index.js';

const router = Router();

router.get('/config', asyncHandler(systemController.getConfig));
router.get('/credits', asyncHandler(systemController.getCredits));

router.get('/settings/env', asyncHandler(systemController.getEnvSettings));
router.put('/settings/env', asyncHandler(systemController.updateEnvSettings));
router.post('/settings/db-init', asyncHandler(systemController.runDbInit));
router.post('/settings/test-llm', asyncHandler(systemController.testLlm));

router.post('/jobs/start', asyncHandler(systemController.startCollectJob));
router.post('/jobs/france-travail', asyncHandler(systemController.startFranceTravailJob));
router.post('/jobs/bodacc', asyncHandler(systemController.startBodaccJob));
router.post('/jobs/lba', asyncHandler(systemController.startLbaJob));
router.post('/jobs/la-bonne-boite', asyncHandler(systemController.startLaBonneBoiteJob));
router.post('/jobs/boamp', asyncHandler(systemController.startBoampJob));
router.post('/jobs/prepare-ai', asyncHandler(systemController.startBatchAiJob));
router.get('/jobs/active', asyncHandler(systemController.getActiveJobs));
router.get('/jobs/:jobId/stream', asyncHandler(systemController.streamJob));
router.post('/jobs/:jobId/cancel', asyncHandler(systemController.cancelJob));

export default router;
