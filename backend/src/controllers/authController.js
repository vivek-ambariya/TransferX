import mongoose from 'mongoose';
import { z } from 'zod';
import { env } from '../config/env.js';
import { User } from '../models/User.js';
import { Session } from '../models/Session.js';
import { AppError, asyncHandler } from '../utils/errors.js';
import {
  hashToken,
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
} from '../utils/jwt.js';

const REFRESH_COOKIE_NAME = 'refreshToken';

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80),
  email: z.string().trim().email('Valid email is required').toLowerCase(),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
});

const loginSchema = z.object({
  email: z.string().trim().email('Valid email is required').toLowerCase(),
  password: z.string().min(1, 'Password is required'),
});

const updateProfileSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: z
    .string()
    .min(8, 'New password must be at least 8 characters')
    .max(128),
});

function refreshCookieOptions() {
  return {
    httpOnly: true,
    secure: env.nodeEnv === 'production',
    sameSite: 'lax',
    path: '/api/auth',
    maxAge: env.jwtRefreshExpiresDays * 24 * 60 * 60 * 1000,
  };
}

function clearRefreshCookie(res) {
  res.clearCookie(REFRESH_COOKIE_NAME, {
    httpOnly: true,
    secure: env.nodeEnv === 'production',
    sameSite: 'lax',
    path: '/api/auth',
  });
}

async function createSessionAndTokens(user, req, res) {
  const sessionId = new mongoose.Types.ObjectId();
  const payload = { sub: user._id.toString(), sid: sessionId.toString() };

  const accessToken = signAccessToken(payload);
  const refreshToken = signRefreshToken(payload);

  const expiresAt = new Date(
    Date.now() + env.jwtRefreshExpiresDays * 24 * 60 * 60 * 1000
  );

  await Session.create({
    _id: sessionId,
    userId: user._id,
    tokenHash: hashToken(refreshToken),
    userAgent: req.get('user-agent') || 'Unknown device',
    ipAddress: req.ip || req.socket?.remoteAddress || '',
    expiresAt,
  });

  res.cookie(REFRESH_COOKIE_NAME, refreshToken, refreshCookieOptions());
  return accessToken;
}

export const register = asyncHandler(async (req, res) => {
  const data = registerSchema.parse(req.body);

  const existing = await User.findOne({ email: data.email });
  if (existing) {
    throw new AppError('An account with this email already exists', 409);
  }

  const passwordHash = await User.hashPassword(data.password);
  const user = await User.create({
    name: data.name,
    email: data.email,
    passwordHash,
  });

  const accessToken = await createSessionAndTokens(user, req, res);

  res.status(201).json({
    user: user.toPublicJSON(),
    accessToken,
  });
});

export const login = asyncHandler(async (req, res) => {
  const data = loginSchema.parse(req.body);

  const user = await User.findOne({ email: data.email }).select('+passwordHash');
  if (!user) {
    throw new AppError('Invalid email or password', 401);
  }

  const isMatch = await user.comparePassword(data.password);
  if (!isMatch) {
    throw new AppError('Invalid email or password', 401);
  }

  const accessToken = await createSessionAndTokens(user, req, res);

  res.json({
    user: user.toPublicJSON(),
    accessToken,
  });
});

