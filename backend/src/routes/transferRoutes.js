import { Router } from 'express';
import {
  closeTransferSession,
  createTransferSession,
  getPairedSessionInfo,
  guestConfirmUpload,
  guestDownloadFile,
  guestPresignUpload,
  listTransferSessions,
  pairDevice,
  requireTransferToken,
} from '../controllers/transferController.js';
import { requireAuth } from '../middleware/auth.js';
import { pinPairRateLimiter } from '../middleware/rateLimiter.js';

const router = Router();

// Guest device pairing & transfer routes (no login required)
router.post('/pair', pinPairRateLimiter, pairDevice);
router.get('/session', requireTransferToken, getPairedSessionInfo);
router.post('/presign-upload', requireTransferToken, guestPresignUpload);
router.post('/confirm-upload', requireTransferToken, guestConfirmUpload);
router.get('/files/:fileId/download', requireTransferToken, guestDownloadFile);

// Initiator routes (logged-in user)
router.post('/', requireAuth, createTransferSession);
router.get('/', requireAuth, listTransferSessions);
router.delete('/:transferId', requireAuth, closeTransferSession);

export default router;
