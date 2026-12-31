import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';

// Limit login and registration attempts per IP
export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: env.nodeEnv === 'test' ? 1000 : 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts, please try again later.' },
});

// Prevent brute-forcing 6-digit cross-device transfer PINs
export const pinPairRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: env.nodeEnv === 'test' ? 1000 : 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many pairing attempts, please try again later.' },
});

// Protect multipart upload initiation and signing endpoints from abuse
export const uploadRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: env.nodeEnv === 'test' ? 1000 : 120,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many upload requests, please slow down.' },
});
