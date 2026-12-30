# TransferX — Phase 7 Deep Technical Report

**Phase 7** implements **automatic cleanup of incomplete uploads** after their 24-hour TTL so abandoned multipart chunks don't waste S3/MinIO storage.

---

## 1. File-by-File Logic

### `backend/src/jobs/cleanupUploads.js`
- **`cleanupExpiredUploads()`:**
  1. Queries `UploadSession.find({ status: 'active', expiresAt: { $lte: new Date() } })`.
  2. For each expired session:
     - Calls `abortMultipartUpload(session.storageKey, session.uploadId)` on MinIO/S3 (wrapped in `try/catch` in case MinIO already expired it).
     - Marks `session.status = 'aborted'` and saves.
     - Deletes the associated `File` document if `uploadStatus === 'pending'`.
  3. Also deletes any orphaned `File` documents with `uploadStatus: 'pending'` older than 24 hours that are not referenced by an active `UploadSession`.
  4. Returns `{ abortedSessions, deletedPendingFiles }`.
- **`startUploadCleanupScheduler(intervalMs = 3600000)`:**
  - Runs `cleanupExpiredUploads()` once on server startup and schedules a recurring `setInterval` every 1 hour.
  - Calls `timer.unref()` so the interval never prevents Node from exiting cleanly during shutdown or tests.

### `backend/src/server.js`
- Invokes `startUploadCleanupScheduler()` inside the `ensureBucketExists()` startup block.

### `backend/tests/phase7_cleanup.test.js`
- Initiates two multipart uploads on live MinIO (`expired.bin` and `fresh.bin`), backdates `expired.bin`'s `expiresAt` by 1 hour, runs `cleanupExpiredUploads()`, and asserts `expired.bin` is marked `'aborted'` with its pending `File` deleted while `fresh.bin` stays `'active'`.
