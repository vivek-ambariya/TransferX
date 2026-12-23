# TransferX

**TransferX** is an all-in-one file transfer, media compression, and secure sharing platform built with Node.js, Express, MongoDB, Redis/BullMQ, S3-compatible object storage, Socket.IO, and React.

## Core Capabilities

- **User Authentication & Sessions** — Registration, login, Bcrypt password hashing, short-lived Access JWTs, rotating HttpOnly Refresh Tokens with reuse detection, profile management, and active session revocation.
- **Large File Uploads (up to 5 GB)** — Direct browser-to-S3/MinIO multipart uploads (10 MB chunks) with resumability across network interruptions and automatic cleanup of stale upload sessions.
- **Cross-Device Transfer** — QR code + 6-digit PIN device pairing to transfer files between mobile devices and laptops without logging in on the paired device.
- **Image & Video Compression** — Asynchronous BullMQ workers powered by **Sharp** (JPG, JPEG, PNG, WebP) and **FFmpeg** (480p, 720p, 1080p, Original) with live progress via Socket.IO.
- **Public Sharing & Tracking** — Unlisted single- and multi-file share links with optional password protection, expiry dates, max download limits, revocation, QR codes, and download logs.

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| **Frontend** | React (Vite), React Router, Tailwind CSS, Lucide Icons |
| **Backend** | Node.js (ESM), Express.js, Zod, Helmet, Rate Limiting |
| **Database** | MongoDB + Mongoose |
| **Cache & Queue** | Redis + BullMQ |
| **Object Storage** | S3-compatible SDK (MinIO for local dev; AWS S3 / Cloudflare R2 for prod) |
| **Media Processing** | Sharp (images), FFmpeg (videos) |
| **Realtime** | Socket.IO + Redis Emitter |

---

## Project Structure

```text
TransferX/
├── backend/
│   ├── src/
│   │   ├── config/         # Environment, MongoDB, Redis config
│   │   ├── controllers/    # Route handlers
│   │   ├── middleware/     # Auth, rate limiting, error handling
│   │   ├── models/         # Mongoose schemas (User, Session, ...)
│   │   ├── routes/         # Express API routes
│   │   ├── utils/          # JWT & error helpers
│   │   ├── app.js          # Express app factory
│   │   └── server.js       # HTTP server entrypoint
│   └── tests/              # Node test runner integration tests
├── frontend/
│   └── src/
│       ├── components/     # ProtectedRoute & shared UI
│       ├── context/        # AuthContext
│       ├── lib/            # API client with auto token refresh
│       └── pages/          # Login, Register, Dashboard
├── docker-compose.yml      # MongoDB, Redis, MinIO (+ bucket init)
├── .env.example
└── package.json
```

---

## Getting Started

### Prerequisites

- Node.js 20+
- Docker & Docker Compose (for MongoDB, Redis, and MinIO)
- FFmpeg (for video compression in Phase 5)

### 1. Environment Setup

```bash
cp .env.example .env
```

### 2. Install Dependencies

```bash
npm --prefix backend install
npm --prefix frontend install
```

### 3. Start Infrastructure Services

```bash
npm run infra:up
```

This starts MongoDB (`27017`), Redis (`6379`), and MinIO (`9000` API / `9001` Console).

### 4. Run Development Servers

```bash
# Terminal 1 — Express API (http://localhost:5000)
npm run dev:backend

# Terminal 2 — React Vite UI (http://localhost:5173)
npm run dev:frontend
```

### 5. Run Tests & Build

```bash
npm run test:backend
npm run build:frontend
```

---

## Phase 1 API Endpoints

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Public | API health check |
| `POST` | `/api/auth/register` | Public | Register a new user |
| `POST` | `/api/auth/login` | Public | Sign in and issue tokens |
| `POST` | `/api/auth/refresh` | Cookie | Rotate refresh token & issue new access token |
| `POST` | `/api/auth/logout` | Cookie | Revoke current session & clear cookie |
| `POST` | `/api/auth/logout-all` | Bearer | Revoke all active sessions |
| `GET` | `/api/auth/me` | Bearer | Get authenticated user profile |
| `PATCH` | `/api/auth/profile` | Bearer | Update user profile |
| `PATCH` | `/api/auth/password` | Bearer | Change password & revoke other sessions |
| `GET` | `/api/auth/sessions` | Bearer | List active sessions |
| `DELETE` | `/api/auth/sessions/:sessionId` | Bearer | Revoke a specific session |

---

## Development Roadmap (15 Phases)

- [x] **Phase 1** — Project setup, Docker infra, JWT/session authentication, and initial React dashboard
- [ ] **Phase 2** — S3/MinIO client setup, `File` Mongoose schema, and file type/size validation
- [ ] **Phase 3** — Single-file upload, signed download URLs, file listing, and deletion (with ownership checks)
- [ ] **Phase 4** — React File Dashboard UI (drag-and-drop upload, file list, download, delete, storage usage)
- [ ] **Phase 5** — Multipart upload backend (`UploadSession` model, initiate, sign parts, complete, abort)
- [ ] **Phase 6** — Resumable 5 GB upload UI (10 MB chunks, concurrency, progress, pause/cancel, fingerprint resume)
- [ ] **Phase 7** — Incomplete upload cleanup (24h TTL + scheduled job calling `AbortMultipartUpload`)
- [ ] **Phase 8** — Public share links backend (`ShareLink` & `DownloadLog` models, password, expiry, max downloads, revocation)
- [ ] **Phase 9** — Public share UI & multi-file bundles (share modal, QR code, `/s/:token` page, ZIP download, download history)
- [ ] **Phase 10** — Background job queue setup (BullMQ + Redis + `ProcessingJob` model + worker process)
- [ ] **Phase 11** — Image compression worker (Sharp: JPG/JPEG/PNG/WebP, quality/format, overwrite vs keep original)
- [ ] **Phase 12** — Video compression worker (FFmpeg: 480p/720p/1080p/Original, overwrite vs keep original, cleanup)
- [ ] **Phase 13** — Real-time updates (Socket.IO + Redis emitter for live compression & transfer progress)
- [ ] **Phase 14** — Cross-device transfer (QR code + 6-digit PIN pairing, scoped guest upload/download)
- [ ] **Phase 15** — End-to-end testing, security hardening, production Dockerfiles, and deployment guide
