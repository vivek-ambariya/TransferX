import { File } from '../models/File.js';
import { User } from '../models/User.js';
import { UploadSession } from '../models/UploadSession.js';
import { abortMultipartUpload, deleteStorageObject } from '../config/s3.js';

const ONE_HOUR_MS = 60 * 60 * 1000;
const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;

// Abort expired multipart upload sessions on S3/MinIO and remove stale pending File records
export async function cleanupExpiredUploads() {
  const now = new Date();
  const expiredSessions = await UploadSession.find({
    status: 'active',
    expiresAt: { $lte: now },
  });

  let abortedSessions = 0;

  for (const session of expiredSessions) {
    try {
      await abortMultipartUpload(session.storageKey, session.uploadId);
    } catch {
      // S3/MinIO may have already cleaned up or expired this upload
    }

    session.status = 'aborted';
    await session.save();

    await File.deleteOne({ _id: session.fileId, uploadStatus: 'pending' });
    abortedSessions += 1;
  }

  // Also remove orphaned single-file pending uploads older than 24 hours
  const cutoff = new Date(Date.now() - TWENTY_FOUR_HOURS_MS);
  const activeSessionFileIds = await UploadSession.distinct('fileId', {
    status: 'active',
  });

  const staleFilesResult = await File.deleteMany({
    uploadStatus: 'pending',
    createdAt: { $lte: cutoff },
    _id: { $nin: activeSessionFileIds },
  });

  // Delete ready files whose 48-hour retention window has expired
  const expiredReadyFiles = await File.find({
    uploadStatus: 'ready',
    expiresAt: { $lte: now },
  });

  let deletedExpiredFiles = 0;
  for (const file of expiredReadyFiles) {
    try {
      await deleteStorageObject(file.storageKey);
      if (file.compressed?.originalStorageKey) {
        await deleteStorageObject(file.compressed.originalStorageKey);
      }
    } catch {
      // Ignore if object was already removed from S3/MinIO
    }

    await file.deleteOne();
    const updatedUser = await User.findByIdAndUpdate(
      file.ownerId,
      { $inc: { storageUsedBytes: -file.sizeBytes } },
      { new: true }
    );
    if (updatedUser && updatedUser.storageUsedBytes < 0) {
      updatedUser.storageUsedBytes = 0;
      await updatedUser.save();
    }
    deletedExpiredFiles += 1;
  }

  return {
    abortedSessions,
    deletedPendingFiles: staleFilesResult.deletedCount || 0,
    deletedExpiredFiles,
  };
}

// Run upload cleanup periodically in the background without blocking server shutdown
export function startUploadCleanupScheduler(intervalMs = ONE_HOUR_MS) {
  cleanupExpiredUploads()
    .then(({ abortedSessions, deletedPendingFiles }) => {
      if (abortedSessions > 0 || deletedPendingFiles > 0) {
        console.log(
          `Upload cleanup: aborted ${abortedSessions} expired sessions, removed ${deletedPendingFiles} stale files`
        );
      }
    })
    .catch((err) => {
      console.warn('Initial upload cleanup skipped:', err.message);
    });

  const timer = setInterval(() => {
    cleanupExpiredUploads().catch((err) => {
      console.warn('Scheduled upload cleanup failed:', err.message);
    });
  }, intervalMs);

  timer.unref();
  return timer;
}
