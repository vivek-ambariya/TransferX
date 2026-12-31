import { Server } from 'socket.io';
import Redis from 'ioredis';
import { env } from '../config/env.js';
import { verifyAccessToken } from '../utils/jwt.js';
import { REALTIME_CHANNEL } from './eventPublisher.js';

let io = null;
let subscriber = null;

// Initialize Socket.IO on the HTTP server and bridge Redis Pub/Sub events to user rooms
export function initSocketServer(httpServer) {
  const allowedOrigins = env.clientUrl.split(',').map((u) => u.trim());

  io = new Server(httpServer, {
    cors: {
      origin: allowedOrigins,
      credentials: true,
    },
  });

  // Authenticate each socket connection using the user's Access JWT (or guest transfer token in Phase 14)
  io.use((socket, next) => {
    const token = socket.handshake.auth?.token;
    if (!token) {
      return next(new Error('Authentication required'));
    }
    try {
      const decoded = verifyAccessToken(token);
      socket.userId = decoded.sub;
      next();
    } catch {
      next(new Error('Invalid token'));
    }
  });

  io.on('connection', (socket) => {
    if (socket.userId) {
      socket.join(`user:${socket.userId}`);
    }
  });

  subscriber = new Redis(env.redisUrl, { maxRetriesPerRequest: 3 });
  subscriber.on('error', () => {});
  subscriber.subscribe(REALTIME_CHANNEL).catch(() => {});

  subscriber.on('message', (channel, rawMessage) => {
    if (channel !== REALTIME_CHANNEL || !io) return;
    try {
      const { room, event, data } = JSON.parse(rawMessage);
      if (room && event) {
        io.to(room).emit(event, data);
      }
    } catch {
      // Ignore malformed pub/sub payloads
    }
  });

  return io;
}

// Close Socket.IO and its Redis subscriber connection cleanly
export async function closeSocketServer() {
  if (subscriber && subscriber.status !== 'end') {
    await subscriber.quit();
    subscriber = null;
  }
  if (io) {
    await new Promise((resolve) => io.close(resolve));
    io = null;
  }
}
