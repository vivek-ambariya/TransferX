import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import mongoose from 'mongoose';
import { createApp } from '../src/app.js';
import { User } from '../src/models/User.js';
import { Session } from '../src/models/Session.js';
import { File } from '../src/models/File.js';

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

describe('Phase 3 Single-File Upload, Download, List & Delete', () => {
  before(async () => {
    const uri =
      process.env.MONGODB_TEST_URI ||
      process.env.MONGODB_URI ||
      'mongodb://127.0.0.1:27017/transferx_test';
    await mongoose.connect(uri);
    await User.deleteMany({});
    await Session.deleteMany({});
    await File.deleteMany({});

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
    await mongoose.disconnect();
    await new Promise((resolve) => server.close(resolve));
  });

  it('uploads to MinIO via presigned URL, confirms, lists, downloads, enforces ownership, and deletes', async () => {
    const owner = await registerUser('Owner', 'owner@transferx.dev');
    const other = await registerUser('Other', 'other@transferx.dev');

    const sampleContent = 'Hello TransferX Phase 3 on MinIO!';
    const contentBytes = Buffer.byteLength(sampleContent);

    // 1. Request presigned upload URL
    const presignRes = await fetch(`${baseUrl}/api/files/presign-upload`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner.accessToken}`,
      },
      body: JSON.stringify({
        filename: 'hello.txt',
        mimeType: 'text/plain',
        sizeBytes: contentBytes,
      }),
    });
    assert.equal(presignRes.status, 201);
    const { file, uploadUrl } = await presignRes.json();
    assert.equal(file.uploadStatus, 'pending');
    assert.ok(uploadUrl);

    // 2. Upload file bytes directly to MinIO
    const putRes = await fetch(uploadUrl, {
      method: 'PUT',
      headers: { 'Content-Type': 'text/plain' },
      body: sampleContent,
    });
    assert.equal(putRes.status, 200);

    // 3. Confirm upload
    const confirmRes = await fetch(`${baseUrl}/api/files/${file.id}/confirm`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${owner.accessToken}` },
    });
    assert.equal(confirmRes.status, 200);
    const confirmed = await confirmRes.json();
    assert.equal(confirmed.file.uploadStatus, 'ready');
    assert.equal(confirmed.file.sizeBytes, contentBytes);

    // 4. List files for owner
    const listRes = await fetch(`${baseUrl}/api/files`, {
      headers: { Authorization: `Bearer ${owner.accessToken}` },
    });
    assert.equal(listRes.status, 200);
    const listBody = await listRes.json();
    assert.equal(listBody.files.length, 1);
    assert.equal(listBody.files[0].originalName, 'hello.txt');

    // 5. Download via presigned URL and verify contents
    const dlMetaRes = await fetch(`${baseUrl}/api/files/${file.id}/download`, {
      headers: { Authorization: `Bearer ${owner.accessToken}` },
    });
    assert.equal(dlMetaRes.status, 200);
    const { downloadUrl } = await dlMetaRes.json();

    const dlRes = await fetch(downloadUrl);
    assert.equal(dlRes.status, 200);
    const downloadedText = await dlRes.text();
    assert.equal(downloadedText, sampleContent);

    // 6. Ownership check: another user cannot download or delete this file
    const otherDl = await fetch(`${baseUrl}/api/files/${file.id}/download`, {
      headers: { Authorization: `Bearer ${other.accessToken}` },
    });
    assert.equal(otherDl.status, 404);

    const otherDel = await fetch(`${baseUrl}/api/files/${file.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${other.accessToken}` },
    });
    assert.equal(otherDel.status, 404);

    // 7. Owner deletes file
    const delRes = await fetch(`${baseUrl}/api/files/${file.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${owner.accessToken}` },
    });
    assert.equal(delRes.status, 200);

    // Verify storageUsedBytes returned to 0 and list is empty
    const meRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${owner.accessToken}` },
    });
    const meBody = await meRes.json();
    assert.equal(meBody.user.storageUsedBytes, 0);

    const afterListRes = await fetch(`${baseUrl}/api/files`, {
      headers: { Authorization: `Bearer ${owner.accessToken}` },
    });
    const afterListBody = await afterListRes.json();
    assert.equal(afterListBody.files.length, 0);
  });
});
