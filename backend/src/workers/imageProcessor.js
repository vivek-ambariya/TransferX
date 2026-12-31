import crypto from 'crypto';
import path from 'path';
import sharp from 'sharp';
import heicConvert from 'heic-convert';
import { File } from '../models/File.js';
import { User } from '../models/User.js';
import {
  deleteStorageObject,
  downloadStorageBuffer,
  uploadStorageBuffer,
} from '../config/s3.js';

const FORMAT_TO_MIME = {
  webp: 'image/webp',
  jpeg: 'image/jpeg',
  jpg: 'image/jpeg',
  png: 'image/png',
};

// Decide the output format ('webp', 'jpeg', or 'png') from user options or source MIME
function resolveOutputFormat(mimeType = '', requestedFormat = 'original') {
  const req = String(requestedFormat || 'original').toLowerCase();
  if (req === 'webp' || req === 'png') return req;
  if (req === 'jpeg' || req === 'jpg') return 'jpeg';

  const lowerMime = mimeType.toLowerCase();
  if (lowerMime.includes('png')) return 'png';
  if (lowerMime.includes('webp')) return 'webp';
  return 'jpeg';
}

// Download an image from S3/MinIO, compress it with Sharp, upload the result, and update File metadata
export async function compressImageJob(jobDoc, onProgress) {
  const file = await File.findById(jobDoc.fileId);
  if (!file) {
    throw new Error('Source image file no longer exists');
  }

  const options = jobDoc.options || {};
  const quality = Math.min(100, Math.max(10, Number(options.quality || 75)));
  const keepOriginal = Boolean(options.keepOriginal);
  const format = resolveOutputFormat(file.mimeType, options.format);

  if (onProgress) await onProgress(25);
  const rawBuffer = await downloadStorageBuffer(file.storageKey);
  const originalSizeBytes = rawBuffer.length;

  const isHeic =
    file.mimeType.toLowerCase().includes('heic') ||
    file.mimeType.toLowerCase().includes('heif') ||
    file.originalName.toLowerCase().endsWith('.heic') ||
    file.originalName.toLowerCase().endsWith('.heif');

  const inputBuffer = isHeic
    ? Buffer.from(await heicConvert({ buffer: rawBuffer, format: 'PNG' }))
    : rawBuffer;

  if (onProgress) await onProgress(55);
  let pipeline = sharp(inputBuffer).rotate();

  if (format === 'webp') {
    pipeline = pipeline.webp({ quality });
  } else if (format === 'png') {
    pipeline = pipeline.png({ quality, compressionLevel: 9 });
  } else {
    pipeline = pipeline.jpeg({ quality, mozjpeg: true });
  }

  const outputBuffer = await pipeline.toBuffer();
  const compressedSizeBytes = outputBuffer.length;

  if (onProgress) await onProgress(80);

  const baseName = path.basename(file.originalName, path.extname(file.originalName));
  const ext = format === 'jpeg' ? 'jpg' : format;
  const newFilename = `${baseName}.${ext}`;
  const outputKey = `compressed/${file.ownerId}/${crypto.randomUUID()}-${newFilename}`;
  const outputMime = FORMAT_TO_MIME[format] || 'image/jpeg';

  await uploadStorageBuffer(outputKey, outputBuffer, outputMime);

  const oldKey = file.storageKey;
  const oldSize = file.sizeBytes;

  file.storageKey = outputKey;
  file.originalName = newFilename;
  file.mimeType = outputMime;
  file.sizeBytes = compressedSizeBytes;
  file.compressed = {
    isCompressed: true,
    originalSizeBytes: file.compressed?.originalSizeBytes || originalSizeBytes,
    originalStorageKey: keepOriginal
      ? file.compressed?.originalStorageKey || oldKey
      : null,
  };
  await file.save();

  if (!keepOriginal && oldKey !== outputKey) {
    try {
      await deleteStorageObject(oldKey);
    } catch {
      // Ignore if old object was already removed
    }
    const delta = compressedSizeBytes - oldSize;
    const updatedUser = await User.findByIdAndUpdate(
      file.ownerId,
      { $inc: { storageUsedBytes: delta } },
      { new: true }
    );
    if (updatedUser && updatedUser.storageUsedBytes < 0) {
      updatedUser.storageUsedBytes = 0;
      await updatedUser.save();
    }
  } else if (keepOriginal) {
    await User.findByIdAndUpdate(file.ownerId, {
      $inc: { storageUsedBytes: compressedSizeBytes },
    });
  }

  const savedPercent =
    originalSizeBytes > 0
      ? Math.max(0, Math.round(((originalSizeBytes - compressedSizeBytes) / originalSizeBytes) * 100))
      : 0;

  return {
    originalSizeBytes,
    compressedSizeBytes,
    outputKey,
    savedPercent,
  };
}
