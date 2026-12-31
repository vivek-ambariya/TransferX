import { Router } from 'express';
import {
  abortUpload,
  completeUpload,
  getPartUploadUrl,
  getUploadSession,
  initiateUpload,
  recordPartComplete,
} from '../controllers/multipartController.js';
import { requireAuth } from '../middleware/auth.js';
import { uploadRateLimiter } from '../middleware/rateLimiter.js';

const router = Router();

// All multipart upload endpoints require an authenticated user
router.use(requireAuth, uploadRateLimiter);

router.post('/initiate', initiateUpload);
router.get('/:sessionId', getUploadSession);
router.post('/:sessionId/part-url', getPartUploadUrl);
router.post('/:sessionId/part-complete', recordPartComplete);
router.post('/:sessionId/complete', completeUpload);
router.delete('/:sessionId', abortUpload);

export default router;
