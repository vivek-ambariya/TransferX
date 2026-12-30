import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { File } from '../src/models/File.js';
import { buildStorageKey, getS3Client } from '../src/config/s3.js';
import {
  MAX_FILE_SIZE_BYTES,
  getFileCategory,
  sanitizeFilename,
  validateFileMetadata,
} from '../src/utils/fileValidation.js';

describe('Phase 2 S3 Config, File Model & Validation', () => {
  before(async () => {
    const uri =
      process.env.MONGODB_TEST_URI ||
      process.env.MONGODB_URI ||
      'mongodb://127.0.0.1:27017/transferx_test';
    await mongoose.connect(uri);
    await File.deleteMany({});
  });

  after(async () => {
    await File.deleteMany({});
    await mongoose.disconnect();
  });

  it('sanitizes filenames and classifies categories correctly', () => {
    assert.equal(sanitizeFilename('../../secret/my video (1).mp4'), 'my_video__1_.mp4');
    assert.equal(getFileCategory('image/png'), 'image');
    assert.equal(getFileCategory('video/mp4'), 'video');
    assert.equal(getFileCategory('application/zip'), 'archive');
    assert.equal(getFileCategory('application/pdf'), 'document');
  });

  it('validates file metadata and enforces size and type rules', () => {
    const ok = validateFileMetadata({
      filename: 'vacation.mp4',
      mimeType: 'video/mp4',
      sizeBytes: 1024 * 1024 * 100,
    });
    assert.equal(ok.valid, true);
    assert.equal(ok.category, 'video');

    const tooLarge = validateFileMetadata({
      filename: 'huge.zip',
      mimeType: 'application/zip',
      sizeBytes: MAX_FILE_SIZE_BYTES + 1,
    });
    assert.equal(tooLarge.valid, false);

    const zeroBytes = validateFileMetadata({
      filename: 'empty.txt',
      mimeType: 'text/plain',
      sizeBytes: 0,
    });
    assert.equal(zeroBytes.valid, false);

    const blocked = validateFileMetadata({
      filename: 'malware.exe',
      mimeType: 'application/octet-stream',
      sizeBytes: 5000,
    });
    assert.equal(blocked.valid, false);
  });

  it('builds unique S3 storage keys and saves File documents', async () => {
    const client = getS3Client();
    assert.ok(client);

    const ownerId = new mongoose.Types.ObjectId();
    const key1 = buildStorageKey(ownerId.toString(), 'photo.png');
    const key2 = buildStorageKey(ownerId.toString(), 'photo.png');
    assert.notEqual(key1, key2);
    assert.ok(key1.startsWith(`uploads/${ownerId.toString()}/`));

    const fileDoc = await File.create({
      ownerId,
      originalName: 'photo.png',
      mimeType: 'image/png',
      category: 'image',
      sizeBytes: 2048,
      storageKey: key1,
    });

    const json = fileDoc.toPublicJSON();
    assert.equal(json.originalName, 'photo.png');
    assert.equal(json.category, 'image');
    assert.equal(json.compressed.isCompressed, false);
  });
});
