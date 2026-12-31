import Redis from 'ioredis';
import { env } from '../config/env.js';

export const REALTIME_CHANNEL = 'transferx:events';

let publisher = null;

// Lazily create a Redis publisher client for sending real-time events from workers
function getPublisher() {
  if (!publisher) {
    publisher = new Redis(env.redisUrl, { maxRetriesPerRequest: 3 });
    publisher.on('error', () => {});
  }
  return publisher;
}

// Publish a real-time event to a Socket.IO room via Redis Pub/Sub
export async function publishRealtimeEvent(room, event, data) {
  try {
    const pub = getPublisher();
    await pub.publish(REALTIME_CHANNEL, JSON.stringify({ room, event, data }));
  } catch {
    // Ignore if Redis is temporarily unavailable
  }
}

// Close the Redis publisher connection cleanly
export async function closePublisher() {
  if (publisher && publisher.status !== 'end') {
    await publisher.quit();
    publisher = null;
  }
}
