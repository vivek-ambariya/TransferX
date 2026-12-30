import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import mongoose from 'mongoose';
import { createApp } from '../src/app.js';
import { User } from '../src/models/User.js';
import { Session } from '../src/models/Session.js';
import { File } from '../src/models/File.js';
import { ShareLink } from '../src/models/ShareLink.js';
import { DownloadLog } from '../src/models/DownloadLog.js';

let server;
let baseUrl;

describe('Public Share Links API', () => {
  before(async () => {
    const uri =
      process.env.MONGODB_TEST_URI ||
      'mongodb://127.0.0.1:27017/transferx_test';
    await mongoose.connect(uri);
    await User.deleteMany({});
    await Session.deleteMany({});
    await File.deleteMany({});
    await ShareLink.deleteMany({});
    await DownloadLog.deleteMany({});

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
    await ShareLink.deleteMany({});
    await DownloadLog.deleteMany({});
    await mongoose.disconnect();
    await new Promise((resolve) => server.close(resolve));
  });

  it('creates a password-protected share link, unlocks, enforces maxDownloads, logs downloads, and revokes', async () => {
    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Sharer',
        email: 'sharer@transferx.dev',
        password: 'Password123!',
      }),
    });
    const { accessToken } = await regRes.json();

    // Upload a real file to MinIO
    const text = 'Shared TransferX document!';
    const presignRes = await fetch(`${baseUrl}/api/files/presign-upload`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        filename: 'notes.txt',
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

    // 1. Create password-protected share link with maxDownloads = 1
    const shareRes = await fetch(`${baseUrl}/api/shares`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        fileIds: [file.id],
        password: 'secret',
        expiresInHours: 24,
        maxDownloads: 1,
      }),
    });
    assert.equal(shareRes.status, 201);
    const { shareLink } = await shareRes.json();
    assert.equal(shareLink.hasPassword, true);

    // 2. Public view requires password before revealing file names
    const lockedRes = await fetch(`${baseUrl}/api/shares/public/${shareLink.token}`);
    assert.equal(lockedRes.status, 200);
    const lockedBody = await lockedRes.json();
    assert.equal(lockedBody.requiresPassword, true);
    assert.equal(lockedBody.files, undefined);

    // 3. Wrong password fails
    const badUnlock = await fetch(
      `${baseUrl}/api/shares/public/${shareLink.token}/unlock`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: 'wrong' }),
      }
    );
    assert.equal(badUnlock.status, 401);

    // 4. Correct password sets cookie and unlocks
    const unlockRes = await fetch(
      `${baseUrl}/api/shares/public/${shareLink.token}/unlock`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: 'secret' }),
      }
    );
    assert.equal(unlockRes.status, 200);
    const setCookies = unlockRes.headers.getSetCookie?.() || [];
    const shareCookie = setCookies[0].split(';')[0];

    // 5. Public view now returns files
    const unlockedRes = await fetch(`${baseUrl}/api/shares/public/${shareLink.token}`, {
      headers: { Cookie: shareCookie },
    });
    const unlockedBody = await unlockedRes.json();
    assert.equal(unlockedBody.requiresPassword, false);
    assert.equal(unlockedBody.files[0].originalName, 'notes.txt');

    // 6. Download succeeds once and logs download
    const dlMetaRes = await fetch(
      `${baseUrl}/api/shares/public/${shareLink.token}/files/${file.id}/download`,
      { headers: { Cookie: shareCookie } }
    );
    assert.equal(dlMetaRes.status, 200);
    const { downloadUrl } = await dlMetaRes.json();
    const downloadedText = await (await fetch(downloadUrl)).text();
    assert.equal(downloadedText, text);

    // 7. Second download blocked by maxDownloads = 1
    const dl2Res = await fetch(
      `${baseUrl}/api/shares/public/${shareLink.token}/files/${file.id}/download`,
      { headers: { Cookie: shareCookie } }
    );
    assert.equal(dl2Res.status, 410);

    // 8. Owner views download logs
    const logsRes = await fetch(`${baseUrl}/api/shares/${shareLink.id}/logs`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const logsBody = await logsRes.json();
    assert.equal(logsBody.logs.length, 1);

    // 9. Owner revokes share link and deletes file
    const delShare = await fetch(`${baseUrl}/api/shares/${shareLink.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    assert.equal(delShare.status, 200);

    await fetch(`${baseUrl}/api/files/${file.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${accessToken}` },
    });
  });
});
