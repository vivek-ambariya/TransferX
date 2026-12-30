import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';
import {
  createShareLink,
  deleteShareLink,
  downloadPublicFile,
  getPublicShare,
  getShareLogs,
  listShareLinks,
  toggleShareLink,
  unlockPublicShare,
} from '../controllers/shareController.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

const publicShareLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: env.nodeEnv === 'test' ? 1000 : 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests to this share link, try again later.' },
});

// Public share endpoints (no login required)
router.get('/public/:token', publicShareLimiter, getPublicShare);
router.post('/public/:token/unlock', publicShareLimiter, unlockPublicShare);
router.get('/public/:token/files/:fileId/download', publicShareLimiter, downloadPublicFile);

// Authenticated owner endpoints
router.use(requireAuth);
router.post('/', createShareLink);
router.get('/', listShareLinks);
router.patch('/:shareId/toggle', toggleShareLink);
router.delete('/:shareId', deleteShareLink);
router.get('/:shareId/logs', getShareLogs);

export default router;
