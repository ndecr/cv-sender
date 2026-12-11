import { Router } from 'express';
import { companyController } from '../../controllers/index.js';
import { asyncHandler } from '../../middleware/index.js';

const router = Router();

router.get('/', asyncHandler(companyController.listBlacklist));
router.post('/', asyncHandler(companyController.addBlacklist));
router.delete('/:id', asyncHandler(companyController.removeBlacklist));

export default router;