export const refresh = asyncHandler(async (req, res) => {
  const incomingToken = req.cookies?.[REFRESH_COOKIE_NAME];
  if (!incomingToken) {
    throw new AppError('Refresh token missing', 401);
  }

  let decoded;
  try {
    decoded = verifyRefreshToken(incomingToken);
  } catch {
    clearRefreshCookie(res);
    throw new AppError('Invalid or expired refresh token', 401);
  }

  const session = await Session.findById(decoded.sid);
  if (!session || session.revokedAt || session.expiresAt <= new Date()) {
    clearRefreshCookie(res);
    throw new AppError('Session has been revoked or expired', 401);
  }

  if (session.tokenHash !== hashToken(incomingToken)) {
    // Reuse detected — revoke the compromised session immediately
    session.revokedAt = new Date();
    await session.save();
    clearRefreshCookie(res);
    throw new AppError('Refresh token reuse detected; session revoked', 401);
  }

  const user = await User.findById(decoded.sub);
  if (!user) {
    clearRefreshCookie(res);
    throw new AppError('User account no longer exists', 401);
  }

  const payload = { sub: user._id.toString(), sid: session._id.toString() };
  const newAccessToken = signAccessToken(payload);
  const newRefreshToken = signRefreshToken(payload);

  session.tokenHash = hashToken(newRefreshToken);
  session.lastActiveAt = new Date();
  await session.save();

  res.cookie(REFRESH_COOKIE_NAME, newRefreshToken, refreshCookieOptions());
  res.json({
    user: user.toPublicJSON(),
    accessToken: newAccessToken,
  });
});

export const logout = asyncHandler(async (req, res) => {
  const incomingToken = req.cookies?.[REFRESH_COOKIE_NAME];
  if (incomingToken) {
    try {
      const decoded = verifyRefreshToken(incomingToken);
      await Session.findByIdAndUpdate(decoded.sid, { revokedAt: new Date() });
    } catch {
      // Ignore invalid token on logout; still clear cookie
    }
  }
  clearRefreshCookie(res);
  res.json({ message: 'Logged out successfully' });
});

export const logoutAll = asyncHandler(async (req, res) => {
  await Session.updateMany(
    { userId: req.user._id, revokedAt: null },
    { $set: { revokedAt: new Date() } }
  );
  clearRefreshCookie(res);
  res.json({ message: 'All sessions have been logged out' });
});

export const getMe = asyncHandler(async (req, res) => {
  res.json({ user: req.user.toPublicJSON() });
});

export const updateProfile = asyncHandler(async (req, res) => {
  const data = updateProfileSchema.parse(req.body);
  req.user.name = data.name;
  await req.user.save();
  res.json({ user: req.user.toPublicJSON() });
});

export const changePassword = asyncHandler(async (req, res) => {
  const data = changePasswordSchema.parse(req.body);

  const userWithHash = await User.findById(req.user._id).select('+passwordHash');
  const isMatch = await userWithHash.comparePassword(data.currentPassword);
  if (!isMatch) {
    throw new AppError('Current password is incorrect', 400);
  }

  userWithHash.passwordHash = await User.hashPassword(data.newPassword);
  await userWithHash.save();

  // Revoke all other active sessions for security
  const filter = { userId: req.user._id, revokedAt: null };
  if (req.sessionId) {
    filter._id = { $ne: req.sessionId };
  }
  await Session.updateMany(filter, { $set: { revokedAt: new Date() } });

  res.json({ message: 'Password updated successfully' });
});

export const getSessions = asyncHandler(async (req, res) => {
  const sessions = await Session.find({
    userId: req.user._id,
    revokedAt: null,
    expiresAt: { $gt: new Date() },
  })
    .sort({ lastActiveAt: -1 })
    .lean();

  res.json({
    sessions: sessions.map((s) => ({
      id: s._id.toString(),
      userAgent: s.userAgent,
      ipAddress: s.ipAddress,
      lastActiveAt: s.lastActiveAt,
      createdAt: s.createdAt,
      expiresAt: s.expiresAt,
      isCurrent: req.sessionId === s._id.toString(),
    })),
  });
});

export const revokeSession = asyncHandler(async (req, res) => {
  const { sessionId } = req.params;
  if (!mongoose.Types.ObjectId.isValid(sessionId)) {
    throw new AppError('Invalid session ID', 400);
  }

  const session = await Session.findOneAndUpdate(
    { _id: sessionId, userId: req.user._id, revokedAt: null },
    { $set: { revokedAt: new Date() } },
    { new: true }
  );

  if (!session) {
    throw new AppError('Active session not found', 404);
  }

  if (req.sessionId === sessionId) {
    clearRefreshCookie(res);
  }

  res.json({ message: 'Session revoked successfully' });
});
