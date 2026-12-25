import { verifyAccessToken } from '../utils/jwt.js';
import { User } from '../models/User.js';

// Protect routes by verifying the Bearer access token and attaching req.user
export async function requireAuth(req, res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    const token = authHeader.slice(7).trim();
    const decoded = verifyAccessToken(token);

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
