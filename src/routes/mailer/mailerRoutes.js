import { Router } from 'express';
import { mailerController } from '../../controllers/index.js';
import { asyncHandler } from '../../middleware/index.js';

const router = Router();

router.get('/profile', asyncHandler(mailerController.getProfile));
router.put('/profile', asyncHandler(mailerController.saveProfile));
router.post('/profile/parse-cv', asyncHandler(mailerController.parseCv));
router.post('/profile/linkedin-pdf', asyncHandler(mailerController.uploadLinkedinPdf));
router.post('/profile/linkedin-sync', asyncHandler(mailerController.syncLinkedin));
router.put('/profile/linkedin-manual', asyncHandler(mailerController.saveLinkedinManual));

router.post('/signature', asyncHandler(mailerController.uploadSignature));
router.get('/signature/image', asyncHandler(mailerController.getSignatureImage));
router.delete('/signature', asyncHandler(mailerController.deleteSignature));

router.get('/cover-letters/:siren', asyncHandler(mailerController.getCoverLetter));
router.post('/cover-letters/:siren/generate', asyncHandler(mailerController.generateCoverLetter));
router.put('/cover-letters/:siren', asyncHandler(mailerController.updateCoverLetter));
router.get('/cover-letters/:siren/pdf', asyncHandler(mailerController.downloadCoverLetterPdf));
router.delete('/cover-letters/:siren', asyncHandler(mailerController.deleteCoverLetter));

router.post('/imap/verify', asyncHandler(mailerController.verifyImap));
router.post('/imap/sync', asyncHandler(mailerController.syncImap));

router.get('/templates', asyncHandler(mailerController.listTemplates));
router.post('/templates', asyncHandler(mailerController.createTemplate));
router.put('/templates/:id', asyncHandler(mailerController.updateTemplate));
router.delete('/templates/:id', asyncHandler(mailerController.deleteTemplate));

router.get('/attachments', asyncHandler(mailerController.listAttachments));
router.post('/attachments', asyncHandler(mailerController.uploadAttachment));
router.delete('/attachments/:filename', asyncHandler(mailerController.removeAttachment));

router.post('/verify', asyncHandler(mailerController.verifySmtp));
router.get('/deliverability', asyncHandler(mailerController.auditDeliverability));
router.post('/spam-check', asyncHandler(mailerController.checkTemplateSpam));

router.get('/personas', asyncHandler(mailerController.getPersonas));
router.post('/personas', asyncHandler(mailerController.createCandidatePersona));
router.put('/personas/:id', asyncHandler(mailerController.updateCandidatePersona));
router.post('/personas/:id/parse-cv', asyncHandler(mailerController.parseCandidatePersonaCv));
router.post('/personas/:id/activate', asyncHandler(mailerController.activateCandidatePersona));
router.delete('/personas/:id', asyncHandler(mailerController.removeCandidatePersona));

router.post('/preview', asyncHandler(mailerController.previewEmail));
router.post('/send', asyncHandler(mailerController.sendCampaign));
router.get('/logs', asyncHandler(mailerController.listLogs));
router.get('/logs/:id', asyncHandler(mailerController.getLogDetail));
router.get('/logs/:id/attachments/:filename', asyncHandler(mailerController.downloadArchivedAttachment));
router.delete('/logs', asyncHandler(mailerController.purgeLogs));
router.delete('/logs/:id', asyncHandler(mailerController.removeLog));

export default router;
