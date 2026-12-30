import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import mongoose from 'mongoose';
import { createApp } from '../src/app.js';
import { User } from '../src/models/User.js';
import { Session } from '../src/models/Session.js';
import { File } from '../src/models/File.js';
import { UploadSession } from '../src/models/UploadSession.js';
import { cleanupExpiredUploads } from '../src/jobs/cleanupUploads.js';

let server;
let baseUrl;

describe('Phase 7 Incomplete Upload Cleanup', () => {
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

  it('aborts expired multipart sessions on MinIO while keeping unexpired sessions active', async () => {
    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Cleaner',
        email: 'cleaner@transferx.dev',
        password: 'Password123!',
      }),
    });
    const { accessToken } = await regRes.json();

    // Create 2 active multipart upload sessions
    const init1 = await fetch(`${baseUrl}/api/uploads/initiate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        filename: 'expired.bin',
        mimeType: 'application/octet-stream',
        sizeBytes: 1024,
      }),
    });
    const { session: expiredSession } = await init1.json();

    const init2 = await fetch(`${baseUrl}/api/uploads/initiate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        filename: 'fresh.bin',
        mimeType: 'application/octet-stream',
        sizeBytes: 2048,
      }),
    });
    const { session: freshSession } = await init2.json();

    // Backdate the first session's expiresAt so it is past its 24h TTL
    await UploadSession.findByIdAndUpdate(expiredSession.id, {
      $set: { expiresAt: new Date(Date.now() - 60 * 60 * 1000) },
    });

    const result = await cleanupExpiredUploads();
    assert.equal(result.abortedSessions, 1);

    const updatedExpired = await UploadSession.findById(expiredSession.id);
    assert.equal(updatedExpired.status, 'aborted');

    const deletedPendingFile = await File.findById(expiredSession.fileId);
    assert.equal(deletedPendingFile, null);

    // Fresh session remains active
    const stillActive = await UploadSession.findById(freshSession.id);
    assert.equal(stillActive.status, 'active');

    // Clean up fresh session
    await fetch(`${baseUrl}/api/uploads/${freshSession.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${accessToken}` },
    });
  });
});
