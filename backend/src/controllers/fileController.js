import mongoose from 'mongoose';
import { File } from '../models/File.js';
import { User } from '../models/User.js';
import {
  buildStorageKey,
  createPresignedDownloadUrl,
  createPresignedUploadUrl,
  deleteStorageObject,
  ensureBucketExists,
  headStorageObject,
} from '../config/s3.js';
import { checkStorageQuota, validateFileMetadata } from '../utils/fileValidation.js';

// Validate file metadata, create a pending File record, and return a pre-signed upload URL
export async function presignUpload(req, res, next) {
  try {
    const { filename, mimeType, sizeBytes } = req.body;
    const check = validateFileMetadata({ filename, mimeType, sizeBytes });

    if (!check.valid) {
      return res.status(400).json({ error: check.error });
    }

    const quota = checkStorageQuota(req.user.storageUsedBytes, sizeBytes);
    if (!quota.allowed) {
      return res.status(403).json({ error: quota.error });
    }

    await ensureBucketExists();

    const storageKey = buildStorageKey(req.user._id.toString(), check.sanitizedName);
    const file = await File.create({
      ownerId: req.user._id,
      originalName: check.sanitizedName,
      mimeType: mimeType.trim(),
      category: check.category,
      sizeBytes: Number(sizeBytes),
      storageKey,
      uploadStatus: 'pending',
    });

    const uploadUrl = await createPresignedUploadUrl(storageKey, mimeType.trim());

    res.status(201).json({
      file: file.toPublicJSON(),
      uploadUrl,
    });
  } catch (err) {
    next(err);
  }
}

// Verify the file was uploaded to S3/MinIO, mark it ready, and update user storage usage
export async function confirmUpload(req, res, next) {
  try {
    const { fileId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(fileId)) {
      return res.status(400).json({ error: 'Invalid file ID' });
    }

    const file = await File.findOne({ _id: fileId, ownerId: req.user._id });
    if (!file) {
      return res.status(404).json({ error: 'File not found' });
    }

    if (file.uploadStatus === 'ready') {
      return res.json({ file: file.toPublicJSON() });
    }

    let head;
    try {
      head = await headStorageObject(file.storageKey);
    } catch {
      return res.status(400).json({ error: 'File has not been uploaded to storage yet' });
    }

    const actualSize = Number(head.ContentLength || file.sizeBytes);
    file.sizeBytes = actualSize;
    file.uploadStatus = 'ready';
    await file.save();

    await User.findByIdAndUpdate(req.user._id, {
      $inc: { storageUsedBytes: actualSize },
    });

    res.json({ file: file.toPublicJSON() });
  } catch (err) {
    next(err);
  }
}

// List all ready files belonging to the logged-in user (with optional category/search filter)
export async function listFiles(req, res, next) {
  try {
    const filter = { ownerId: req.user._id, uploadStatus: 'ready' };

    if (req.query.category && req.query.category !== 'all') {
      filter.category = String(req.query.category);
    }
    if (req.query.search) {
      const escaped = String(req.query.search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.originalName = { $regex: escaped, $options: 'i' };
    }

    const files = await File.find(filter).sort({ createdAt: -1 }).lean();

    res.json({
      files: files.map((f) => ({
        id: f._id.toString(),
        ownerId: f.ownerId.toString(),
        originalName: f.originalName,
        mimeType: f.mimeType,
        category: f.category,
        sizeBytes: f.sizeBytes,
        storageKey: f.storageKey,
        compressed: f.compressed,
        uploadStatus: f.uploadStatus,
        expiresAt: f.expiresAt,
        createdAt: f.createdAt,
        updatedAt: f.updatedAt,
      })),
    });
  } catch (err) {
    next(err);
  }
}

// Generate a time-limited pre-signed download URL for a file owned by the user
export async function getDownloadUrl(req, res, next) {
  try {
    const { fileId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(fileId)) {
      return res.status(400).json({ error: 'Invalid file ID' });
    }

    const file = await File.findOne({
      _id: fileId,
      ownerId: req.user._id,
      uploadStatus: 'ready',
    });

    if (!file) {
      return res.status(404).json({ error: 'File not found' });
    }

    const isPreview = req.query.mode === 'preview';
    const downloadUrl = await createPresignedDownloadUrl(
      file.storageKey,
      file.originalName,
      900,
      isPreview
    );

    res.json({
      downloadUrl,
      file: file.toPublicJSON(),
    });
  } catch (err) {
    next(err);
  }
}

// Delete a file from S3/MinIO and MongoDB after verifying ownership
export async function deleteFile(req, res, next) {
  try {
    const { fileId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(fileId)) {
      return res.status(400).json({ error: 'Invalid file ID' });
    }

    const file = await File.findOne({ _id: fileId, ownerId: req.user._id });
    if (!file) {
      return res.status(404).json({ error: 'File not found' });
    }

    await deleteStorageObject(file.storageKey);

    if (file.compressed?.originalStorageKey) {
      await deleteStorageObject(file.compressed.originalStorageKey);
    }

    await file.deleteOne();

    if (file.uploadStatus === 'ready') {
      const updatedUser = await User.findByIdAndUpdate(
        req.user._id,
        { $inc: { storageUsedBytes: -file.sizeBytes } },
        { new: true }
      );
      if (updatedUser && updatedUser.storageUsedBytes < 0) {
        updatedUser.storageUsedBytes = 0;
        await updatedUser.save();
      }
    }

    res.json({ message: 'File deleted successfully' });
  } catch (err) {
    next(err);
  }
}
