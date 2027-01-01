# TransferX

**TransferX** is an all-in-one large file transfer, media compression, cross-device QR/PIN sharing, and document preview platform built with Node.js, Express, MongoDB, Redis/BullMQ, S3-compatible object storage, Socket.IO, and React.

> **Current Version (v1.0 — Local & Same-Wi-Fi Mode):**  
> This release is configured to run **locally** using Docker (`MongoDB`, `Redis`, `MinIO`) with **50 GB per-user quota** and **24-hour auto-cleanup**. Devices on the **same Wi-Fi** can upload, compress, preview, share via `/s/:token` links, and transfer files using QR codes or 6-digit PINs without any cloud billing or credit card required.

## Core Capabilities

- **User Authentication & Sessions** — Registration, login, Bcrypt password hashing, short-lived Access JWTs, rotating HttpOnly Refresh Tokens with reuse detection, profile management, and active session revocation.
- **Resumable Large File Uploads (up to 10 GB/file)** — Direct browser-to-S3/MinIO uploads (single-PUT ≤ 10 MB, 10 MB chunked multipart uploads with 3 concurrent workers > 10 MB), pause/resume, file-fingerprint recovery, and automatic cleanup of expired uploads.
- **Storage Quota & 24h Auto-Retention** — Configurable per-user storage quota (`50 GB` local default) with a live storage gauge and automatic 24-hour file cleanup.
- **Cross-Device QR & 6-Digit PIN Transfer** — Pair phones and laptops (`/pair`) without logging in on the paired device. Automatically detects your LAN IP on `localhost` so QR codes and share links work over the same Wi-Fi.
- **Image, HEIC, Video & PDF Compression** — Asynchronous BullMQ workers powered by **Sharp** + **heic-convert** (JPG, JPEG, PNG, WebP, HEIC/HEIF), **FFmpeg** (`480p` / `720p` / `1080p` / `Original` MP4/WebM), and **pdf-lib** (PDFs) with **Fastest Download** vs **Best Quality** presets, live progress bar, and compression reduction stats.
  > **Real Compression Highlights:** `283 MB` screen recording → **`8.3 MB`** · `1.98 GB` movie video → **`490 MB`** · `190 MB` video → **`7 MB`**
- **Public Sharing & Rich Inline Preview** — Unlisted `/s/:token` share links with optional password protection, expiry dates, max download limits, revocation, reopenable QR codes, download logs, and in-browser **Preview** for Images, Videos, Audio, PDFs, Text, **PPTX** (`pptx-preview`), and **DOCX** (`docx-preview`).
- **Modern Glass/Mesh UI** — Corbel-inspired responsive dashboard with an expandable sidebar, sliding pill tabs, light/dark theme toggle, and 4 color palettes (`Monochrome`, `Pastel`, `Ocean`, `Sage`).

---

## Screenshots

### Workspace Overview (Light Monochrome & Dark Pastel)
| Light Mode (Monochrome) | Dark Mode (Pastel) |
| --- | --- |
| ![Workspace Overview Light](docs/screenshots/overview-light.jpg) | ![Workspace Overview Pastel Dark](docs/screenshots/overview-pastel-dark.jpg) |

### Files, Cross-Device QR/PIN, Compression & Appearance
| Files & Uploads | Media Compression Queue |
| --- | --- |
| ![Files & Uploads](docs/screenshots/files-uploads.jpg) | ![Media Compression](docs/screenshots/compression-dark.jpg) |

| Cross-Device QR & PIN (Light) | Cross-Device QR & PIN (Dark) |
| --- | --- |
| ![Cross-Device Light](docs/screenshots/cross-device-light.jpg) | ![Cross-Device Dark](docs/screenshots/cross-device-dark.jpg) |

| Account, Palettes & Active Sessions |
| --- |
| ![Account & Appearance](docs/screenshots/account-appearance.jpg) |

| Live Video Compression Progress | Compression Savings (94%–96% Reduced) |
| --- | --- |
| ![Compression Progress](docs/screenshots/compression-progress.jpg) | ![Compression Results](docs/screenshots/compression-results.jpg) |

### Demo Walkthrough

[![TransferX Demo Preview](docs/screenshots/demo-preview.gif)](docs/screenshots/demo.webm)

