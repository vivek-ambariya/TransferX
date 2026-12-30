# TransferX — Phase 3 Deep Technical Report

**Phase 3** implements **single-file uploads, pre-signed downloads & inline previews, file listing, and ownership-verified deletion** against MinIO/S3 and MongoDB.

---

## 1. Architecture: Why 2-Step Pre-Signed Uploads?

```text
Browser ──(1) POST /api/files/presign-upload──► Express (creates pending File + signed PUT URL)
Browser ──(2) PUT <uploadUrl>─────────────────► MinIO/S3 (binary bytes bypass Express RAM)
Browser ──(3) POST /api/files/:id/confirm─────► Express (HeadObject check -> marks ready + $inc storageUsedBytes)
```

Using pre-signed URLs means Node/Express **never buffers uploaded file bytes in memory**, keeping API latency low even under concurrent uploads.

---

## 2. File-by-File Logic

### `backend/src/config/s3.js`
- **`createPresignedUploadUrl(storageKey, mimeType, expiresIn = 900)`:** Signs a `PutObjectCommand` valid for 15 minutes (`900s`), binding `ContentType` so the browser can `PUT` directly to MinIO/S3.
- **`createPresignedDownloadUrl(storageKey, filename, expiresIn = 900, inline = false)`:** Signs a `GetObjectCommand` with `ResponseContentDisposition` set to `attachment; filename="..."` for downloads or `inline; filename="..."` when `inline === true` (`?mode=preview`).
- **`headStorageObject(storageKey)`:** Sends `HeadObjectCommand` to verify the object actually exists in MinIO/S3 and read its real `ContentLength`.
- **`deleteStorageObject(storageKey)`:** Sends `DeleteObjectCommand` to remove the object from MinIO/S3.

### `backend/src/controllers/fileController.js`
- **`presignUpload`:**
  1. Validates `{ filename, mimeType, sizeBytes }` via `validateFileMetadata()`.
  2. Ensures the S3 bucket exists (`ensureBucketExists()`).
  3. Generates a unique `storageKey` (`uploads/<userId>/<uuid>-<sanitizedName>`), saves a `File` document with `uploadStatus: 'pending'`, and returns `{ file, uploadUrl }` (`201`).
- **`confirmUpload`:**
  1. Verifies `fileId` and ownership (`_id: fileId, ownerId: req.user._id`).
  2. Calls `headStorageObject(file.storageKey)` (`400` if bytes were never uploaded to MinIO).
  3. Updates `file.sizeBytes` from `head.ContentLength`, sets `uploadStatus = 'ready'`, and atomically increments `User.storageUsedBytes` via `$inc`.
- **`listFiles`:**
  - Queries `{ ownerId: req.user._id, uploadStatus: 'ready' }` sorted newest-first (`createdAt: -1`).
  - Supports optional `?category=` filtering and regex-escaped case-insensitive `?search=`.
- **`getDownloadUrl`:**
  - Verifies ownership and `uploadStatus: 'ready'`, then returns a signed `downloadUrl` (`inline` if `?mode=preview`).
- **`deleteFile`:**
  - Verifies ownership, deletes `file.storageKey` (and `compressed.originalStorageKey` if present) from MinIO/S3, removes the `File` document, and decrements `User.storageUsedBytes` (clamped at `>= 0`).

### `backend/src/routes/fileRoutes.js` & `backend/src/app.js`
- All `/api/files/*` routes are protected by `requireAuth`:
  - `GET /api/files`
  - `POST /api/files/presign-upload`
  - `POST /api/files/:fileId/confirm`
  - `GET /api/files/:fileId/download`
  - `DELETE /api/files/:fileId`

### `backend/tests/phase3.test.js`
- Runs end-to-end against live MinIO and `transferx_test`: presign -> `PUT` bytes to MinIO -> confirm -> list -> download & verify exact contents -> verify a second user gets `404` on download/delete -> delete & verify `storageUsedBytes` returns to `0`.
