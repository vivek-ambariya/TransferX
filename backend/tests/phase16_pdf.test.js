import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import mongoose from 'mongoose';
import { PDFDocument } from 'pdf-lib';
import { createApp } from '../src/app.js';
import { User } from '../src/models/User.js';
import { Session } from '../src/models/Session.js';
import { File } from '../src/models/File.js';
import { ProcessingJob } from '../src/models/ProcessingJob.js';
import { closeCompressionQueue } from '../src/queues/compressionQueue.js';
import { startCompressionWorker } from '../src/workers/compressionWorker.js';

let server;
let baseUrl;
let worker;

describe('PDF Compression Worker', () => {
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

  it('compresses a PDF in MinIO via pdf-lib and updates File metadata', async () => {
    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'PdfUser',
        email: 'pdf@transferx.dev',
        password: 'Password123!',
      }),
    });
    const { accessToken } = await regRes.json();

    // Build a sample PDF with metadata & uncompressed object streams
    const doc = await PDFDocument.create();
    doc.setTitle('Sample TransferX Document');
    doc.setAuthor('TransferX');
    const page = doc.addPage([400, 400]);
    page.drawText('Hello TransferX PDF Compression!');
    const rawPdf = await doc.save({ useObjectStreams: false });

    const presignRes = await fetch(`${baseUrl}/api/files/presign-upload`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        filename: 'notes.pdf',
        mimeType: 'application/pdf',
        sizeBytes: rawPdf.length,
      }),
    });
    const { file, uploadUrl } = await presignRes.json();

    await fetch(uploadUrl, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/pdf' },
      body: rawPdf,
    });
    await fetch(`${baseUrl}/api/files/${file.id}/confirm`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}` },
    });

    const compRes = await fetch(`${baseUrl}/api/jobs/compress-pdf`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        fileId: file.id,
        preset: 'fastest',
        keepOriginal: false,
      }),
    });
    assert.equal(compRes.status, 202);
    const { job } = await compRes.json();

    let completedJob = null;
    for (let i = 0; i < 30; i++) {
      const statusRes = await fetch(`${baseUrl}/api/jobs/${job.id}`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      const body = await statusRes.json();
      if (body.job?.status === 'completed') {
        completedJob = body.job;
        break;
      }
      if (body.job?.status === 'failed') {
        throw new Error(`PDF compression failed: ${body.job.errorMessage}`);
      }
      await new Promise((r) => setTimeout(r, 100));
    }

    assert.ok(completedJob, 'Expected PDF compression job to complete');
    assert.equal(completedJob.progress, 100);

    const updatedFile = await File.findById(file.id);
    assert.equal(updatedFile.compressed.isCompressed, true);

    await fetch(`${baseUrl}/api/files/${file.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${accessToken}` },
    });
  });
});
