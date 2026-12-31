# TransferX Deployment Guide

This guide covers deploying **TransferX** for **\$0/month** using free-tier cloud services or self-hosting with Docker Compose.

---

## Option A: Free Cloud Stack (\$0/month Forever)

| Component | Recommended Free Provider | Free Limits |
| --- | --- | --- |
| **Database** | [MongoDB Atlas (M0)](https://www.mongodb.com/atlas) | 512 MB storage (metadata only) |
| **Redis** | [Upstash Redis](https://upstash.com/) | 256 MB / 500k commands/month |
| **Object Storage** | [Backblaze B2](https://www.backblaze.com/cloud-storage) or [Cloudflare R2](https://www.cloudflare.com/developer-platform/r2/) | 10 GB free storage |
| **Backend API** | [Render](https://render.com/) or [Koyeb](https://www.koyeb.com/) | Free Web Service (750 hrs/mo) |
| **Frontend** | [Vercel](https://vercel.com/) or [Cloudflare Pages](https://pages.cloudflare.com/) | Free static hosting |

### 1. Database & Redis
1. Create a free **MongoDB Atlas M0** cluster, allow network access (`0.0.0.0/0` for cloud hosts), and copy your `MONGODB_URI`.
2. Create a free **Upstash Redis** database and copy the `rediss://...` `REDIS_URL`.

### 2. S3-Compatible Object Storage & CORS
1. Create a private bucket (`transferx-files`) in **Backblaze B2** or **Cloudflare R2**.
2. Create an API key pair (`S3_ACCESS_KEY`, `S3_SECRET_KEY`) and note your `S3_ENDPOINT` and `S3_REGION`.
3. **Important — Configure Bucket CORS** so browsers can upload directly via pre-signed URLs and read `ETag` headers for multipart resume:
   ```json
   [
     {
       "AllowedOrigins": ["https://your-frontend-domain.com"],
       "AllowedMethods": ["GET", "PUT", "POST", "HEAD"],
       "AllowedHeaders": ["*"],
       "ExposeHeaders": ["ETag"],
       "MaxAgeSeconds": 3600
     }
   ]
   ```

### 3. Generate Strong Production Secrets
In `NODE_ENV=production`, TransferX's `validateProductionEnv()` blocks startup if JWT secrets are shorter than 32 characters or use dev placeholders. Generate two random secrets:

```bash
openssl rand -hex 32
openssl rand -hex 32
```

### 4. Deploy Backend (`backend/`)
- **Root Directory:** `backend`
- **Build Command:** `npm install`
- **Start Command:** `npm start`
- **Environment Variables:**
  ```env
  NODE_ENV=production
  PORT=5001
  CLIENT_URL=https://your-frontend-domain.com
  MONGODB_URI=mongodb+srv://...
  REDIS_URL=rediss://...
  JWT_ACCESS_SECRET=<64-char-secret-1>
  JWT_REFRESH_SECRET=<64-char-secret-2>
  S3_ENDPOINT=https://<your-s3-endpoint>
  S3_REGION=us-east-1
  S3_BUCKET=transferx-files
  S3_ACCESS_KEY=<access-key>
  S3_SECRET_KEY=<secret-key>
  S3_FORCE_PATH_STYLE=false
  ```

### 5. Deploy Frontend (`frontend/`)
- **Root Directory:** `frontend`
- **Build Command:** `npm run build`
- **Output Directory:** `dist`
- **Proxy / Rewrites:** Configure `/api/*` and `/socket.io/*` rewrites to your deployed backend URL (or use Nginx via `frontend/Dockerfile`).

---

## Option B: Self-Hosted Docker Compose (Oracle Cloud Always Free / VPS)

If you want **zero cold starts** and **full FFmpeg video compression** (24 GB RAM / 4 ARM cores free on Oracle Cloud Always Free):

1. Clone the repository on your server and create `.env` with strong `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` values.
2. Start the entire stack (MongoDB, Redis, MinIO, API, BullMQ Worker, and Nginx Frontend):
   ```bash
   docker compose -f docker-compose.prod.yml up -d --build
   ```
3. Verify health:
   ```bash
   curl http://localhost/api/health
   ```
   Expected response: `{"status":"ok","service":"transferx-api","mongo":"connected","redis":"connected"}`.
