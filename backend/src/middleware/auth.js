import { verifyAccessToken } from '../utils/jwt.js';
import { User } from '../models/User.js';
import { Session } from '../models/Session.js';

// Protect routes by verifying the Bearer access token, active session, and user
export async function requireAuth(req, res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    const token = authHeader.slice(7).trim();
    const decoded = verifyAccessToken(token);

    // Ensure the session has not been revoked or expired
    if (decoded.sid) {
      const activeSession = await Session.findOne({
        _id: decoded.sid,
        userId: decoded.sub,
        revokedAt: null,
        expiresAt: { $gt: new Date() },
      }).lean();

      if (!activeSession) {
        return res.status(401).json({ error: 'Session has been revoked or expired' });
      }
    }

    const user = await User.findById(decoded.sub);
    if (!user) {
      return res.status(401).json({ error: 'User account no longer exists' });
    }

    req.user = user;
    req.sessionId = decoded.sid || null;
    next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired access token' });
  }
}
