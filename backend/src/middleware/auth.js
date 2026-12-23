import { AppError, asyncHandler } from '../utils/errors.js';
import { verifyAccessToken } from '../utils/jwt.js';
import { User } from '../models/User.js';

export const requireAuth = asyncHandler(async (req, _res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new AppError('Authentication required', 401);
  }

  const token = authHeader.slice(7).trim();
  let decoded;
  try {
    decoded = verifyAccessToken(token);
  } catch {
    throw new AppError('Invalid or expired access token', 401);
  }

  const user = await User.findById(decoded.sub);
  if (!user) {
    throw new AppError('User account no longer exists', 401);
  }

  req.user = user;
  req.sessionId = decoded.sid || null;
  next();
});
