import mongoose from 'mongoose';
import { File } from '../models/File.js';
import { User } from '../models/User.js';
import { UploadSession } from '../models/UploadSession.js';
import {
  abortMultipartUpload,
  buildStorageKey,
  completeMultipartUpload,
  createMultipartUpload,
  createPresignedPartUrl,
  ensureBucketExists,
} from '../config/s3.js';
import { checkStorageQuota, validateFileMetadata } from '../utils/fileValidation.js';

const DEFAULT_PART_SIZE = 10 * 1024 * 1024; // 10 MB
const MIN_PART_SIZE = 5 * 1024 * 1024; // S3 minimum for non-final parts is 5 MB
const SESSION_TTL_HOURS = 24;

// Start a new multipart upload session (or resume an active matching session by fingerprint)
export async function initiateUpload(req, res, next) {
  try {
    const { filename, mimeType, sizeBytes, fingerprint = '', partSizeBytes } = req.body;
    const check = validateFileMetadata({ filename, mimeType, sizeBytes });

    if (!check.valid) {
      return res.status(400).json({ error: check.error });
    }

    const totalSize = Number(sizeBytes);
    const quota = checkStorageQuota(req.user.storageUsedBytes, totalSize);
    if (!quota.allowed) {
      return res.status(403).json({ error: quota.error });
    }
    const chosenPartSize =
      partSizeBytes && Number(partSizeBytes) >= MIN_PART_SIZE
        ? Number(partSizeBytes)
        : DEFAULT_PART_SIZE;

    // Resume existing active session if fingerprint and size match
    if (fingerprint) {
      const existing = await UploadSession.findOne({
        ownerId: req.user._id,
        fingerprint: String(fingerprint),
        sizeBytes: totalSize,
        status: 'active',
        expiresAt: { $gt: new Date() },
      });

      if (existing) {
        return res.json({ session: existing.toPublicJSON(), resumed: true });
      }
    }

    await ensureBucketExists();

    const cleanMime = String(mimeType).trim();
    const storageKey = buildStorageKey(req.user._id.toString(), check.sanitizedName);
    const uploadId = await createMultipartUpload(storageKey, cleanMime);
    const totalParts = Math.ceil(totalSize / chosenPartSize);

    const file = await File.create({
      ownerId: req.user._id,
      originalName: check.sanitizedName,
      mimeType: cleanMime,
      category: check.category,
      sizeBytes: totalSize,
      storageKey,
      uploadStatus: 'pending',
    });

    const expiresAt = new Date(Date.now() + SESSION_TTL_HOURS * 60 * 60 * 1000);

    const session = await UploadSession.create({
      ownerId: req.user._id,
      fileId: file._id,
      storageKey,
      uploadId,
      filename: check.sanitizedName,
      mimeType: cleanMime,
      sizeBytes: totalSize,
      partSizeBytes: chosenPartSize,
      totalParts,
      fingerprint: String(fingerprint || ''),
      expiresAt,
    });

    res.status(201).json({ session: session.toPublicJSON(), resumed: false });
  } catch (err) {
    next(err);
  }
}

// Get an active upload session's progress and already-uploaded parts
export async function getUploadSession(req, res, next) {
  try {
    const { sessionId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(sessionId)) {
      return res.status(400).json({ error: 'Invalid upload session ID' });
    }

    const session = await UploadSession.findOne({
      _id: sessionId,
      ownerId: req.user._id,
    });

    if (!session) {
      return res.status(404).json({ error: 'Upload session not found' });
    }

    res.json({ session: session.toPublicJSON() });
  } catch (err) {
    next(err);
  }
}

