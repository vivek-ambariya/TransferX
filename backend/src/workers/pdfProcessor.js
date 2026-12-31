import crypto from 'crypto';
import { PDFDocument } from 'pdf-lib';
import { File } from '../models/File.js';
import { User } from '../models/User.js';
import {
  deleteStorageObject,
  downloadStorageBuffer,
  uploadStorageBuffer,
} from '../config/s3.js';

// Download a PDF from S3/MinIO, re-pack with compressed object streams via pdf-lib, and upload the result
export async function compressPdfJob(jobDoc, onProgress) {
  const file = await File.findById(jobDoc.fileId);
  if (!file) {
    throw new Error('Source PDF file no longer exists');
  }

  const options = jobDoc.options || {};
  const preset = options.preset || 'balanced';
  const keepOriginal = Boolean(options.keepOriginal);

  if (onProgress) await onProgress(25);
  const inputBuffer = await downloadStorageBuffer(file.storageKey);
  const originalSizeBytes = inputBuffer.length;

  if (onProgress) await onProgress(55);
  const pdfDoc = await PDFDocument.load(inputBuffer, { ignoreEncryption: true });

  // Strip optional metadata in fastest mode to trim extra bytes
  if (preset === 'fastest') {
    pdfDoc.setTitle('');
    pdfDoc.setAuthor('');
    pdfDoc.setSubject('');
    pdfDoc.setKeywords([]);
    pdfDoc.setProducer('');
    pdfDoc.setCreator('');
  }

  const savedBytes = await pdfDoc.save({
    useObjectStreams: true,
    addDefaultPage: false,
  });

  // Never replace with a larger buffer if the PDF was already maximally compressed
  const outputBuffer =
    savedBytes.length < originalSizeBytes ? Buffer.from(savedBytes) : inputBuffer;
  const compressedSizeBytes = outputBuffer.length;

  if (onProgress) await onProgress(85);
  const outputKey = `compressed/${file.ownerId}/${crypto.randomUUID()}-${file.originalName}`;

  await uploadStorageBuffer(outputKey, outputBuffer, 'application/pdf');

  const oldKey = file.storageKey;
  const oldSize = file.sizeBytes;

  file.storageKey = outputKey;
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
