import path from 'path';
import { env } from '../config/env.js';

export const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024 * 1024; // 10 GB

const BLOCKED_EXTENSIONS = new Set([
  '.exe',
  '.bat',
  '.cmd',
  '.msi',
  '.scr',
  '.vbs',
  '.com',
  '.pif',
]);

const ALLOWED_MIME_PREFIXES = ['image/', 'video/', 'audio/', 'text/'];

const ALLOWED_EXACT_MIMES = new Set([
  'application/pdf',
  'application/zip',
  'application/x-zip-compressed',
  'application/x-tar',
  'application/gzip',
  'application/x-rar-compressed',
  'application/vnd.rar',
  'application/x-7z-compressed',
  'application/json',
  'application/xml',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/octet-stream',
]);

// Strip directory paths and unsafe characters from a user-supplied filename
export function sanitizeFilename(filename) {
  const baseName = path.basename(String(filename || '')).trim();
  const cleaned = baseName.replace(/[^a-zA-Z0-9._-]/g, '_');
  return cleaned.slice(0, 200);
}

// Classify a file into a high-level category based on its MIME type (with extension fallback)
export function getFileCategory(mimeType = '', filename = '') {
  const mime = mimeType.toLowerCase();
  const ext = path.extname(filename).toLowerCase();
  if (mime.startsWith('image/') || ext === '.heic' || ext === '.heif') return 'image';
  if (mime.startsWith('video/')) return 'video';
  if (mime.startsWith('audio/')) return 'audio';
  if (
    mime.includes('zip') ||
    mime.includes('tar') ||
    mime.includes('rar') ||
    mime.includes('7z') ||
    mime.includes('gzip')
  ) {
    return 'archive';
  }
  if (
    mime === 'application/pdf' ||
    mime.startsWith('text/') ||
    mime.includes('word') ||
    mime.includes('excel') ||
    mime.includes('powerpoint') ||
    mime.includes('officedocument')
  ) {
    return 'document';
  }
  return 'other';
}

// Check whether the file extension and MIME type are permitted for upload
export function isAllowedFileType(mimeType = '', filename = '') {
  const ext = path.extname(filename).toLowerCase();
  if (BLOCKED_EXTENSIONS.has(ext)) {
    return false;
  }

  const mime = mimeType.toLowerCase().trim();
  if (!mime) return false;

  if (ALLOWED_MIME_PREFIXES.some((prefix) => mime.startsWith(prefix))) {
    return true;
  }
  return ALLOWED_EXACT_MIMES.has(mime);
}

// Validate filename, MIME type, and size (up to 5 GB) before creating an upload
export function validateFileMetadata({ filename, mimeType, sizeBytes }) {
  const sanitizedName = sanitizeFilename(filename);
  if (!sanitizedName) {
    return { valid: false, error: 'A valid filename is required' };
  }

  const size = Number(sizeBytes);
  if (!Number.isFinite(size) || size <= 0) {
    return { valid: false, error: 'File size must be greater than 0 bytes' };
  }
  if (size > MAX_FILE_SIZE_BYTES) {
    return { valid: false, error: 'File size exceeds the 10 GB limit' };
  }

  if (!isAllowedFileType(mimeType, sanitizedName)) {
    return { valid: false, error: 'This file type is not allowed' };
  }

  return {
    valid: true,
    sanitizedName,
    category: getFileCategory(mimeType, sanitizedName),
  };
}

// Check if adding incomingBytes would exceed the user's storage quota
export function checkStorageQuota(currentUsedBytes, incomingBytes, limitBytes = env.maxUserStorageBytes) {
  if (Number(currentUsedBytes || 0) + Number(incomingBytes || 0) > limitBytes) {
    const limitGb = Math.round(limitBytes / (1024 * 1024 * 1024));
    return {
      allowed: false,
      error: `Storage full (${limitGb} GB limit). Delete old files to free up space.`,
    };
  }
  return { allowed: true };
}
