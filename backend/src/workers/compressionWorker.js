import { Worker } from 'bullmq';
import path from 'path';
import { fileURLToPath } from 'url';
import { connectDB, disconnectDB } from '../config/db.js';
import { createBullRedisConnection } from '../config/redis.js';
import { ProcessingJob } from '../models/ProcessingJob.js';
import { COMPRESSION_QUEUE_NAME } from '../queues/compressionQueue.js';
import { compressImageJob } from './imageProcessor.js';
import { compressVideoJob } from './videoProcessor.js';
import { compressPdfJob } from './pdfProcessor.js';
import {
  closePublisher,
  publishRealtimeEvent,
} from '../realtime/eventPublisher.js';

// Process a single BullMQ compression job and update ProcessingJob progress/status
export async function processCompressionJob(bullJob) {
  const { processingJobId } = bullJob.data;
  const jobDoc = await ProcessingJob.findById(processingJobId);
  if (!jobDoc) {
    return null;
  }

  const userRoom = `user:${jobDoc.ownerId.toString()}`;

  jobDoc.status = 'processing';
  jobDoc.progress = 10;
  await jobDoc.save();
  await publishRealtimeEvent(userRoom, 'job:update', jobDoc.toPublicJSON());

  try {
    // Helper to save progress percentage to MongoDB and emit live Socket.IO updates
    const updateProgress = async (pct) => {
      jobDoc.progress = pct;
      await jobDoc.save();
      await bullJob.updateProgress(pct);
      await publishRealtimeEvent(userRoom, 'job:update', jobDoc.toPublicJSON());
    };

    if (jobDoc.type === 'image-compress') {
      jobDoc.result = await compressImageJob(jobDoc, updateProgress);
    } else if (jobDoc.type === 'video-compress') {
      jobDoc.result = await compressVideoJob(jobDoc, updateProgress);
    } else if (jobDoc.type === 'pdf-compress') {
      jobDoc.result = await compressPdfJob(jobDoc, updateProgress);
    }

    jobDoc.status = 'completed';
    jobDoc.progress = 100;
    await jobDoc.save();
    await publishRealtimeEvent(userRoom, 'job:update', jobDoc.toPublicJSON());
    return jobDoc;
  } catch (err) {
    jobDoc.status = 'failed';
    jobDoc.errorMessage = err.message;
    await jobDoc.save();
    await publishRealtimeEvent(userRoom, 'job:update', jobDoc.toPublicJSON());
    throw err;
  }
}

// Start the BullMQ Worker listening on the media-compression queue
export function startCompressionWorker() {
  const connection = createBullRedisConnection();
  const worker = new Worker(COMPRESSION_QUEUE_NAME, processCompressionJob, {
    connection,
    concurrency: 2,
  });

  worker.on('failed', (job, err) => {
    console.error(`Compression job ${job?.id} failed:`, err.message);
  });

  const originalClose = worker.close.bind(worker);
  worker.close = async (...args) => {
    await originalClose(...args);
    await connection.quit();
    await closePublisher();
  };

  return worker;
}

// Run standalone worker process when executed directly (`node src/workers/compressionWorker.js`)
const isDirectRun =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  connectDB()
    .then(() => {
      const worker = startCompressionWorker();
      console.log('TransferX compression worker listening for jobs...');

      const shutdown = async () => {
        await worker.close();
        await disconnectDB();
        process.exit(0);
      };
      process.on('SIGINT', shutdown);
      process.on('SIGTERM', shutdown);
    })
    .catch((err) => {
      console.error('Worker startup failed:', err);
      process.exit(1);
    });
}
