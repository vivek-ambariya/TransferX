import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { File } from '../models/File.js';
import { User } from '../models/User.js';
import { DeviceTransfer } from '../models/DeviceTransfer.js';
import {
  buildStorageKey,
  createPresignedDownloadUrl,
  createPresignedUploadUrl,
  ensureBucketExists,
  headStorageObject,
} from '../config/s3.js';
import { checkStorageQuota, validateFileMetadata } from '../utils/fileValidation.js';
import { publishRealtimeEvent } from '../realtime/eventPublisher.js';

const TRANSFER_TTL_MINUTES = 15;

// Generate a random 6-digit numeric PIN for easy manual pairing
function generatePin() {
  return String(crypto.randomInt(100000, 1000000));
}

// Middleware to authenticate a paired guest device using its scoped transfer JWT
export async function requireTransferToken(req, res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Device transfer token required' });
    }

    const token = authHeader.slice(7).trim();
    const decoded = jwt.verify(token, env.jwtAccessSecret);
    if (decoded.scope !== 'device-transfer' || !decoded.transferId) {
      return res.status(401).json({ error: 'Invalid transfer token' });
    }

    const transfer = await DeviceTransfer.findById(decoded.transferId);
    if (!transfer || transfer.status === 'closed' || transfer.expiresAt <= new Date()) {
      return res.status(401).json({ error: 'Transfer session has expired or closed' });
    }

    req.transfer = transfer;
    next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired transfer token' });
  }
}

// Create a new 15-minute cross-device transfer session with QR code + 6-digit PIN
export async function createTransferSession(req, res, next) {
  try {
    const sessionCode = crypto.randomBytes(9).toString('base64url');
    let pin = generatePin();

    // Ensure PIN doesn't collide with another currently active session
    for (let i = 0; i < 5; i++) {
      const conflict = await DeviceTransfer.findOne({
        pin,
        status: { $ne: 'closed' },
        expiresAt: { $gt: new Date() },
      });
      if (!conflict) break;
      pin = generatePin();
    }

    const expiresAt = new Date(Date.now() + TRANSFER_TTL_MINUTES * 60 * 1000);
    const transfer = await DeviceTransfer.create({
      ownerId: req.user._id,
      sessionCode,
      pin,
      expiresAt,
    });

    res.status(201).json({ transfer: transfer.toPublicJSON() });
  } catch (err) {
    next(err);
  }
}

// List active and recent transfer sessions created by the logged-in user
export async function listTransferSessions(req, res, next) {
  try {
    const transfers = await DeviceTransfer.find({ ownerId: req.user._id })
      .populate('transferredFileIds', 'originalName sizeBytes category mimeType createdAt')
      .sort({ createdAt: -1 })
      .limit(20);

    res.json({
      transfers: transfers.map((t) => ({
        ...t.toPublicJSON(),
        transferredFiles: (t.transferredFileIds || [])
          .filter(Boolean)
          .map((f) => ({
            id: f._id.toString(),
            originalName: f.originalName,
            sizeBytes: f.sizeBytes,
            category: f.category,
            mimeType: f.mimeType,
          })),
      })),
    });
  } catch (err) {
    next(err);
  }
}

// Close a cross-device transfer session early
export async function closeTransferSession(req, res, next) {
  try {
    const { transferId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(transferId)) {
      return res.status(400).json({ error: 'Invalid transfer session ID' });
    }

    const transfer = await DeviceTransfer.findOneAndUpdate(
      { _id: transferId, ownerId: req.user._id },
      { $set: { status: 'closed' } },
      { new: true }
    );

    if (!transfer) {
      return res.status(404).json({ error: 'Transfer session not found' });
    }

    res.json({ transfer: transfer.toPublicJSON() });
  } catch (err) {
    next(err);
  }
}

