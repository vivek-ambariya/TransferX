import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { File } from '../models/File.js';
import { ShareLink } from '../models/ShareLink.js';
import { DownloadLog } from '../models/DownloadLog.js';
import { createPresignedDownloadUrl } from '../config/s3.js';

// Generate an unpredictable URL-safe token for public share links
function generateShareToken() {
  return crypto.randomBytes(9).toString('base64url');
}

// Check if a share link is still active, unexpired, and under its download limit
function validateShareAvailability(link) {
  if (!link || !link.isActive) {
    return 'This share link has been disabled or revoked';
  }
  if (link.expiresAt && link.expiresAt <= new Date()) {
    return 'This share link has expired';
  }
  if (link.maxDownloads && link.downloadCount >= link.maxDownloads) {
    return 'Download limit reached for this share link';
  }
  return null;
}

// Verify whether the request has a valid HttpOnly unlock cookie for a password-protected link
function hasValidShareCookie(req, token) {
  const cookieToken = req.cookies?.[`share_${token}`];
  if (!cookieToken) return false;
  try {
    const decoded = jwt.verify(cookieToken, env.jwtAccessSecret);
    return decoded.shareToken === token;
  } catch {
    return false;
  }
}

// Create a new public share link for one or more files owned by the logged-in user
export async function createShareLink(req, res, next) {
  try {
    const { fileIds, password, expiresInHours, maxDownloads } = req.body;

    if (!Array.isArray(fileIds) || fileIds.length === 0) {
      return res.status(400).json({ error: 'Select at least one file to share' });
    }

    const validIds = fileIds.filter((id) => mongoose.Types.ObjectId.isValid(id));
    if (validIds.length !== fileIds.length) {
      return res.status(400).json({ error: 'Invalid file ID in selection' });
    }

    const files = await File.find({
      _id: { $in: validIds },
      ownerId: req.user._id,
      uploadStatus: 'ready',
    });

    if (files.length !== validIds.length) {
      return res.status(404).json({ error: 'One or more selected files were not found' });
    }

    const passwordHash =
      password && String(password).trim()
        ? await bcrypt.hash(String(password).trim(), 10)
        : null;

    const hours = Number(expiresInHours);
    const expiresAt =
      Number.isFinite(hours) && hours > 0
        ? new Date(Date.now() + hours * 60 * 60 * 1000)
        : null;

    const limit = Number(maxDownloads);
    const cleanMaxDownloads =
      Number.isInteger(limit) && limit > 0 ? limit : null;

    const link = await ShareLink.create({
      ownerId: req.user._id,
      token: generateShareToken(),
      fileIds: files.map((f) => f._id),
      passwordHash,
      expiresAt,
      maxDownloads: cleanMaxDownloads,
    });

    res.status(201).json({
      shareLink: {
        ...link.toPublicJSON(),
        files: files.map((f) => ({
          id: f._id.toString(),
          originalName: f.originalName,
          sizeBytes: f.sizeBytes,
          category: f.category,
        })),
      },
    });
  } catch (err) {
    next(err);
  }
}

// List all share links created by the logged-in user
export async function listShareLinks(req, res, next) {
  try {
    const links = await ShareLink.find({ ownerId: req.user._id })
      .select('+passwordHash')
      .populate('fileIds', 'originalName sizeBytes category mimeType')
      .sort({ createdAt: -1 });

    res.json({
      shareLinks: links.map((link) => ({
        ...link.toPublicJSON(),
        files: (link.fileIds || [])
          .filter(Boolean)
          .map((f) => ({
            id: f._id.toString(),
            originalName: f.originalName,
            sizeBytes: f.sizeBytes,
            category: f.category,
          })),
      })),
    });
  } catch (err) {
    next(err);
  }
}

// Enable or disable an existing share link owned by the user
export async function toggleShareLink(req, res, next) {
  try {
    const { shareId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(shareId)) {
      return res.status(400).json({ error: 'Invalid share link ID' });
    }

    const link = await ShareLink.findOne({
      _id: shareId,
      ownerId: req.user._id,
    }).select('+passwordHash');

    if (!link) {
      return res.status(404).json({ error: 'Share link not found' });
    }

    link.isActive = !link.isActive;
    await link.save();

    res.json({ shareLink: link.toPublicJSON() });
  } catch (err) {
    next(err);
  }
}

// Permanently revoke and delete a share link and its download logs
export async function deleteShareLink(req, res, next) {
  try {
    const { shareId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(shareId)) {
      return res.status(400).json({ error: 'Invalid share link ID' });
    }

    const link = await ShareLink.findOneAndDelete({
      _id: shareId,
      ownerId: req.user._id,
    });

    if (!link) {
      return res.status(404).json({ error: 'Share link not found' });
    }

    await DownloadLog.deleteMany({ shareLinkId: link._id });
    res.json({ message: 'Share link revoked' });
  } catch (err) {
    next(err);
  }
}

