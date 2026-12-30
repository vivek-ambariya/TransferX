# TransferX — Phase 6 Deep Technical Report

**Phase 6** adds the **Resumable 5 GB Upload UI** in React: files > 10 MB automatically split into 10 MB chunks uploaded with 3 concurrent workers, smooth byte-level progress, Pause/Resume, Cancel, and file-fingerprint resume.

---

## 1. File-by-File Logic

### `frontend/src/lib/multipartUpload.js`
- **`getFileFingerprint(file)`:** Computes `${file.name}:${file.size}:${file.lastModified}` so re-selecting an interrupted file after a page reload resumes from the remaining chunks.
- **`uploadChunkToStorage(uploadUrl, chunkBlob, signal, onChunkProgress)`:**
  - Uploads a single `file.slice(start, end)` chunk directly to MinIO/S3 via `XMLHttpRequest`.
  - Connects `AbortSignal` so clicking Pause or Cancel immediately aborts in-flight XHR requests (`AbortError`).
  - Reads `xhr.getResponseHeader('etag')` on completion.
- **`uploadFileSmart(file, { onProgress, onSession, signal })`:**
  1. Files `<= 10 MB` use single-PUT `uploadSingleFile()`.
  2. Files `> 10 MB` call `POST /api/uploads/initiate` with `fingerprint`.
  3. Builds a queue of `pendingParts`, skipping any `partNumber` already in `session.uploadedParts` (and pre-filling `bytesByPart` for accurate resumed progress).
  4. Spawns up to `CONCURRENCY = 3` parallel `worker()` loops that pull parts from `pendingParts`, fetch signed URLs, upload chunks, report combined progress across all chunks, and record each `eTag` via `part-complete`.
  5. Calls `POST /api/uploads/:id/complete` when all parts finish.
- **`cancelMultipartUpload(sessionId)`:** Calls `DELETE /api/uploads/:sessionId`.

### `frontend/src/components/FilesPanel.jsx`
- Tracks per-upload `AbortController` instances in `controllersRef` (`useRef(new Map())`).
- **`handlePauseUpload(upload)`:** Aborts active chunk XHRs while keeping uploaded parts intact on MinIO and `UploadSession`.
- **`handleResumeUpload(upload)`:** Restarts `startUploadItem` for the paused `File` (skipping already-completed parts).
- **`handleCancelUpload(upload)`:** Aborts active XHRs, calls `cancelMultipartUpload(sessionId)` to clean up MinIO parts, and removes the item from the UI list.
- Displays a `Resumed (X/Y parts)` badge whenever `resumed === true`.
