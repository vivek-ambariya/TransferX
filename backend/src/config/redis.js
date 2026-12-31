import Redis from 'ioredis';
import { env } from './env.js';

let redisClient = null;

// Lazily create and return the shared Redis client instance
export function getRedis() {
  if (!redisClient) {
    redisClient = new Redis(env.redisUrl, {
      maxRetriesPerRequest: 3,
      lazyConnect: true,
    });
    redisClient.on('error', (err) => {
      if (env.nodeEnv !== 'test') {
        console.error('Redis error:', err.message);
      }
    });
  }
  return redisClient;
}

// Connect to Redis if not already connected
export async function connectRedis() {
  const client = getRedis();
  if (client.status === 'wait') {
    await client.connect();
  }
  console.log('Redis connected');
  return client;
}

// Gracefully close the Redis connection
export async function disconnectRedis() {
  if (redisClient && redisClient.status !== 'end') {
    await redisClient.quit();
  }
}

// Create a dedicated Redis connection configured for BullMQ queues and workers
export function createBullRedisConnection() {
  return new Redis(env.redisUrl, {
    maxRetriesPerRequest: null,
  });
}
