import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { User } from '../models/User.js';
import { Session } from '../models/Session.js';
import {
  hashToken,
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
} from '../utils/jwt.js';

const COOKIE_NAME = 'refreshToken';

// Cookie settings for the HttpOnly refresh token
function getCookieOptions() {
  return {
    httpOnly: true,
    secure: env.nodeEnv === 'production',
    sameSite: 'lax',
    path: '/api/auth',
    maxAge: env.jwtRefreshExpiresDays * 24 * 60 * 60 * 1000,
  };
}

// Clear the refresh token cookie from the browser
function clearCookie(res) {
  res.clearCookie(COOKIE_NAME, {
    httpOnly: true,
    secure: env.nodeEnv === 'production',
    sameSite: 'lax',
    path: '/api/auth',
  });
}

// Creates a session in MongoDB and sets the refresh token cookie
async function createSession(user, req, res) {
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
    ipAddress: req.ip || '',
    expiresAt,
  });

  res.cookie(COOKIE_NAME, refreshToken, getCookieOptions());
  return accessToken;
}

// Register a new user account, create an active session, and return tokens
export async function register(req, res, next) {
  try {
    const name = req.body.name?.trim();
    const email = req.body.email?.trim().toLowerCase();
    const password = req.body.password;

    if (!name || name.length < 2) {
      return res.status(400).json({ error: 'Name must be at least 2 characters' });
    }
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!email || !emailRegex.test(email)) {
      return res.status(400).json({ error: 'Valid email is required' });
    }
    if (!password || password.length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters' });
    }

    const existing = await User.findOne({ email });
    if (existing) {
      return res
        .status(409)
        .json({ error: 'An account with this email already exists' });
    }

    const passwordHash = await User.hashPassword(password);
    const user = await User.create({ name, email, passwordHash });
    const accessToken = await createSession(user, req, res);

    res.status(201).json({ user: user.toPublicJSON(), accessToken });
  } catch (err) {
    next(err);
  }
}

// Authenticate an existing user by email/password and start a new session
export async function login(req, res, next) {
  try {
    const email = req.body.email?.trim().toLowerCase();
    const password = req.body.password;

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    const user = await User.findOne({ email }).select('+passwordHash');
    if (!user || !(await user.comparePassword(password))) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const accessToken = await createSession(user, req, res);
    res.json({ user: user.toPublicJSON(), accessToken });
  } catch (err) {
    next(err);
  }
}

// Rotate the refresh token cookie and issue a fresh access token
export async function refresh(req, res, next) {
  try {
    const incomingToken = req.cookies?.[COOKIE_NAME];
    if (!incomingToken) {
      return res.status(401).json({ error: 'Refresh token missing' });
    }

    let decoded;
    try {
      decoded = verifyRefreshToken(incomingToken);
    } catch {
      clearCookie(res);
      return res.status(401).json({ error: 'Invalid or expired refresh token' });
    }

    const session = await Session.findById(decoded.sid);
    if (!session || session.revokedAt || session.expiresAt <= new Date()) {
      clearCookie(res);
      return res.status(401).json({ error: 'Session has been revoked or expired' });
    }

    if (session.tokenHash !== hashToken(incomingToken)) {
      session.revokedAt = new Date();
      await session.save();
      clearCookie(res);
      return res.status(401).json({ error: 'Session revoked for security' });
    }

    const user = await User.findById(decoded.sub);
    if (!user) {
      clearCookie(res);
      return res.status(401).json({ error: 'User account no longer exists' });
    }

    // Rotate tokens
    const payload = { sub: user._id.toString(), sid: session._id.toString() };
    const newAccessToken = signAccessToken(payload);
    const newRefreshToken = signRefreshToken(payload);

    session.tokenHash = hashToken(newRefreshToken);
    session.lastActiveAt = new Date();
    await session.save();

    res.cookie(COOKIE_NAME, newRefreshToken, getCookieOptions());
    res.json({ user: user.toPublicJSON(), accessToken: newAccessToken });
  } catch (err) {
    next(err);
  }
}

// Revoke the current device session and clear the refresh cookie
export async function logout(req, res, next) {
  try {
    const incomingToken = req.cookies?.[COOKIE_NAME];
    if (incomingToken) {
      try {
        const decoded = verifyRefreshToken(incomingToken);
        await Session.findByIdAndUpdate(decoded.sid, { revokedAt: new Date() });
      } catch {
        // Ignore invalid token on logout
      }
    }
    clearCookie(res);
    res.json({ message: 'Logged out successfully' });
  } catch (err) {
    next(err);
  }
}

// Revoke every active session for the logged-in user across all devices
export async function logoutAll(req, res, next) {
  try {
    await Session.updateMany(
      { userId: req.user._id, revokedAt: null },
      { $set: { revokedAt: new Date() } }
    );
    clearCookie(res);
    res.json({ message: 'All sessions have been logged out' });
  } catch (err) {
    next(err);
  }
}

// Return the currently authenticated user's public profile
export function getMe(req, res) {
  res.json({ user: req.user.toPublicJSON() });
}

// Update the logged-in user's display name
export async function updateProfile(req, res, next) {
  try {
    const name = req.body.name?.trim();
    if (!name || name.length < 2) {
      return res.status(400).json({ error: 'Name must be at least 2 characters' });
    }

    req.user.name = name;
    await req.user.save();
    res.json({ user: req.user.toPublicJSON() });
  } catch (err) {
    next(err);
  }
}

// Verify the current password, save the new password, and sign out all other devices
export async function changePassword(req, res, next) {
  try {
    const { currentPassword, newPassword } = req.body;
    if (!currentPassword || !newPassword || newPassword.length < 8) {
      return res.status(400).json({
        error: 'Current password and a new password (min 8 chars) are required',
      });
    }

    const userWithHash = await User.findById(req.user._id).select('+passwordHash');
    const isMatch = await userWithHash.comparePassword(currentPassword);
    if (!isMatch) {
      return res.status(400).json({ error: 'Current password is incorrect' });
    }

    userWithHash.passwordHash = await User.hashPassword(newPassword);
    await userWithHash.save();

    // Sign out all other devices
    const filter = { userId: req.user._id, revokedAt: null };
    if (req.sessionId) {
      filter._id = { $ne: req.sessionId };
    }
    await Session.updateMany(filter, { $set: { revokedAt: new Date() } });

    res.json({ message: 'Password updated successfully' });
  } catch (err) {
    next(err);
  }
}

// List all active (non-revoked, unexpired) sessions for the logged-in user
export async function getSessions(req, res, next) {
  try {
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
  } catch (err) {
    next(err);
  }
}

// Revoke a specific active session owned by the logged-in user
export async function revokeSession(req, res, next) {
  try {
    const { sessionId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(sessionId)) {
      return res.status(400).json({ error: 'Invalid session ID' });
    }

    const session = await Session.findOneAndUpdate(
      { _id: sessionId, userId: req.user._id, revokedAt: null },
      { $set: { revokedAt: new Date() } },
      { new: true }
    );

    if (!session) {
      return res.status(404).json({ error: 'Active session not found' });
    }

    if (req.sessionId === sessionId) {
      clearCookie(res);
    }

    res.json({ message: 'Session revoked successfully' });
  } catch (err) {
    next(err);
  }
}
