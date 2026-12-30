# TransferX — Phases 8 & 9 Deep Technical Report

**Phases 8 & 9** implement **Public File Sharing** — unlisted share URLs, optional password protection, expiry dates, maximum download limits, revocation, QR codes, download activity logs, and the zero-login `/s/:token` download & preview page.

---

## 1. Backend Logic (Phase 8)

### `backend/src/models/ShareLink.js` & `DownloadLog.js`
- **`ShareLink` (`sharelinks`):** Stores `ownerId`, `token` (12-char URL-safe random `base64url` token), `fileIds` (array of `File` refs), `passwordHash` (`select: false`), `expiresAt`, `maxDownloads`, `downloadCount`, and `isActive`.
- **`DownloadLog` (`downloadlogs`):** Records `shareLinkId`, `fileId`, `ipAddress`, `userAgent`, and `createdAt` (`downloadedAt`).

### `backend/src/controllers/shareController.js` & `shareRoutes.js`
- **Owner Endpoints (`requireAuth`):**
  - `createShareLink` (`POST /api/shares`): Verifies ownership and `uploadStatus: 'ready'` for all `fileIds`, hashes optional password with `bcrypt`, computes optional `expiresAt` and `maxDownloads`, and returns `{ shareLink }`.
  - `listShareLinks` (`GET /api/shares`): Lists owner's links populated with file names/sizes.
  - `toggleShareLink` (`PATCH /api/shares/:shareId/toggle`): Flips `isActive` to pause or re-enable a link.
  - `deleteShareLink` (`DELETE /api/shares/:shareId`): Deletes the `ShareLink` and its `DownloadLog`s.
  - `getShareLogs` (`GET /api/shares/:shareId/logs`): Returns the latest 50 download logs for a link.
- **Public Endpoints (rate-limited, no login required):**
  - `getPublicShare` (`GET /api/shares/public/:token`): Validates `isActive`, `expiresAt`, and `downloadCount < maxDownloads`. If password-protected and no valid `share_<token>` cookie is present, returns `{ requiresPassword: true, fileCount }` without leaking file names.
  - `unlockPublicShare` (`POST /api/shares/public/:token/unlock`): Compares password via `bcrypt.compare` and sets an `HttpOnly` JWT cookie (`share_<token>`, valid 1 hour, scoped to `/api/shares/public/${token}`).
  - `downloadPublicFile` (`GET /api/shares/public/:token/files/:fileId/download`): Checks availability & unlock cookie, atomically increments `downloadCount` (`$inc: { downloadCount: 1 }` with `$lt: maxDownloads` guard to prevent race conditions), writes a `DownloadLog`, and returns a pre-signed MinIO/S3 URL (`inline` when `?mode=preview`).

---

## 2. Frontend Logic (Phase 9)

### `frontend/src/lib/sharesApi.js`
- Wraps authenticated owner calls (`apiRequest`) and unauthenticated public calls (`fetch` with `credentials: 'include'` so unlock cookies are sent automatically).

### `frontend/src/components/ShareModal.jsx`
- Opened via the **Share** (`Share2`) button on any file in `FilesPanel`.
- Lets users configure optional password, expiry (`Never`, `1h`, `24h`, `7d`), and max downloads, then displays the `/s/:token` URL with **Copy** and a scannable `QRCodeSVG`.

### `frontend/src/components/ShareLinksPanel.jsx`
- Mounted in the **Share Links** dashboard tab: lists all links, active/expired/disabled badges, copy link, download count, download history viewer, toggle, and revoke.

### `frontend/src/pages/PublicSharePage.jsx`
- Mounted at `/s/:token` in `App.jsx`: handles password unlock, inline **Preview** (`PreviewModal`), and mobile-safe **Download** (`window.location.assign`).

### `backend/tests/phase8_shares.test.js`
- Tests creating a password-protected link with `maxDownloads: 1`, confirming locked view hides filenames, rejecting wrong password (`401`), unlocking with cookie, downloading file bytes from MinIO, blocking the 2nd download (`410`), inspecting logs, and revoking the link.
