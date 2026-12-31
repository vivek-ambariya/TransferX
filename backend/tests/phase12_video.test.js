import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';
import mongoose from 'mongoose';
import ffmpegStaticPath from 'ffmpeg-static';
import { createApp } from '../src/app.js';
import { User } from '../src/models/User.js';
import { Session } from '../src/models/Session.js';
import { File } from '../src/models/File.js';
import { ProcessingJob } from '../src/models/ProcessingJob.js';
import { headStorageObject } from '../src/config/s3.js';
import { closeCompressionQueue } from '../src/queues/compressionQueue.js';
import { startCompressionWorker } from '../src/workers/compressionWorker.js';

const execFileAsync = promisify(execFile);

let server;
let baseUrl;
let worker;

describe('Phase 12 FFmpeg Video Compression Worker', () => {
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

  it('compresses an MP4 video in MinIO via FFmpeg and replaces the original object', async () => {
    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'VideoUser',
        email: 'video@transferx.dev',
        password: 'Password123!',
      }),
    });
    const { accessToken } = await regRes.json();

    // Generate a real 2-second 640x360 test MP4 using ffmpeg-static
    const tempDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'tx-test-vid-'));
    const samplePath = path.join(tempDir, 'sample.mp4');
    await execFileAsync(ffmpegStaticPath, [
      '-y',
      '-f',
      'lavfi',
      '-i',
      'testsrc=duration=2:size=640x360:rate=15',
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      samplePath,
    ]);
    const videoBuffer = await fs.promises.readFile(samplePath);
    await fs.promises.rm(tempDir, { recursive: true, force: true });

    // Upload MP4 to MinIO
    const presignRes = await fetch(`${baseUrl}/api/files/presign-upload`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        filename: 'movie.mp4',
        mimeType: 'video/mp4',
        sizeBytes: videoBuffer.length,
      }),
    });
    const { file, uploadUrl } = await presignRes.json();
    const oldStorageKey = file.storageKey;

    await fetch(uploadUrl, {
      method: 'PUT',
      headers: { 'Content-Type': 'video/mp4' },
      body: videoBuffer,
    });
    await fetch(`${baseUrl}/api/files/${file.id}/confirm`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}` },
    });

    // Enqueue video compression job via API
    const compRes = await fetch(`${baseUrl}/api/jobs/compress-video`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        fileId: file.id,
        preset: 'fastest',
        resolution: '480p',
        format: 'mp4',
        keepOriginal: false,
      }),
    });
    assert.equal(compRes.status, 202);
    const { job } = await compRes.json();

    // Wait for FFmpeg worker to complete
    let completedJob = null;
    for (let i = 0; i < 60; i++) {
      const statusRes = await fetch(`${baseUrl}/api/jobs/${job.id}`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      const body = await statusRes.json();
      if (body.job?.status === 'completed') {
        completedJob = body.job;
        break;
      }
      if (body.job?.status === 'failed') {
        throw new Error(`Video compression failed: ${body.job.errorMessage}`);
      }
      await new Promise((r) => setTimeout(r, 200));
    }

    assert.ok(completedJob, 'Expected FFmpeg video compression job to complete');
    assert.equal(completedJob.progress, 100);
    assert.ok(completedJob.result.compressedSizeBytes > 0);

    const updatedFile = await File.findById(file.id);
    assert.equal(updatedFile.mimeType, 'video/mp4');
    assert.equal(updatedFile.compressed.isCompressed, true);

    // Old MinIO key should be deleted when keepOriginal is false
    let oldExists = true;
    try {
      await headStorageObject(oldStorageKey);
    } catch {
      oldExists = false;
    }
    assert.equal(oldExists, false);

    // Clean up compressed video from MinIO
    await fetch(`${baseUrl}/api/files/${file.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${accessToken}` },
    });
  });
});
