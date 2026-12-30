# TransferX — Phase 4 Deep Technical Report

**Phase 4** builds the **React File Dashboard UI** (`FilesPanel`), connecting drag-and-drop uploads, live progress bars, search/category filters, inline preview, downloads, and storage stats to the Phase 3 API.

---

## 1. File-by-File Logic

### `frontend/src/lib/filesApi.js`
- **`fetchFiles({ category, search })`:** Builds `URLSearchParams` and calls `GET /api/files`.
- **`uploadSingleFile(file, onProgress)`:**
  1. Calls `POST /api/files/presign-upload` with `{ filename, mimeType, sizeBytes }`.
  2. Uses `XMLHttpRequest` (`PUT` to `uploadUrl`) instead of `fetch()` because `xhr.upload.onprogress` provides real-time byte progress (`0–100%`).
  3. Calls `POST /api/files/:id/confirm` once the `PUT` finishes and returns the ready `File`.
- **`getFileDownloadUrl(fileId, mode = 'download')`:** Requests a signed download or `?mode=preview` URL.
- **`deleteUserFile(fileId)`:** Calls `DELETE /api/files/:fileId`.

### `frontend/src/components/FilesPanel.jsx`
- **Drag-and-Drop Zone:** Handles `onDragOver`, `onDragLeave`, `onDrop`, and click-to-browse (`<input type="file" multiple />`).
- **Upload Queue:** Tracks each selected file's `{ id, name, size, progress, status }` and updates progress bars in real time, then triggers `loadFiles()` and `onStorageChange()`.
- **Search & Category Filters:** Filters by `all`, `image`, `video`, `audio`, `document`, `archive`, or `other`, plus live filename search.
- **File Actions:**
  - **Preview (`Eye`):** Shown when `isPreviewable(file.mimeType)` is true; opens `PreviewModal`.
  - **Share (`Share2`):** Opens `ShareModal` (added in Phase 9).
  - **Download (`Download`):** Fetches a signed URL and calls `window.location.assign(data.downloadUrl)` (mobile-safe, avoids pop-up blockers).
  - **Delete (`Trash2`):** Deletes from MinIO + MongoDB and updates storage stats.

### `frontend/src/components/PreviewModal.jsx`
- **`isPreviewable(mimeType)`:** Returns `true` for `image/*`, `video/*`, `audio/*`, `application/pdf`, and `text/*`.
- **`PreviewModal`:** Renders `<img>`, `<video controls autoPlay playsInline>` (streams via HTTP Range requests from MinIO/S3), `<audio controls>`, or `<iframe>` depending on MIME type, with an optional **Download** button.

### `frontend/src/pages/DashboardPage.jsx`
- **`refreshStats()`:** Fetches `/api/auth/me`, `/api/files`, and `/api/shares` in parallel so **Storage Used**, **Uploaded Files**, and **Active Share Links** stay synchronized whenever files or links change.
