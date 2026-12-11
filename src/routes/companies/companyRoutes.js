import { Router } from 'express';
import { companyController, enrichmentController } from '../../controllers/index.js';
import { asyncHandler } from '../../middleware/index.js';

const router = Router();

router.get('/', asyncHandler(companyController.list));
router.get('/sirens', asyncHandler(companyController.listSirens));
router.post('/', asyncHandler(companyController.create));
router.post('/bulk-status', asyncHandler(companyController.bulkStatus));
router.post('/verify-mx', asyncHandler(companyController.verifyMx));
router.post('/delete', asyncHandler(companyController.remove));
router.post('/purge-without-email', asyncHandler(companyController.purgeWithoutEmail));
router.post('/import-csv', asyncHandler(companyController.importCsv));
router.post('/export', asyncHandler(companyController.exportCompanies));
router.post('/enrich', asyncHandler(enrichmentController.enrichSelected));
router.post('/ai-review', asyncHandler(companyController.aiReviewQueue));
router.get('/:siren/logs', asyncHandler(companyController.logs));
router.get('/:siren/activities', asyncHandler(companyController.listActivities));
router.post('/:siren/activities', asyncHandler(companyController.addActivity));
router.delete('/:siren/activities/:id', asyncHandler(companyController.removeActivity));
router.get('/:siren/calendar.ics', asyncHandler(companyController.downloadCalendarIcs));
router.get('/:siren/interview-brief', asyncHandler(companyController.getInterviewBrief));
router.post('/:siren/interview-brief/generate', asyncHandler(companyController.generateInterviewBrief));
router.patch('/:siren', asyncHandler(companyController.patch));

export default router;
