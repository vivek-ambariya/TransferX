import { Router } from 'express';
import {
  changePassword,
  getMe,
  getSessions,
  login,
  logout,
  logoutAll,
  refresh,
  register,
  revokeSession,
  updateProfile,
} from '../controllers/authController.js';
import { requireAuth } from '../middleware/auth.js';
import { authRateLimiter } from '../middleware/rateLimiter.js';

const router = Router();

router.post('/register', authRateLimiter, register);
router.post('/login', authRateLimiter, login);
router.post('/refresh', refresh);
router.post('/logout', logout);

router.post('/logout-all', requireAuth, logoutAll);
router.get('/me', requireAuth, getMe);
router.patch('/profile', requireAuth, updateProfile);
router.patch('/password', requireAuth, changePassword);
router.get('/sessions', requireAuth, getSessions);
router.delete('/sessions/:sessionId', requireAuth, revokeSession);

export default router;
