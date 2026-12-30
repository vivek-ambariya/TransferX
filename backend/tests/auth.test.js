import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import mongoose from 'mongoose';
import { createApp } from '../src/app.js';
import { User } from '../src/models/User.js';
import { Session } from '../src/models/Session.js';

let server;
let baseUrl;

function extractRefreshCookie(res) {
  const setCookies = res.headers.getSetCookie?.() || [];
  const raw = setCookies.find((c) => c.startsWith('refreshToken='));
  return raw ? raw.split(';')[0] : null;
}

describe('Phase 1 Auth & Session API', () => {
  before(async () => {
    const uri =
      process.env.MONGODB_TEST_URI ||
      process.env.MONGODB_URI ||
      'mongodb://127.0.0.1:27017/transferx_test';
    await mongoose.connect(uri);
    await User.deleteMany({});
    await Session.deleteMany({});

    const app = createApp();
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    baseUrl = `http://127.0.0.1:${port}`;
  });

  after(async () => {
    await User.deleteMany({});
    await Session.deleteMany({});
    await mongoose.disconnect();
    await new Promise((resolve) => server.close(resolve));
  });

  it('registers, logs in, refreshes with rotation, updates profile & password, manages sessions, and logs out', async () => {
    // 1. Register
    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Vivek Ambariya',
        email: 'vivek@transferx.dev',
        password: 'Password123!',
      }),
    });
    assert.equal(regRes.status, 201);
    const regBody = await regRes.json();
    assert.equal(regBody.user.email, 'vivek@transferx.dev');
    assert.ok(regBody.accessToken);
    const regCookie = extractRefreshCookie(regRes);
    assert.ok(regCookie);

    // 2. Duplicate register rejected
    const dupRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Vivek',
        email: 'vivek@transferx.dev',
        password: 'Password123!',
      }),
    });
    assert.equal(dupRes.status, 409);

    // 3. Login
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'vivek@transferx.dev',
        password: 'Password123!',
      }),
    });
    assert.equal(loginRes.status, 200);
    const loginBody = await loginRes.json();
    let accessToken = loginBody.accessToken;
    let refreshCookie = extractRefreshCookie(loginRes);
    assert.ok(accessToken);
    assert.ok(refreshCookie);

    // 4. Get /me
    const meRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    assert.equal(meRes.status, 200);
    const meBody = await meRes.json();
    assert.equal(meBody.user.name, 'Vivek Ambariya');

    // 5. Refresh token rotation
    const refreshRes = await fetch(`${baseUrl}/api/auth/refresh`, {
      method: 'POST',
      headers: { Cookie: refreshCookie },
    });
    assert.equal(refreshRes.status, 200);
    const refreshBody = await refreshRes.json();
    accessToken = refreshBody.accessToken;
    const rotatedCookie = extractRefreshCookie(refreshRes);
    assert.ok(rotatedCookie);
    assert.notEqual(rotatedCookie, refreshCookie);

    // 6. Update profile
    const profRes = await fetch(`${baseUrl}/api/auth/profile`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ name: 'Vivek A.' }),
    });
    assert.equal(profRes.status, 200);
    const profBody = await profRes.json();
    assert.equal(profBody.user.name, 'Vivek A.');

    // 7. List active sessions (should have 2: reg + login)
    const sessRes = await fetch(`${baseUrl}/api/auth/sessions`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    assert.equal(sessRes.status, 200);
    const sessBody = await sessRes.json();
    assert.equal(sessBody.sessions.length, 2);

    // 8. Change password (revokes other sessions)
    const pwRes = await fetch(`${baseUrl}/api/auth/password`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        currentPassword: 'Password123!',
        newPassword: 'NewPassword456!',
      }),
    });
    assert.equal(pwRes.status, 200);

    // Only current session remains active
    const sessAfterPw = await fetch(`${baseUrl}/api/auth/sessions`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const sessAfterPwBody = await sessAfterPw.json();
    assert.equal(sessAfterPwBody.sessions.length, 1);

    // 9. Logout revokes current session
    const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { Cookie: rotatedCookie },
    });
    assert.equal(logoutRes.status, 200);

    // Access token for the logged-out session is also rejected immediately
    const postLogoutMe = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    assert.equal(postLogoutMe.status, 401);

    // Refresh after logout fails
    const postLogoutRefresh = await fetch(`${baseUrl}/api/auth/refresh`, {
      method: 'POST',
      headers: { Cookie: rotatedCookie },
    });
    assert.equal(postLogoutRefresh.status, 401);
  });
});
