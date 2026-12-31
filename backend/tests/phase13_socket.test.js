import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import mongoose from 'mongoose';
import { io as ioClient } from 'socket.io-client';
import { createApp } from '../src/app.js';
import { User } from '../src/models/User.js';
import { Session } from '../src/models/Session.js';
import {
  closeSocketServer,
  initSocketServer,
} from '../src/realtime/socketServer.js';
import {
  closePublisher,
  publishRealtimeEvent,
} from '../src/realtime/eventPublisher.js';

let server;
let baseUrl;

describe('Phase 13 Socket.IO & Redis Pub/Sub Realtime Updates', () => {
  before(async () => {
    const uri =
      process.env.MONGODB_TEST_URI ||
      'mongodb://127.0.0.1:27017/transferx_test';
    await mongoose.connect(uri);
    await User.deleteMany({});
    await Session.deleteMany({});

    const app = createApp();
    server = http.createServer(app);
    initSocketServer(server);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    baseUrl = `http://127.0.0.1:${port}`;
  });

  after(async () => {
    await closePublisher();
    await closeSocketServer();
    await User.deleteMany({});
    await Session.deleteMany({});
    await mongoose.disconnect();
    await new Promise((resolve) => server.close(resolve));
  });

  it('rejects unauthenticated sockets and delivers Redis-published job updates to authenticated users', async () => {
    // 1. Unauthenticated connection is rejected
    await assert.rejects(
      () =>
        new Promise((resolve, reject) => {
          const badClient = ioClient(baseUrl, {
            transports: ['websocket'],
            reconnection: false,
          });
          badClient.on('connect', () => {
            badClient.close();
            resolve();
          });
          badClient.on('connect_error', (err) => {
            badClient.close();
            reject(err);
          });
        })
    );

    // 2. Register user and connect authenticated socket
    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'SocketUser',
        email: 'socket@transferx.dev',
        password: 'Password123!',
      }),
    });
    const { user, accessToken } = await regRes.json();

    const client = ioClient(baseUrl, {
      auth: { token: accessToken },
      transports: ['websocket'],
      reconnection: false,
    });

    await new Promise((resolve, reject) => {
      client.on('connect', resolve);
      client.on('connect_error', reject);
    });

    // Small delay for Redis subscription & room join
    await new Promise((r) => setTimeout(r, 100));

    const receivedPromise = new Promise((resolve) => {
      client.once('job:update', resolve);
    });

    await publishRealtimeEvent(`user:${user.id}`, 'job:update', {
      id: 'job-123',
      status: 'processing',
      progress: 55,
    });

    const payload = await receivedPromise;
    assert.equal(payload.id, 'job-123');
    assert.equal(payload.progress, 55);

    client.close();
  });
});
