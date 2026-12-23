import Redis from 'ioredis';
import { env } from './env.js';

let redisClient = null;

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

export async function connectRedis() {
  const client = getRedis();
  if (client.status === 'wait') {
    await client.connect();
  }
  console.log('Redis connected');
  return client;
}

export async function disconnectRedis() {
  if (redisClient && redisClient.status !== 'end') {
    await redisClient.quit();
  }
}
