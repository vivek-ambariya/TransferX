# TransferX — Phase 5 Deep Technical Report

**Phase 5** implements the **Multipart Upload Backend** for large files up to **5 GB**, enabling 10 MB chunked uploads directly to MinIO/S3 with 24-hour resumable sessions.

---

## 1. Multipart Lifecycle

```text
POST /api/uploads/initiate       ──► CreateMultipartUpload (S3) + UploadSession (MongoDB)
POST /api/uploads/:id/part-url   ──► Sign UploadPartCommand for partNumber 1..N
PUT  <partUrl> (direct to MinIO) ──► Returns ETag response header
POST /api/uploads/:id/part-complete ► Save { partNumber, eTag } in UploadSession
POST /api/uploads/:id/complete   ──► CompleteMultipartUpload (S3) -> File ready + $inc storageUsedBytes
DELETE /api/uploads/:id          ──► AbortMultipartUpload (S3) -> delete pending File
```

---

## 2. File-by-File Logic

### `backend/src/config/s3.js`
- **`createMultipartUpload(storageKey, mimeType)`:** Sends `CreateMultipartUploadCommand` and returns S3's `UploadId`.
- **`createPresignedPartUrl(storageKey, uploadId, partNumber, expiresIn = 900)`:** Signs an `UploadPartCommand` for a specific `1`-indexed chunk.
- **`completeMultipartUpload(storageKey, uploadId, parts)`:** Sorts `parts` by `partNumber` ascending (required by S3) and sends `CompleteMultipartUploadCommand` with `{ PartNumber, ETag }`.
- **`abortMultipartUpload(storageKey, uploadId)`:** Sends `AbortMultipartUploadCommand` to discard incomplete parts in MinIO/S3.

### `backend/src/models/UploadSession.js`
- Stores `ownerId`, `fileId`, `storageKey`, `uploadId`, `filename`, `mimeType`, `sizeBytes`, `partSizeBytes` (default `10 MB`), `totalParts`, `fingerprint`, `uploadedParts` (`[{ partNumber, eTag }]`), `status` (`'active' | 'completed' | 'aborted'`), and `expiresAt` (24h TTL).

### `backend/src/controllers/multipartController.js` & `backend/src/routes/multipartRoutes.js`
- **`initiateUpload`:** Validates metadata via `validateFileMetadata()`. Enforces S3's `5 MB` minimum non-final part size (`MIN_PART_SIZE`). If an active, unexpired `UploadSession` matches `(ownerId, fingerprint, sizeBytes)`, returns it with `resumed: true`; otherwise creates a new S3 multipart upload, pending `File`, and 24-hour `UploadSession`.
- **`getUploadSession`:** Returns session status and `uploadedParts`.
- **`getPartUploadUrl`:** Validates `1 <= partNumber <= totalParts` and returns a signed part URL.
- **`recordPartComplete`:** Upserts `{ partNumber, eTag }` in `uploadedParts` (replacing if retried).
- **`completeUpload`:** Verifies all `totalParts` are recorded, calls `completeMultipartUpload()`, marks session `'completed'`, marks `File` `'ready'`, and increments `User.storageUsedBytes`.
- **`abortUpload`:** Calls `abortMultipartUpload()`, marks session `'aborted'`, and deletes the pending `File`.

### `backend/tests/phase5.test.js`
- Tests initiating a 2-part upload (`5 MB + 128 bytes`), resuming via `fingerprint`, uploading both parts directly to MinIO, completing, downloading the merged file to verify exact byte length, and aborting an upload.
