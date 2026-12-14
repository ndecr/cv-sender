import { Router } from 'express';
import { enrichmentController } from '../../controllers/index.js';
import { asyncHandler } from '../../middleware/index.js';

const router = Router();

router.post('/run', asyncHandler(enrichmentController.enrichSelected));
router.post('/icebreaker', asyncHandler(enrichmentController.generateIcebreaker));
router.post('/inpi', asyncHandler(enrichmentController.enrichCompanyInpi));

export default router;
