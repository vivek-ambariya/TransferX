import os from 'os';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import morgan from 'morgan';
import mongoose from 'mongoose';
import { env } from './config/env.js';
import { getRedis } from './config/redis.js';
import authRoutes from './routes/authRoutes.js';
import fileRoutes from './routes/fileRoutes.js';
import multipartRoutes from './routes/multipartRoutes.js';
import shareRoutes from './routes/shareRoutes.js';
import jobRoutes from './routes/jobRoutes.js';
import transferRoutes from './routes/transferRoutes.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';

// Build and configure the Express application with security, logging, and API routes
export function createApp() {
  const app = express();
  app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: false,
    })
  );
  const allowedOrigins = env.clientUrl.split(',').map((u) => u.trim());
  app.use(
    cors({
      origin: allowedOrigins,
      credentials: true,
    })
  );
  if (env.nodeEnv !== 'test') {
    app.use(morgan('dev'));
  }
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  app.get('/api/health', (_req, res) => {
    const mongo =
      mongoose.connection.readyState === 1 ? 'connected' : 'disconnected';
    const redisStatus = getRedis().status;
    const redis = redisStatus === 'ready' ? 'connected' : redisStatus;

    let lanIp = null;
    const nets = os.networkInterfaces();
    for (const name of Object.keys(nets)) {
      for (const net of nets[name] || []) {
        if (net.family === 'IPv4' && !net.internal) {
          lanIp = net.address;
          break;
        }
      }
      if (lanIp) break;
    }

    res.json({
      status: mongo === 'connected' ? 'ok' : 'degraded',
      service: 'transferx-api',
      mongo,
      redis,
      lanIp,
    });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/files', fileRoutes);
  app.use('/api/uploads', multipartRoutes);
  app.use('/api/shares', shareRoutes);
  app.use('/api/jobs', jobRoutes);
  app.use('/api/transfers', transferRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