// Generate a pre-signed URL for uploading a specific chunk (partNumber)
export async function getPartUploadUrl(req, res, next) {
  try {
    const { sessionId } = req.params;
    const partNumber = Number(req.body.partNumber);

    if (!mongoose.Types.ObjectId.isValid(sessionId)) {
      return res.status(400).json({ error: 'Invalid upload session ID' });
    }

    const session = await UploadSession.findOne({
      _id: sessionId,
      ownerId: req.user._id,
      status: 'active',
    });

    if (!session) {
      return res.status(404).json({ error: 'Active upload session not found' });
    }
    if (!Number.isInteger(partNumber) || partNumber < 1 || partNumber > session.totalParts) {
      return res.status(400).json({
        error: `partNumber must be between 1 and ${session.totalParts}`,
      });
    }

    const uploadUrl = await createPresignedPartUrl(
      session.storageKey,
      session.uploadId,
      partNumber
    );

    res.json({ partNumber, uploadUrl });
  } catch (err) {
    next(err);
  }
}

// Record a completed chunk's ETag in the UploadSession document
export async function recordPartComplete(req, res, next) {
  try {
    const { sessionId } = req.params;
    const partNumber = Number(req.body.partNumber);
    const eTag = String(req.body.eTag || '').trim();

    if (!mongoose.Types.ObjectId.isValid(sessionId)) {
      return res.status(400).json({ error: 'Invalid upload session ID' });
    }
    if (!Number.isInteger(partNumber) || partNumber < 1 || !eTag) {
      return res.status(400).json({ error: 'partNumber and eTag are required' });
    }

    const session = await UploadSession.findOne({
      _id: sessionId,
      ownerId: req.user._id,
      status: 'active',
    });

    if (!session) {
      return res.status(404).json({ error: 'Active upload session not found' });
    }

    // Replace existing entry if this part was retried, otherwise append it
    const existingIndex = session.uploadedParts.findIndex(
      (p) => p.partNumber === partNumber
    );
    if (existingIndex >= 0) {
      session.uploadedParts[existingIndex].eTag = eTag;
    } else {
      session.uploadedParts.push({ partNumber, eTag });
    }

    await session.save();
    res.json({ session: session.toPublicJSON() });
  } catch (err) {
    next(err);
  }
}

// Complete the multipart upload on S3/MinIO, mark the File ready, and update storage usage
export async function completeUpload(req, res, next) {
  try {
    const { sessionId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(sessionId)) {
      return res.status(400).json({ error: 'Invalid upload session ID' });
    }

    const session = await UploadSession.findOne({
      _id: sessionId,
      ownerId: req.user._id,
      status: 'active',
    });

    if (!session) {
      return res.status(404).json({ error: 'Active upload session not found' });
    }

    if (session.uploadedParts.length < session.totalParts) {
      return res.status(400).json({
        error: `Only ${session.uploadedParts.length} of ${session.totalParts} parts uploaded`,
      });
    }

    await completeMultipartUpload(
      session.storageKey,
      session.uploadId,
      session.uploadedParts
    );

    session.status = 'completed';
    await session.save();

    const file = await File.findByIdAndUpdate(
      session.fileId,
      { $set: { uploadStatus: 'ready' } },
      { new: true }
    );

    await User.findByIdAndUpdate(req.user._id, {
      $inc: { storageUsedBytes: session.sizeBytes },
    });

    res.json({
      file: file.toPublicJSON(),
      session: session.toPublicJSON(),
    });
  } catch (err) {
    next(err);
  }
}

// Cancel an active multipart upload on S3/MinIO and remove the pending File record
export async function abortUpload(req, res, next) {
  try {
    const { sessionId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(sessionId)) {
      return res.status(400).json({ error: 'Invalid upload session ID' });
    }

    const session = await UploadSession.findOne({
      _id: sessionId,
      ownerId: req.user._id,
      status: 'active',
    });

    if (!session) {
      return res.status(404).json({ error: 'Active upload session not found' });
    }

    try {
      await abortMultipartUpload(session.storageKey, session.uploadId);
    } catch {
      // S3/MinIO may have already cleaned up the upload; still mark aborted locally
    }

    session.status = 'aborted';
    await session.save();
    await File.deleteOne({ _id: session.fileId, uploadStatus: 'pending' });

    res.json({ message: 'Upload cancelled' });
  } catch (err) {
    next(err);
  }
}
