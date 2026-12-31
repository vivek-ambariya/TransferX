import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import mongoose from 'mongoose';
import { createApp } from '../src/app.js';
import { User } from '../src/models/User.js';
import { Session } from '../src/models/Session.js';
import { File } from '../src/models/File.js';
import { UploadSession } from '../src/models/UploadSession.js';
import { env } from '../src/config/env.js';
import { cleanupExpiredUploads } from '../src/jobs/cleanupUploads.js';
import { checkStorageQuota } from '../src/utils/fileValidation.js';

let server;
let baseUrl;

describe('Storage Quota & 48-Hour File Retention', () => {
  before(async () => {
    const uri =
      process.env.MONGODB_TEST_URI ||
      'mongodb://127.0.0.1:27017/transferx_test';
    await mongoose.connect(uri);
    await User.deleteMany({});
    await Session.deleteMany({});
    await File.deleteMany({});
    await UploadSession.deleteMany({});

    const app = createApp();
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    baseUrl = `http://127.0.0.1:${port}`;
  });

  after(async () => {
    await User.deleteMany({});
    await Session.deleteMany({});
    await File.deleteMany({});
    await UploadSession.deleteMany({});
    await mongoose.disconnect();
    await new Promise((resolve) => server.close(resolve));
  });

  it('enforces per-user storage quota and auto-deletes files after 48h expiry', async () => {
    // 1. Unit check on checkStorageQuota
    const limit = env.maxUserStorageBytes;
    assert.equal(checkStorageQuota(limit - 100, 50, limit).allowed, true);
    assert.equal(checkStorageQuota(limit - 100, 200, limit).allowed, false);

    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'QuotaUser',
        email: 'quota@transferx.dev',
        password: 'Password123!',
      }),
    });
    const { user, accessToken } = await regRes.json();
    assert.equal(user.storageLimitBytes, limit);

    // 2. Simulate user already near the 50 GB quota -> presign-upload returns 403
    await User.findByIdAndUpdate(user.id, {
      $set: { storageUsedBytes: limit - 10 },
    });

    const blockedRes = await fetch(`${baseUrl}/api/files/presign-upload`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        filename: 'over-quota.txt',
        mimeType: 'text/plain',
        sizeBytes: 100,
      }),
    });
    assert.equal(blockedRes.status, 403);

    // 3. Reset storageUsedBytes, upload a real file, backdate expiresAt, and verify cleanup
    await User.findByIdAndUpdate(user.id, { $set: { storageUsedBytes: 0 } });

    const text = '48h retention test file';
    const presignRes = await fetch(`${baseUrl}/api/files/presign-upload`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        filename: 'temp.txt',
        mimeType: 'text/plain',
        sizeBytes: Buffer.byteLength(text),
      }),
    });
    const { file, uploadUrl } = await presignRes.json();
    await fetch(uploadUrl, {
      method: 'PUT',
      headers: { 'Content-Type': 'text/plain' },
      body: text,
    });
    await fetch(`${baseUrl}/api/files/${file.id}/confirm`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}` },
    });

    // Backdate expiresAt to simulate 48h elapsed
    await File.findByIdAndUpdate(file.id, {
      $set: { expiresAt: new Date(Date.now() - 1000) },
    });

    const cleanup = await cleanupExpiredUploads();
    assert.equal(cleanup.deletedExpiredFiles, 1);

    const deletedDoc = await File.findById(file.id);
    assert.equal(deletedDoc, null);

    const meRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const meBody = await meRes.json();
    assert.equal(meBody.user.storageUsedBytes, 0);
  });
});