// Pair a second device without login using either a QR sessionCode or 6-digit PIN
export async function pairDevice(req, res, next) {
  try {
    const sessionCode = String(req.body.sessionCode || '').trim();
    const pin = String(req.body.pin || '').trim();

    if (!sessionCode && !pin) {
      return res.status(400).json({ error: 'Provide a QR session code or 6-digit PIN' });
    }

    const query = {
      status: { $ne: 'closed' },
      expiresAt: { $gt: new Date() },
    };
    if (sessionCode) {
      query.sessionCode = sessionCode;
    } else {
      query.pin = pin;
    }

    const transfer = await DeviceTransfer.findOne(query);
    if (!transfer) {
      return res.status(404).json({ error: 'Transfer session not found or expired' });
    }

    transfer.status = 'paired';
    transfer.pairedDeviceAgent = req.get('user-agent') || 'Paired device';
    transfer.pairedAt = new Date();
    await transfer.save();

    const guestToken = jwt.sign(
      {
        scope: 'device-transfer',
        transferId: transfer._id.toString(),
        ownerId: transfer.ownerId.toString(),
      },
      env.jwtAccessSecret,
      { expiresIn: '30m' }
    );

    await publishRealtimeEvent(
      `user:${transfer.ownerId.toString()}`,
      'transfer:paired',
      transfer.toPublicJSON()
    );

    res.json({
      guestToken,
      transfer: transfer.toPublicJSON(),
    });
  } catch (err) {
    next(err);
  }
}

// Fetch the owner's ready files so the paired guest device can download them
export async function getPairedSessionInfo(req, res, next) {
  try {
    const files = await File.find({
      ownerId: req.transfer.ownerId,
      uploadStatus: 'ready',
    })
      .sort({ createdAt: -1 })
      .limit(50);

    res.json({
      transfer: req.transfer.toPublicJSON(),
      files: files.map((f) => f.toPublicJSON()),
    });
  } catch (err) {
    next(err);
  }
}

// Generate a pre-signed upload URL so the paired device can upload straight to the owner's storage
export async function guestPresignUpload(req, res, next) {
  try {
    const { filename, mimeType, sizeBytes } = req.body;
    const check = validateFileMetadata({ filename, mimeType, sizeBytes });

    if (!check.valid) {
      return res.status(400).json({ error: check.error });
    }

    const owner = await User.findById(req.transfer.ownerId);
    const quota = checkStorageQuota(owner?.storageUsedBytes || 0, sizeBytes);
    if (!quota.allowed) {
      return res.status(403).json({ error: quota.error });
    }

    await ensureBucketExists();

    const storageKey = buildStorageKey(
      req.transfer.ownerId.toString(),
      check.sanitizedName
    );
    const file = await File.create({
      ownerId: req.transfer.ownerId,
      originalName: check.sanitizedName,
      mimeType: String(mimeType).trim(),
      category: check.category,
      sizeBytes: Number(sizeBytes),
      storageKey,
      uploadStatus: 'pending',
    });

    const uploadUrl = await createPresignedUploadUrl(
      storageKey,
      String(mimeType).trim()
    );

    res.status(201).json({
      file: file.toPublicJSON(),
      uploadUrl,
    });
  } catch (err) {
    next(err);
  }
}

// Confirm a guest device upload, save it to the owner's dashboard, and notify the owner via Socket.IO
export async function guestConfirmUpload(req, res, next) {
  try {
    const { fileId } = req.body;
    if (!fileId || !mongoose.Types.ObjectId.isValid(fileId)) {
      return res.status(400).json({ error: 'Valid fileId is required' });
    }

    const file = await File.findOne({
      _id: fileId,
      ownerId: req.transfer.ownerId,
    });
    if (!file) {
      return res.status(404).json({ error: 'File not found' });
    }

    if (file.uploadStatus !== 'ready') {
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

      await User.findByIdAndUpdate(req.transfer.ownerId, {
        $inc: { storageUsedBytes: actualSize },
      });
    }

    if (!req.transfer.transferredFileIds.some((id) => id.toString() === file._id.toString())) {
      req.transfer.transferredFileIds.push(file._id);
      await req.transfer.save();
    }

    await publishRealtimeEvent(
      `user:${req.transfer.ownerId.toString()}`,
      'transfer:file-received',
      {
        transferId: req.transfer._id.toString(),
        file: file.toPublicJSON(),
      }
    );

    res.json({ file: file.toPublicJSON() });
  } catch (err) {
    next(err);
  }
}

// Generate a signed download or preview URL for the paired device to fetch an owner's file
export async function guestDownloadFile(req, res, next) {
  try {
    const { fileId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(fileId)) {
      return res.status(400).json({ error: 'Invalid file ID' });
    }

    const file = await File.findOne({
      _id: fileId,
      ownerId: req.transfer.ownerId,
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

    res.json({ downloadUrl, file: file.toPublicJSON() });
  } catch (err) {
    next(err);
  }
}
