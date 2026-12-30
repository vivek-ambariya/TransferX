import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import mongoose from 'mongoose';
import { createApp } from '../src/app.js';
import { User } from '../src/models/User.js';
import { Session } from '../src/models/Session.js';
import { File } from '../src/models/File.js';
import { UploadSession } from '../src/models/UploadSession.js';

let server;
let baseUrl;

// Helper to register a user and return their access token
async function registerUser(name, email) {
  const res = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, email, password: 'Password123!' }),
  });
  return res.json();
}

describe('Phase 5 Multipart Upload Backend', () => {
  before(async () => {
    const uri =
      process.env.MONGODB_TEST_URI ||
      process.env.MONGODB_URI ||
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

  it('initiates, resumes by fingerprint, uploads 2 parts to MinIO, completes, and aborts', async () => {
    const user = await registerUser('Uploader', 'uploader@transferx.dev');
    const partSize = 5 * 1024 * 1024; // 5 MB (S3 minimum non-final part size)
    const totalSize = partSize + 128;
    const part1Data = Buffer.alloc(partSize, 'A');
    const part2Data = Buffer.alloc(128, 'B');
    const fingerprint = `big-video.mp4:${totalSize}:1700000000`;

    // 1. Initiate upload session
    const initRes = await fetch(`${baseUrl}/api/uploads/initiate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${user.accessToken}`,
      },
      body: JSON.stringify({
        filename: 'big-video.mp4',
        mimeType: 'video/mp4',
        sizeBytes: totalSize,
        partSizeBytes: partSize,
        fingerprint,
      }),
    });
    assert.equal(initRes.status, 201);
    const { session, resumed } = await initRes.json();
    assert.equal(resumed, false);
    assert.equal(session.totalParts, 2);

    // 2. Re-initiating with the same fingerprint resumes the active session
    const resumeRes = await fetch(`${baseUrl}/api/uploads/initiate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${user.accessToken}`,
      },
      body: JSON.stringify({
        filename: 'big-video.mp4',
        mimeType: 'video/mp4',
        sizeBytes: totalSize,
        partSizeBytes: partSize,
        fingerprint,
      }),
    });
    assert.equal(resumeRes.status, 200);
    const resumeBody = await resumeRes.json();
    assert.equal(resumeBody.resumed, true);
    assert.equal(resumeBody.session.id, session.id);

    // 3. Upload part 1 and part 2 directly to MinIO
    for (const [partNumber, chunk] of [
      [1, part1Data],
      [2, part2Data],
    ]) {
      const urlRes = await fetch(`${baseUrl}/api/uploads/${session.id}/part-url`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${user.accessToken}`,
        },
        body: JSON.stringify({ partNumber }),
      });
      assert.equal(urlRes.status, 200);
      const { uploadUrl } = await urlRes.json();

      const putRes = await fetch(uploadUrl, { method: 'PUT', body: chunk });
      assert.equal(putRes.status, 200);
      const eTag = putRes.headers.get('etag');
      assert.ok(eTag);

      const recRes = await fetch(`${baseUrl}/api/uploads/${session.id}/part-complete`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${user.accessToken}`,
        },
        body: JSON.stringify({ partNumber, eTag }),
      });
      assert.equal(recRes.status, 200);
    }

    // 4. Complete multipart upload
    const completeRes = await fetch(`${baseUrl}/api/uploads/${session.id}/complete`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${user.accessToken}` },
    });
    assert.equal(completeRes.status, 200);
    const completed = await completeRes.json();
    assert.equal(completed.file.uploadStatus, 'ready');
    assert.equal(completed.session.status, 'completed');

    // 5. Download merged file and verify total byte length
    const dlMeta = await fetch(`${baseUrl}/api/files/${completed.file.id}/download`, {
      headers: { Authorization: `Bearer ${user.accessToken}` },
    });
    const { downloadUrl } = await dlMeta.json();
    const dlRes = await fetch(downloadUrl);
    const downloadedBuf = Buffer.from(await dlRes.arrayBuffer());
    assert.equal(downloadedBuf.length, totalSize);

    // Clean up completed file from MinIO
    await fetch(`${baseUrl}/api/files/${completed.file.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${user.accessToken}` },
    });

    // 6. Initiate another upload and abort it
    const abortInit = await fetch(`${baseUrl}/api/uploads/initiate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${user.accessToken}`,
      },
      body: JSON.stringify({
        filename: 'cancelled.bin',
        mimeType: 'application/octet-stream',
        sizeBytes: 1024,
      }),
    });
    const { session: abortSession } = await abortInit.json();

    const abortRes = await fetch(`${baseUrl}/api/uploads/${abortSession.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${user.accessToken}` },
    });
    assert.equal(abortRes.status, 200);

    const pendingFile = await File.findById(abortSession.fileId);
    assert.equal(pendingFile, null);
  });
});
