import http from 'http';
import { createApp } from './app.js';
import { connectDB } from './config/db.js';
import { connectRedis } from './config/redis.js';
import { ensureBucketExists } from './config/s3.js';
import { startUploadCleanupScheduler } from './jobs/cleanupUploads.js';
import { initSocketServer } from './realtime/socketServer.js';
import { env, validateProductionEnv } from './config/env.js';

// Connect to MongoDB and Redis, then start the Express HTTP + Socket.IO server
async function start() {
  validateProductionEnv();
  await connectDB();
  try {
    await connectRedis();
  } catch (err) {
    console.warn('Redis unavailable at startup (continuing):', err.message);
  }

  try {
    await ensureBucketExists();
    startUploadCleanupScheduler();
  } catch (err) {
    console.warn('S3/MinIO unavailable at startup (continuing):', err.message);
  }

  const app = createApp();
  const httpServer = http.createServer(app);
  initSocketServer(httpServer);

  httpServer.listen(env.port, () => {
    console.log(`TransferX API listening on http://localhost:${env.port}`);
  });
}

start().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
