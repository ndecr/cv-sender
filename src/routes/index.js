import { Router } from 'express';
import { companyController } from '../controllers/index.js';
import { asyncHandler } from '../middleware/index.js';
import { blacklistRoutes, companyRoutes, runRoutes } from './companies/index.js';
import { enrichmentRoutes } from './enrichment/index.js';
import { mailerRoutes } from './mailer/index.js';
import { systemRoutes } from './system/index.js';

const router = Router();

router
  .use('/companies', companyRoutes)
  .use('/runs', runRoutes)
  .use('/blacklist', blacklistRoutes)
  .get('/analytics', asyncHandler(companyController.getAnalytics))
  .use('/enrichment', enrichmentRoutes)
  .use('/mailer', mailerRoutes)
  .use('/', systemRoutes);

export default router;
