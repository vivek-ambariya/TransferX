import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';

// Create a short-lived JWT access token for API authorization
export function signAccessToken(payload) {
  return jwt.sign(payload, env.jwtAccessSecret, {
    expiresIn: env.jwtAccessExpiresIn,
  });
}

// Verify and decode a JWT access token
export function verifyAccessToken(token) {
  return jwt.verify(token, env.jwtAccessSecret);
}

// Create a long-lived JWT refresh token with a unique jti so every rotation is distinct
export function signRefreshToken(payload) {
  return jwt.sign({ ...payload, jti: crypto.randomUUID() }, env.jwtRefreshSecret, {
    expiresIn: `${env.jwtRefreshExpiresDays}d`,
  });
}

// Verify and decode a JWT refresh token
export function verifyRefreshToken(token) {
  return jwt.verify(token, env.jwtRefreshSecret);
}

// Hash a token with SHA-256 before storing or comparing it in the Session collection
export function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}
