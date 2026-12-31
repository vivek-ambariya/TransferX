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
import { headStorageObject } from '../src/config/s3.js';
import {
  closeCompressionQueue,
  enqueueCompressionJob,
} from '../src/queues/compressionQueue.js';
import { startCompressionWorker } from '../src/workers/compressionWorker.js';

let server;
let baseUrl;
let worker;

describe('Phase 11 Sharp Image Compression Worker', () => {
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

  it('compresses a PNG in MinIO to WebP via Sharp and replaces the original object', async () => {
    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'ImageUser',
        email: 'image@transferx.dev',
        password: 'Password123!',
      }),
    });
    const { accessToken } = await regRes.json();

    // Create a real 400x400 PNG buffer with Sharp
    const pngBuffer = await sharp({
      create: {
        width: 400,
        height: 400,
        channels: 3,
        noise: { type: 'gaussian', mean: 128, sigma: 40 },
      },
    })
      .png()
      .toBuffer();

    // Upload PNG to MinIO
    const presignRes = await fetch(`${baseUrl}/api/files/presign-upload`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        filename: 'photo.png',
        mimeType: 'image/png',
        sizeBytes: pngBuffer.length,
      }),
    });
    const { file, uploadUrl } = await presignRes.json();
    const oldStorageKey = file.storageKey;

    await fetch(uploadUrl, {
      method: 'PUT',
      headers: { 'Content-Type': 'image/png' },
      body: pngBuffer,
    });
    await fetch(`${baseUrl}/api/files/${file.id}/confirm`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}` },
    });

    // Enqueue image compression job via API
    const compRes = await fetch(`${baseUrl}/api/jobs/compress-image`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        fileIds: [file.id],
        preset: 'fastest',
        keepOriginal: false,
      }),
    });
    assert.equal(compRes.status, 202);
    const { jobs } = await compRes.json();
    const jobId = jobs[0].id;

    // Wait for worker to complete compression
    let completedJob = null;
    for (let i = 0; i < 30; i++) {
      const statusRes = await fetch(`${baseUrl}/api/jobs/${jobId}`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      const body = await statusRes.json();
      if (body.job?.status === 'completed') {
        completedJob = body.job;
        break;
      }
      if (body.job?.status === 'failed') {
        throw new Error(`Compression failed: ${body.job.errorMessage}`);
      }
      await new Promise((r) => setTimeout(r, 100));
    }

    assert.ok(completedJob, 'Expected image compression job to complete');
    assert.ok(
      completedJob.result.compressedSizeBytes < completedJob.result.originalSizeBytes,
      'Expected compressed WebP to be smaller than original PNG'
    );

    // Verify File document was updated to WebP
    const updatedFile = await File.findById(file.id);
    assert.equal(updatedFile.mimeType, 'image/webp');
    assert.equal(updatedFile.originalName, 'photo.webp');
    assert.equal(updatedFile.compressed.isCompressed, true);

    // Verify old PNG key was removed from MinIO
    let oldExists = true;
    try {
      await headStorageObject(oldStorageKey);
    } catch {
      oldExists = false;
    }
    assert.equal(oldExists, false);

    // Clean up compressed file from MinIO
    await fetch(`${baseUrl}/api/files/${file.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${accessToken}` },
    });
  });
});
