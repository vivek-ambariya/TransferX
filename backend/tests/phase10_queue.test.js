import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import mongoose from 'mongoose';
import sharp from 'sharp';
import { createApp } from '../src/app.js';
import { User } from '../src/models/User.js';
import { Session } from '../src/models/Session.js';
import { File } from '../src/models/File.js';
import { ProcessingJob } from '../src/models/ProcessingJob.js';
import { deleteStorageObject, uploadStorageBuffer } from '../src/config/s3.js';
import {
  closeCompressionQueue,
  enqueueCompressionJob,
} from '../src/queues/compressionQueue.js';
import { startCompressionWorker } from '../src/workers/compressionWorker.js';

let server;
let baseUrl;
let worker;

describe('Phase 10 BullMQ Queue & ProcessingJob Worker', () => {
  before(async () => {
    const uri =
      process.env.MONGODB_TEST_URI ||
      'mongodb://127.0.0.1:27017/transferx_test';
    await mongoose.connect(uri);
    await User.deleteMany({});
    await Session.deleteMany({});
    await File.deleteMany({});
    await ProcessingJob.deleteMany({});

    worker = startCompressionWorker();

    const app = createApp();
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    baseUrl = `http://127.0.0.1:${port}`;
  });

  after(async () => {
    await worker.close();
    await closeCompressionQueue();
    await User.deleteMany({});
    await Session.deleteMany({});
    await File.deleteMany({});
    await ProcessingJob.deleteMany({});
    await mongoose.disconnect();
    await new Promise((resolve) => server.close(resolve));
  });

  it('enqueues a ProcessingJob into Redis/BullMQ, processes it in worker, and exposes status via /api/jobs', async () => {
    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'WorkerTester',
        email: 'worker@transferx.dev',
        password: 'Password123!',
      }),
    });
    const { user, accessToken } = await regRes.json();

    const pngBuf = await sharp({
      create: { width: 16, height: 16, channels: 3, background: { r: 10, g: 20, b: 30 } },
    })
      .png()
      .toBuffer();

    const storageKey = `uploads/${user.id}/sample.png`;
    await uploadStorageBuffer(storageKey, pngBuf, 'image/png');

    const file = await File.create({
      ownerId: user.id,
      originalName: 'sample.png',
      mimeType: 'image/png',
      category: 'image',
      sizeBytes: pngBuf.length,
      storageKey,
      uploadStatus: 'ready',
    });

    const jobDoc = await ProcessingJob.create({
      ownerId: user.id,
      fileId: file._id,
      type: 'image-compress',
      options: { quality: 80, format: 'webp' },
    });

    await enqueueCompressionJob(jobDoc);

    // Wait briefly for the BullMQ worker to finish the job
    let fetched = null;
    for (let i = 0; i < 20; i++) {
      const res = await fetch(`${baseUrl}/api/jobs/${jobDoc._id.toString()}`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      const body = await res.json();
      if (body.job?.status === 'completed') {
        fetched = body.job;
        break;
      }
      await new Promise((r) => setTimeout(r, 100));
    }

    assert.ok(fetched, 'Expected BullMQ worker to complete the job');
    assert.equal(fetched.status, 'completed');
    assert.equal(fetched.progress, 100);

    const listRes = await fetch(`${baseUrl}/api/jobs`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    assert.equal(listRes.status, 200);
    const listBody = await listRes.json();
    assert.equal(listBody.jobs.length, 1);
    assert.equal(listBody.jobs[0].filename, 'sample.webp');

    const updatedFile = await File.findById(file._id);
    if (updatedFile) {
      await deleteStorageObject(updatedFile.storageKey);
    }
  });
});
