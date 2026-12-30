# TransferX — Phase 2 Deep Technical Report

This document explains **every file created or updated in Phase 2**, the internal logic of each function, and why each design choice was made before building the Phase 3 upload/download API routes.

---

## 1. Phase 2 Goal & Architecture

Phase 2 lays the foundation for **S3-compatible object storage** (MinIO locally, AWS S3 / Cloudflare R2 in production):

```text
User Upload Metadata (filename, mimeType, sizeBytes)
  │
  ├──► fileValidation.js (sanitize name, check <= 5 GB, block executables, classify category)
  │
  ├──► s3.js (buildStorageKey -> "uploads/<userId>/<uuid>-<sanitizedName>")
  │
  └──► File.js (save metadata & storageKey in MongoDB `files` collection)
```

Actual binary file bytes will live in **MinIO/S3** (Phase 3+), while **MongoDB** only stores lightweight metadata, ownership, and storage keys.

---

## 2. File-by-File Deep Breakdown

### `backend/package.json`
- **Dependencies Added:**
  - `@aws-sdk/client-s3`: Official AWS SDK v3 S3 client used to talk to MinIO (local) or AWS S3 / Cloudflare R2 (production).
  - `@aws-sdk/s3-request-presigner`: Generates time-limited pre-signed URLs so browsers can upload/download directly from object storage without streaming gigabytes through Express memory.

### `backend/src/config/env.js`
- **Deep Logic:** Added 6 S3 configuration fields to the centralized `env` object:
  - `s3Endpoint`: Defaults to `http://127.0.0.1:9000` (MinIO).
  - `s3Region`: Defaults to `us-east-1`.
  - `s3Bucket`: Defaults to `transferx-files`.
  - `s3AccessKey` / `s3SecretKey`: Credentials for the S3/MinIO server.
  - `s3ForcePathStyle`: Computed via `process.env.S3_FORCE_PATH_STYLE !== 'false'`.
    - **Why this matters:** MinIO uses path-style URLs (`http://127.0.0.1:9000/transferx-files/key`) rather than virtual-hosted subdomains (`http://transferx-files.127.0.0.1:9000/key`). Setting `forcePathStyle: true` makes local MinIO work cleanly while allowing `S3_FORCE_PATH_STYLE=false` for AWS S3 in production.

### `backend/src/config/s3.js`
- **`getS3Client()`:**
  - Uses a module-level `let s3Client = null` singleton so we reuse one HTTP connection pool instead of creating a new `S3Client` on every request.
  - Passes `endpoint`, `region`, `forcePathStyle`, and `credentials` from `env`.
- **`ensureBucketExists()`:**
  - Sends `HeadBucketCommand({ Bucket: env.s3Bucket })` to check whether the bucket already exists.
  - If S3/MinIO responds with HTTP `404`, `NotFound`, or `NoSuchBucket`, it automatically runs `CreateBucketCommand({ Bucket: env.s3Bucket })`.
  - Any other error (like wrong credentials or MinIO being offline) is re-thrown so startup/health checks don't silently swallow real connection failures.
- **`buildStorageKey(userId, sanitizedName)`:**
  - Generates `uploads/${userId}/${crypto.randomUUID()}-${sanitizedName}`.
  - **Why UUID + `userId` prefix:**
    1. Two users uploading `photo.png` (or the same user uploading `photo.png` twice) never overwrite each other in S3.
    2. Grouping keys under `uploads/<userId>/` keeps object storage cleanly organized by owner.

### `backend/src/utils/fileValidation.js`
- **`MAX_FILE_SIZE_BYTES`:** Set to `5 * 1024 * 1024 * 1024` (5 GiB / 5,368,709,120 bytes).
- **`sanitizeFilename(filename)`:**
  1. Calls `path.basename(String(filename || '')).trim()` to strip any directory traversal prefixes like `../../etc/passwd` or `C:\folder\`.
  2. Replaces any character outside `[a-zA-Z0-9._-]` with `_` via `replace(/[^a-zA-Z0-9._-]/g, '_')` so S3 keys and `Content-Disposition` headers stay safe.
  3. Truncates to `200` characters (`slice(0, 200)`).
- **`getFileCategory(mimeType)`:**
  - Maps MIME types into 6 clean UI/filter buckets: `'image'`, `'video'`, `'audio'`, `'archive'` (`zip`, `tar`, `rar`, `7z`, `gzip`), `'document'` (`pdf`, `text/*`, Word/Excel/PowerPoint), or `'other'`.
- **`isAllowedFileType(mimeType, filename)`:**
  1. Extracts the lowercase extension via `path.extname(filename).toLowerCase()` and rejects dangerous Windows/script executables in `BLOCKED_EXTENSIONS` (`.exe`, `.bat`, `.cmd`, `.msi`, `.scr`, `.vbs`, `.com`, `.pif`).
  2. Checks that `mimeType` is non-empty and matches either `ALLOWED_MIME_PREFIXES` (`image/`, `video/`, `audio/`, `text/`) or `ALLOWED_EXACT_MIMES` (PDF, archives, Office docs, JSON, XML, `application/octet-stream`).
- **`validateFileMetadata({ filename, mimeType, sizeBytes })`:**
  - Single entry point for Phase 3/5 upload controllers.
  - Validates sanitized filename is non-empty, `sizeBytes` is a finite number between `1` and `5 GB`, and `isAllowedFileType` passes.
  - Returns `{ valid: true, sanitizedName, category }` or `{ valid: false, error }`.

### `backend/src/models/File.js`
- **Schema Fields (`files` collection):**
  - `ownerId`: `ObjectId` referencing `User` (`required`, `index: true`).
  - `originalName`: User-facing filename (max 255 chars).
  - `mimeType`: Content-Type string.
  - `category`: Enum `['image', 'video', 'audio', 'document', 'archive', 'other']`.
  - `sizeBytes`: Number constrained between `1` and `MAX_FILE_SIZE_BYTES` (5 GB).
  - `storageKey`: `unique: true` S3 object key.
  - `compressed`: Sub-document `{ isCompressed, originalSizeBytes, originalStorageKey }` prepared for Phases 11–12 so compression can either overwrite the original key or preserve `originalStorageKey` when "Keep original" is selected.
  - `uploadStatus`: Enum `['pending', 'ready']`, defaulting to `'ready'`.
- **Compound Index:** `fileSchema.index({ ownerId: 1, createdAt: -1 })` makes "list my newest files" queries fast without scanning the whole collection.
- **`toPublicJSON()`:** Strips Mongoose internals (`__v`, `_id`) and returns `id` as a string alongside clean file metadata.

### `backend/tests/phase2.test.js`
- **Deep Logic:** Connects to MongoDB (`transferx_test` or `MONGODB_URI`), cleans the `files` collection before and after running, and verifies:
  1. `sanitizeFilename` strips `../../secret/` and special characters (`my_video__1_.mp4`), and `getFileCategory` classifies image, video, archive, and document MIME types.
  2. `validateFileMetadata` accepts valid 100 MB MP4 files, rejects files `> 5 GB`, rejects `0`-byte files, and blocks `.exe` files even when disguised as `application/octet-stream`.
  3. `getS3Client()` initializes, `buildStorageKey()` produces unique keys prefixed with `uploads/<userId>/`, and `File.create()` + `toPublicJSON()` persist and serialize properly.

---

## 3. Verification Summary
- `npm --prefix backend test` — **4/4 tests passed** across 2 suites (`Phase 1 Auth & Session API` + `Phase 2 S3 Config, File Model & Validation`).
- `npm --prefix frontend run build` — **Succeeded** (`vite build`).