> **282 MB video compressed into 8.3 MB using TransferX — which you are watching right now.**  
> Click the preview above to [watch or download the full 2-minute recording (`demo.webm`)](docs/screenshots/demo.webm).

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| **Frontend** | React (Vite), React Router, Tailwind CSS v4, Motion (`motion/react`), Lucide Icons, `qrcode.react`, `pptx-preview`, `docx-preview`, Socket.IO Client |
| **Backend** | Node.js (ESM), Express.js, Helmet, Morgan, Rate Limiting |
| **Database** | MongoDB + Mongoose |
| **Cache & Queue** | Redis + BullMQ |
| **Object Storage** | S3-compatible SDK (MinIO for local dev; Cloudflare R2 / Backblaze B2 / AWS S3 for prod) |
| **Media & Docs** | Sharp + `heic-convert` (images/HEIC), FFmpeg (`ffmpeg-static` for videos), `pdf-lib` (PDFs) |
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
│   │   ├── workers/        # BullMQ worker + Sharp/HEIC, FFmpeg, pdf-lib processors
│   │   ├── app.js          # Express app factory
│   │   └── server.js       # HTTP + Socket.IO server entrypoint
│   ├── tests/              # Node test runner integration tests (15 tests / 13 suites)
│   └── Dockerfile
├── frontend/
│   ├── src/
│   │   ├── components/     # CorbelUI, FilesPanel, PreviewModal, ShareModal, ShareLinksPanel, CompressModal, CompressionPanel, CrossDevicePanel
│   │   ├── context/        # AuthContext, ThemeContext
│   │   ├── lib/            # API (+ LAN origin helper), files, multipart, shares, jobs, transfers, socket clients
│   │   └── pages/          # Login, Register, Dashboard, PublicSharePage, PairDevicePage
│   ├── nginx.conf
│   └── Dockerfile
├── docker-compose.yml      # Local dev (MongoDB, Redis, MinIO)
├── docker-compose.prod.yml # Full-stack production compose
├── DEPLOYMENT.md           # Free-tier & self-hosted deployment guide
├── CONTRIBUTING.md         # Contributor setup & PR guidelines
├── LICENSE                 # GNU AGPL-3.0 License
└── package.json
```

---

## Complete Installation Guide (Step-by-Step)

Follow these steps to run **TransferX** on your computer from scratch.

### Prerequisites

Install these tools before starting:

- **[Node.js](https://nodejs.org/) v18+** (includes `npm`)
- **[Docker Desktop](https://www.docker.com/products/docker-desktop/)** (runs MongoDB, Redis, and MinIO locally — no manual database installation needed)
- **[Git](https://git-scm.com/)**

---

### Step 1: Clone the Repository

```bash
git clone https://github.com/vivek-ambariya/TransferX.git
cd TransferX
```

### Step 2: Configure Environment Variables

Copy the example environment file:

```bash
cp .env.example .env
```

The default `.env` works out of the box for local development (`PORT=5001`, MongoDB on `27017`, Redis on `6379`, MinIO on `9000`, `50 GB` user quota, `24h` auto-cleanup).  
*(For security, update `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` in `.env` with your own 32+ character random strings.)*

### Step 3: Start Docker Infrastructure (MongoDB, Redis, MinIO)

Make sure **Docker Desktop** is open and running, then run:

```bash
npm run infra:up
```

This starts:
- **MongoDB** (`127.0.0.1:27017`)
- **Redis** (`127.0.0.1:6379`)
- **MinIO S3 Storage** (`127.0.0.1:9000`, Console UI at `http://127.0.0.1:9001`)

To stop Docker services later: `npm run infra:down`

### Step 4: Install Backend & Frontend Dependencies

```bash
npm --prefix backend install
npm --prefix frontend install
```

### Step 5: Start the Application (3 Terminals)

Open **3 terminal tabs/windows** inside the `TransferX` folder:

```bash
# Terminal 1 — Express API & Socket.IO (http://localhost:5001)
npm run dev:backend
```

```bash
# Terminal 2 — BullMQ Compression Worker (Sharp, FFmpeg, pdf-lib)
npm run dev:worker
```

```bash
# Terminal 3 — React Vite Frontend (http://localhost:5173)
npm run dev:frontend
```

### Step 6: Open TransferX & Create Your First Account

1. Open **`http://localhost:5173`** in your browser.
2. Click **Create one** on the login screen to register your account.
3. Verify the API & databases are healthy anytime at **`http://localhost:5001/api/health`** (`mongo: "connected"`, `redis: "connected"`).

### Step 7: Use on Phone & Other Devices (Same Wi-Fi)

1. Keep your laptop and phone on the **same Wi-Fi network**.
2. TransferX automatically detects your laptop's LAN IP (e.g. `http://192.168.1.134:5173`) for QR codes and `/s/:token` share links.
3. Ensure `S3_PUBLIC_ENDPOINT` in `.env` points to your host LAN IP (e.g. `http://192.168.1.134:9000`) and include `http://<YOUR_LAPTOP_LAN_IP>:5173` in `CLIENT_URL` when uploading/downloading from other devices on the network.

### Step 8: Run Tests & Production Build (Optional)

```bash
npm run test:backend
npm run build:frontend
```

---

## API Overview

| Group | Base Path | Highlights |
| --- | --- | --- |
| **Health** | `/api/health` | MongoDB, Redis readiness & active `lanIp` for same-Wi-Fi sharing |
| **Auth** | `/api/auth` | Register, login, rotating refresh cookie, logout/logout-all, profile, password, sessions |
| **Files** | `/api/files` | Presigned upload/confirm, list/search/filter, signed download/preview, delete |
| **Multipart** | `/api/uploads` | Initiate/resume by fingerprint, sign part URLs, record ETags, complete, abort |
| **Shares** | `/api/shares` | Create, toggle, revoke, download logs, public `/public/:token` view/unlock/download |
| **Jobs** | `/api/jobs` | List/get jobs, queue image/HEIC (`Sharp`), video (`FFmpeg`), and PDF (`pdf-lib`) compression |
| **Transfers** | `/api/transfers` | Create QR/PIN session, guest `/pair`, scoped guest upload/download |

---

## Future Cloud Deployment

Cloud deployment (Backblaze B2 / Cloudflare R2 / Oracle Cloud / Render / Vercel) is postponed for a future release. When ready to deploy publicly, see [DEPLOYMENT.md](DEPLOYMENT.md) for free-tier and full-stack Docker Compose instructions.

---

## Contributing

**Contributions from everyone are welcome!**  
Fork the repo, create a feature/fix branch from `main`, run `npm run test:backend` and `npm run build:frontend`, and open a Pull Request.

Please read [CONTRIBUTING.md](CONTRIBUTING.md) for contributor rules, coding guidelines, and ideas for what to build next.

---

## License

This project is licensed under the [GNU AGPL-3.0 License](LICENSE).
