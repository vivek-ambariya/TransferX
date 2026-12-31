import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawn } from 'child_process';
import ffmpegStaticPath from 'ffmpeg-static';
import { File } from '../models/File.js';
import { User } from '../models/User.js';
import {
  deleteStorageObject,
  downloadStorageToFile,
  uploadFileToStorage,
} from '../config/s3.js';

const RESOLUTION_HEIGHTS = {
  '480p': 480,
  '720p': 720,
  '1080p': 1080,
};

const QUALITY_SETTINGS = {
  fastest: { crf: '30', preset: 'veryfast' },
  balanced: { crf: '25', preset: 'medium' },
  quality: { crf: '20', preset: 'slow' },
};

// Parse an FFmpeg HH:MM:SS.xx timestamp string into total seconds
function parseTimestampToSeconds(ts) {
  const parts = ts.split(':').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return 0;
  return parts[0] * 3600 + parts[1] * 60 + parts[2];
}

// Run FFmpeg in a child process and report transcoding progress (20% -> 85%)
function runFfmpeg({ inputPath, outputPath, resolution, qualityPreset, format, onProgress }) {
  return new Promise((resolve, reject) => {
    const ffmpegBin = process.env.FFMPEG_PATH || ffmpegStaticPath;
    if (!ffmpegBin) {
      reject(new Error('FFmpeg binary not found'));
      return;
    }

    const args = ['-y', '-i', inputPath];

    const targetHeight = RESOLUTION_HEIGHTS[resolution];
    if (targetHeight) {
      // Scale height while keeping aspect ratio and ensuring even width for H.264
      args.push('-vf', `scale=-2:'min(${targetHeight},ih)'`);
    }

    const settings = QUALITY_SETTINGS[qualityPreset] || QUALITY_SETTINGS.balanced;

    if (format === 'webm') {
      args.push('-c:v', 'libvpx-vp9', '-crf', settings.crf, '-b:v', '0', '-c:a', 'libopus');
    } else {
      args.push(
        '-c:v',
        'libx264',
        '-crf',
        settings.crf,
        '-preset',
        settings.preset,
        '-c:a',
        'aac',
        '-b:a',
        '128k',
        '-movflags',
        '+faststart'
      );
    }

    args.push(outputPath);

    const proc = spawn(ffmpegBin, args);
    let durationSeconds = 0;
    let lastReported = 20;
    let stderrTail = '';

    proc.stderr.on('data', (chunk) => {
      const text = chunk.toString();
      stderrTail = (stderrTail + text).slice(-2000);

      const durMatch = text.match(/Duration:\s*(\d{2}:\d{2}:\d{2}\.\d+)/);
      if (durMatch) {
        durationSeconds = parseTimestampToSeconds(durMatch[1]);
      }

      const timeMatch = text.match(/time=(\d{2}:\d{2}:\d{2}\.\d+)/);
      if (timeMatch && durationSeconds > 0 && onProgress) {
        const current = parseTimestampToSeconds(timeMatch[1]);
        const pct = Math.min(85, Math.max(20, Math.round(20 + (current / durationSeconds) * 65)));
        if (pct >= lastReported + 5) {
          lastReported = pct;
          onProgress(pct).catch(() => {});
        }
      }
    });

    proc.on('error', reject);
    proc.on('close', (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`FFmpeg exited with code ${code}: ${stderrTail.slice(-300)}`));
      }
    });
  });
}

// Stream video from S3/MinIO to temp disk, compress via FFmpeg, upload result, and clean up temp files
export async function compressVideoJob(jobDoc, onProgress) {
  const file = await File.findById(jobDoc.fileId);
  if (!file) {
    throw new Error('Source video file no longer exists');
  }

  const options = jobDoc.options || {};
  const resolution = options.resolution || '720p';
  const qualityPreset = options.preset || 'balanced';
  const format = options.format === 'webm' ? 'webm' : 'mp4';
  const keepOriginal = Boolean(options.keepOriginal);

  const tempDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'transferx-video-'));
  const inputPath = path.join(tempDir, `input-${file.originalName}`);
  const baseName = path.basename(file.originalName, path.extname(file.originalName));
  const newFilename = `${baseName}.${format}`;
  const outputPath = path.join(tempDir, newFilename);

  try {
    if (onProgress) await onProgress(10);
    await downloadStorageToFile(file.storageKey, inputPath);
    const inputStat = await fs.promises.stat(inputPath);
    const originalSizeBytes = inputStat.size;

    if (onProgress) await onProgress(20);
    await runFfmpeg({
      inputPath,
      outputPath,
      resolution,
      qualityPreset,
      format,
      onProgress,
    });

    if (onProgress) await onProgress(90);
    const outputStat = await fs.promises.stat(outputPath);
    const compressedSizeBytes = outputStat.size;
    const outputKey = `compressed/${file.ownerId}/${crypto.randomUUID()}-${newFilename}`;
    const outputMime = format === 'webm' ? 'video/webm' : 'video/mp4';

    await uploadFileToStorage(outputKey, outputPath, outputMime);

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
  } finally {
    await fs.promises.rm(tempDir, { recursive: true, force: true });
  }
}
