import { Router } from 'express';
import { companyController } from '../../controllers/index.js';
import { asyncHandler } from '../../middleware/index.js';

const router = Router();

router.delete('/', asyncHandler(companyController.removeAllRuns));
router.delete('/:id', asyncHandler(companyController.removeRun));

export default router;
