import { createApp } from './app.js';
import { connectDB } from './config/db.js';
import { connectRedis } from './config/redis.js';
import { env } from './config/env.js';

// Connect to MongoDB and Redis, then start the Express HTTP server
async function start() {
  await connectDB();
  try {
    await connectRedis();
  } catch (err) {
    console.warn('Redis unavailable at startup (continuing):', err.message);
  }

  const app = createApp();
  app.listen(env.port, () => {
    console.log(`TransferX API listening on http://localhost:${env.port}`);
  });
}

start().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
