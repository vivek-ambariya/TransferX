import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import mongoose from 'mongoose';
import { createApp } from '../src/app.js';
import { User } from '../src/models/User.js';
import { Session } from '../src/models/Session.js';
import { File } from '../src/models/File.js';
import { DeviceTransfer } from '../src/models/DeviceTransfer.js';
import { closePublisher } from '../src/realtime/eventPublisher.js';

let server;
let baseUrl;

describe('Phase 14 Cross-Device QR & 6-Digit PIN Transfer', () => {
  before(async () => {
    const uri =
      process.env.MONGODB_TEST_URI ||
      'mongodb://127.0.0.1:27017/transferx_test';
    await mongoose.connect(uri);
    await User.deleteMany({});
    await Session.deleteMany({});
    await File.deleteMany({});
    await DeviceTransfer.deleteMany({});

    const app = createApp();
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    baseUrl = `http://127.0.0.1:${port}`;
  });

  after(async () => {
    await closePublisher();
    await User.deleteMany({});
    await Session.deleteMany({});
    await File.deleteMany({});
    await DeviceTransfer.deleteMany({});
    await mongoose.disconnect();
    await new Promise((resolve) => server.close(resolve));
  });

  it('pairs via 6-digit PIN without login, uploads to MinIO, downloads, and closes session', async () => {
    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'LaptopOwner',
        email: 'laptop@transferx.dev',
        password: 'Password123!',
      }),
    });
    const { accessToken } = await regRes.json();

    // 1. Owner creates a transfer session
    const createRes = await fetch(`${baseUrl}/api/transfers`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    assert.equal(createRes.status, 201);
    const { transfer } = await createRes.json();
    assert.equal(transfer.pin.length, 6);
    assert.ok(transfer.sessionCode);

    // 2. Phone pairs using 6-digit PIN (no user login!)
    const pairRes = await fetch(`${baseUrl}/api/transfers/pair`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: transfer.pin }),
    });
    assert.equal(pairRes.status, 200);
    const { guestToken } = await pairRes.json();
    assert.ok(guestToken);

    // 3. Phone uploads a file to MinIO using the scoped guestToken
    const payload = 'Hello from Samsung phone!';
    const presignRes = await fetch(`${baseUrl}/api/transfers/presign-upload`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${guestToken}`,
      },
      body: JSON.stringify({
        filename: 'phone-clip.txt',
        mimeType: 'text/plain',
        sizeBytes: Buffer.byteLength(payload),
      }),
    });
    assert.equal(presignRes.status, 201);
    const { file, uploadUrl } = await presignRes.json();

    await fetch(uploadUrl, {
      method: 'PUT',
      headers: { 'Content-Type': 'text/plain' },
      body: payload,
    });

    const confirmRes = await fetch(`${baseUrl}/api/transfers/confirm-upload`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${guestToken}`,
      },
      body: JSON.stringify({ fileId: file.id }),
    });
    assert.equal(confirmRes.status, 200);

    // 4. File now appears in the owner's dashboard
    const listRes = await fetch(`${baseUrl}/api/files`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const listBody = await listRes.json();
    assert.equal(listBody.files.length, 1);
    assert.equal(listBody.files[0].originalName, 'phone-clip.txt');

    // 5. Guest device can also download files from the session
    const dlMeta = await fetch(
      `${baseUrl}/api/transfers/files/${file.id}/download`,
      { headers: { Authorization: `Bearer ${guestToken}` } }
    );
    assert.equal(dlMeta.status, 200);
    const { downloadUrl } = await dlMeta.json();
    const dlText = await (await fetch(downloadUrl)).text();
    assert.equal(dlText, payload);

    // 6. Owner closes session; guestToken is rejected
    const closeRes = await fetch(`${baseUrl}/api/transfers/${transfer.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    assert.equal(closeRes.status, 200);

    const afterClose = await fetch(`${baseUrl}/api/transfers/session`, {
      headers: { Authorization: `Bearer ${guestToken}` },
    });
    assert.equal(afterClose.status, 401);

    // Clean up test file from MinIO
    await fetch(`${baseUrl}/api/files/${file.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${accessToken}` },
    });
  });
});
