import { Queue } from 'bullmq';
import { env } from '../config/env.js';
import { createBullRedisConnection } from '../config/redis.js';

export const COMPRESSION_QUEUE_NAME =
  env.nodeEnv === 'test' ? 'media-compression-test' : 'media-compression';

let compressionQueue = null;
let queueConnection = null;

// Lazily create and return the shared BullMQ media compression queue
export function getCompressionQueue() {
  if (!compressionQueue) {
    queueConnection = createBullRedisConnection();
    compressionQueue = new Queue(COMPRESSION_QUEUE_NAME, {
      connection: queueConnection,
    });
  }
  return compressionQueue;
}

// Add a ProcessingJob document to the BullMQ queue for background execution
export async function enqueueCompressionJob(jobDoc) {
  const queue = getCompressionQueue();
  const bullJob = await queue.add(
    jobDoc.type,
    { processingJobId: jobDoc._id.toString() },
    {
      jobId: jobDoc._id.toString(),
      attempts: 2,
      backoff: { type: 'exponential', delay: 2000 },
      removeOnComplete: 100,
      removeOnFail: 100,
    }
  );

  jobDoc.bullJobId = bullJob.id;
  await jobDoc.save();
  return bullJob;
}

// Close the BullMQ queue and its Redis connection cleanly
export async function closeCompressionQueue() {
  if (compressionQueue) {
    await compressionQueue.close();
    compressionQueue = null;
  }
  if (queueConnection) {
    await queueConnection.quit();
    queueConnection = null;
  }
}