// View download activity logs for a specific share link owned by the user
export async function getShareLogs(req, res, next) {
  try {
    const { shareId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(shareId)) {
      return res.status(400).json({ error: 'Invalid share link ID' });
    }

    const link = await ShareLink.findOne({
      _id: shareId,
      ownerId: req.user._id,
    });
    if (!link) {
      return res.status(404).json({ error: 'Share link not found' });
    }

    const logs = await DownloadLog.find({ shareLinkId: link._id })
      .populate('fileId', 'originalName')
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();

    res.json({
      logs: logs.map((l) => ({
        id: l._id.toString(),
        filename: l.fileId?.originalName || 'Deleted file',
        ipAddress: l.ipAddress,
        userAgent: l.userAgent,
        downloadedAt: l.createdAt,
      })),
    });
  } catch (err) {
    next(err);
  }
}

// Fetch public metadata for a share link (hides file names until password is unlocked)
export async function getPublicShare(req, res, next) {
  try {
    const { token } = req.params;
    const link = await ShareLink.findOne({ token })
      .select('+passwordHash')
      .populate('fileIds', 'originalName sizeBytes category mimeType uploadStatus');

    const unavailableError = validateShareAvailability(link);
    if (unavailableError) {
      return res.status(link ? 410 : 404).json({ error: unavailableError });
    }

    const hasPassword = Boolean(link.passwordHash);
    if (hasPassword && !hasValidShareCookie(req, token)) {
      return res.json({
        requiresPassword: true,
        fileCount: (link.fileIds || []).length,
        expiresAt: link.expiresAt,
        maxDownloads: link.maxDownloads,
        downloadCount: link.downloadCount,
      });
    }

    const readyFiles = (link.fileIds || []).filter(
      (f) => f && f.uploadStatus === 'ready'
    );

    res.json({
      requiresPassword: false,
      expiresAt: link.expiresAt,
      maxDownloads: link.maxDownloads,
      downloadCount: link.downloadCount,
      files: readyFiles.map((f) => ({
        id: f._id.toString(),
        originalName: f.originalName,
        sizeBytes: f.sizeBytes,
        category: f.category,
        mimeType: f.mimeType,
      })),
    });
  } catch (err) {
    next(err);
  }
}

// Verify a share link password and issue a short-lived HttpOnly unlock cookie
export async function unlockPublicShare(req, res, next) {
  try {
    const { token } = req.params;
    const password = String(req.body.password || '');

    const link = await ShareLink.findOne({ token }).select('+passwordHash');
    const unavailableError = validateShareAvailability(link);
    if (unavailableError) {
      return res.status(link ? 410 : 404).json({ error: unavailableError });
    }

    if (!link.passwordHash) {
      return res.json({ unlocked: true });
    }

    const isMatch = await bcrypt.compare(password, link.passwordHash);
    if (!isMatch) {
      return res.status(401).json({ error: 'Incorrect password' });
    }

    const cookieJwt = jwt.sign({ shareToken: token }, env.jwtAccessSecret, {
      expiresIn: '1h',
    });

    res.cookie(`share_${token}`, cookieJwt, {
      httpOnly: true,
      secure: env.nodeEnv === 'production',
      sameSite: 'lax',
      path: `/api/shares/public/${token}`,
      maxAge: 60 * 60 * 1000,
    });

    res.json({ unlocked: true });
  } catch (err) {
    next(err);
  }
}

// Enforce limits, log download, and return a signed S3/MinIO URL for a shared file
export async function downloadPublicFile(req, res, next) {
  try {
    const { token, fileId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(fileId)) {
      return res.status(400).json({ error: 'Invalid file ID' });
    }

    const link = await ShareLink.findOne({ token }).select('+passwordHash');
    const unavailableError = validateShareAvailability(link);
    if (unavailableError) {
      return res.status(link ? 410 : 404).json({ error: unavailableError });
    }

    if (link.passwordHash && !hasValidShareCookie(req, token)) {
      return res.status(401).json({ error: 'Password required to download this file' });
    }

    const includesFile = link.fileIds.some((id) => id.toString() === fileId);
    if (!includesFile) {
      return res.status(404).json({ error: 'File not found in this share link' });
    }

    const file = await File.findOne({ _id: fileId, uploadStatus: 'ready' });
    if (!file) {
      return res.status(404).json({ error: 'File no longer exists' });
    }

    // Atomically increment downloadCount (respecting maxDownloads if set)
    const limitQuery = link.maxDownloads
      ? { _id: link._id, downloadCount: { $lt: link.maxDownloads } }
      : { _id: link._id };

    const updated = await ShareLink.findOneAndUpdate(
      limitQuery,
      { $inc: { downloadCount: 1 } },
      { new: true }
    );

    if (!updated) {
      return res.status(410).json({ error: 'Download limit reached for this share link' });
    }

    await DownloadLog.create({
      shareLinkId: link._id,
      fileId: file._id,
      ipAddress: req.ip || '',
      userAgent: req.get('user-agent') || 'Unknown',
    });

    const isPreview = req.query.mode === 'preview';
    const downloadUrl = await createPresignedDownloadUrl(
      file.storageKey,
      file.originalName,
      900,
      isPreview
    );

    res.json({ downloadUrl, filename: file.originalName });
  } catch (err) {
    next(err);
  }
}
