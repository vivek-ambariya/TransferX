# TransferX

**TransferX** is an all-in-one file transfer, media compression, and secure sharing platform built with Node.js, Express, MongoDB, Redis/BullMQ, S3-compatible object storage, Socket.IO, and React.

## Core Capabilities

- **User Authentication & Sessions** — Registration, login, Bcrypt password hashing, short-lived Access JWTs, rotating HttpOnly Refresh Tokens with reuse detection, profile management, and active session revocation.
- **Resumable Large File Uploads (up to 10 GB/file)** — Direct browser-to-S3/MinIO uploads (single-PUT ≤ 10 MB, 10 MB chunked multipart uploads with 3 concurrent workers > 10 MB), pause/resume, file-fingerprint recovery, and automatic cleanup of expired uploads.
- **Storage Quota & 24h Auto-Retention** — Configurable per-user storage quota (`50 GB` default) with a live storage bar and automatic 24-hour file cleanup.
- **Cross-Device Transfer** — QR code + 6-digit PIN device pairing (`/pair`) to send and receive files between phones and laptops without logging in on the paired device.
- **Image, Video & PDF Compression** — Asynchronous BullMQ workers powered by **Sharp** (JPG, JPEG, PNG, WebP), **FFmpeg** (`480p` / `720p` / `1080p` / `Original` MP4/WebM), and **pdf-lib** (PDFs) with **Fastest Download** vs **Best Quality** presets and live Socket.IO progress.
- **Public Sharing & Inline Preview** — Unlisted `/s/:token` share links with optional password protection, expiry dates, max download limits, revocation, QR codes, download logs, and in-browser **Preview** before downloading.

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| **Frontend** | React (Vite), React Router, Tailwind CSS, Lucide Icons, QRCode.react, Socket.IO Client |
| **Backend** | Node.js (ESM), Express.js, Helmet, Rate Limiting |
| **Database** | MongoDB + Mongoose |
| **Cache & Queue** | Redis + BullMQ |
| **Object Storage** | S3-compatible SDK (MinIO for local dev; Backblaze B2 / Cloudflare R2 / AWS S3 for prod) |
| **Media & Docs** | Sharp (images), FFmpeg (`ffmpeg-static` for videos), `pdf-lib` (PDFs) |
| **Realtime** | Socket.IO + Redis Pub/Sub |

---

## Project Structure

```text
TransferX/
├── backend/
│   ├── src/
│   │   ├── config/         # Environment, MongoDB, Redis, S3/MinIO config
│   │   ├── controllers/    # Auth, Files, Multipart, Shares, Jobs, Transfers
│   │   ├── jobs/           # 24h upload & file retention cleanup scheduler
│   │   ├── middleware/     # JWT auth, rate limiters, error handler
│   │   ├── models/         # User, Session, File, UploadSession, ShareLink, DownloadLog, ProcessingJob, DeviceTransfer
│   │   ├── queues/         # BullMQ media-compression queue
│   │   ├── realtime/       # Socket.IO server & Redis Pub/Sub publisher
│   │   ├── routes/         # Express API routes
│   │   ├── utils/          # JWT & file/quota validation helpers
│   │   ├── workers/        # BullMQ worker + Sharp, FFmpeg, pdf-lib processors
│   │   ├── app.js          # Express app factory
│   │   └── server.js       # HTTP + Socket.IO server entrypoint
│   ├── tests/              # Node test runner integration tests (15 tests / 13 suites)
│   └── Dockerfile
├── frontend/
│   ├── src/
│   │   ├── components/     # FilesPanel, PreviewModal, ShareModal, ShareLinksPanel, CompressModal, CompressionPanel, CrossDevicePanel
│   │   ├── context/        # AuthContext
│   │   ├── lib/            # API, files, multipart, shares, jobs, transfers, socket clients
│   │   └── pages/          # Login, Register, Dashboard, PublicSharePage, PairDevicePage
│   ├── nginx.conf
│   └── Dockerfile
├── docker-compose.yml      # Local dev (MongoDB, Redis, MinIO)
├── docker-compose.prod.yml # Full-stack production compose
├── DEPLOYMENT.md           # Free-tier & self-hosted deployment guide
└── package.json
```

---

## Getting Started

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

### 4. Run Development Servers

```bash
# Terminal 1 — Express API + Socket.IO (http://localhost:5001)
npm run dev:backend

# Terminal 2 — BullMQ Compression Worker (Sharp, FFmpeg, pdf-lib)
npm run dev:worker

# Terminal 3 — React Vite UI (http://localhost:5173)
npm run dev:frontend
```

### 5. Run Tests & Build

```bash
npm run test:backend
npm run build:frontend
```

---

## API Overview

| Group | Base Path | Highlights |
| --- | --- | --- |
| **Health** | `/api/health` | MongoDB & Redis readiness status |
| **Auth** | `/api/auth` | Register, login, rotating refresh cookie, logout/logout-all, profile, password, sessions |
| **Files** | `/api/files` | Presigned upload/confirm, list/search/filter, signed download/preview, delete |
| **Multipart** | `/api/uploads` | Initiate/resume by fingerprint, sign part URLs, record ETags, complete, abort |
| **Shares** | `/api/shares` | Create, toggle, revoke, download logs, public `/public/:token` view/unlock/download |
| **Jobs** | `/api/jobs` | List/get jobs, queue image (`Sharp`), video (`FFmpeg`), and PDF (`pdf-lib`) compression |
| **Transfers** | `/api/transfers` | Create QR/PIN session, guest `/pair`, scoped guest upload/download |

---

## Deployment

See [DEPLOYMENT.md](DEPLOYMENT.md) for **\$0 free-tier** cloud deployment (MongoDB Atlas M0, Upstash Redis, Backblaze B2 / Cloudflare R2, Render, Vercel/Cloudflare Pages) and full-stack Docker Compose instructions.
