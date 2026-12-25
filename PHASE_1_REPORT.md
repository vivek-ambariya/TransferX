# TransferX — Phase 1 Deep Technical Report

This document explains **every file created in Phase 1**, the exact logic inside each file, and how the frontend, backend, database, and token lifecycle fit together.

---

## 1. End-to-End Architecture & Request Flow

```text
Browser (React on :5173)
  │
  │  fetch('/api/...')  ──► Vite Dev Proxy ──► Express API (:5001)
  │                                               ├── Helmet + CORS (credentials: true)
  │  Access JWT in JS memory                      ├── Rate Limiter (/register, /login)
  │  Refresh JWT in HttpOnly Cookie               ├── requireAuth (verifies Access JWT)
  │                                               └── authController
  │                                                     ├── MongoDB (users, sessions)
  │                                                     └── Redis (cache / Phase 5 queues)
```

### Why Two Tokens (Access JWT + Refresh JWT)?
1. **Access JWT** lives **only in JavaScript memory** (`let accessToken` in `frontend/src/lib/api.js`), never in `localStorage`. It expires quickly (`15m`) and is sent via `Authorization: Bearer <token>`. If an XSS script reads `localStorage`, it gets nothing.
2. **Refresh JWT** lives in an **`HttpOnly` cookie** scoped to `path: '/api/auth'`. JavaScript cannot read it (`document.cookie` cannot see it), and the browser only sends it on `/api/auth/*` calls.
3. **Database-backed Sessions (`sessions` collection):** Because pure JWTs cannot be "logged out" before they expire, every login/register creates a `Session` document in MongoDB storing a **SHA-256 hash** of the refresh token. Logging out or revoking a device sets `revokedAt` on that `Session` row, immediately blocking future token refreshes.

---

## 2. Root & Infrastructure Files

### `package.json`
- **Purpose:** Convenience scripts for the whole monorepo without needing to `cd` into subfolders.
- **Logic:** Uses `npm --prefix backend` and `npm --prefix frontend` to run dev servers (`dev:backend`, `dev:frontend`), tests (`test:backend`), frontend builds (`build:frontend`), and Docker Compose (`infra:up`, `infra:down`).

### `docker-compose.yml`
- **Purpose:** Runs the three stateful infrastructure services locally:
  - `mongo` (`mongo:7` on port `27017`) with persistent volume `mongo_data`.
  - `redis` (`redis:7-alpine` on port `6379`) with persistent volume `redis_data`.
  - `minio` (`minio/minio:latest` on API port `9000` and Web Console port `9001`) with persistent volume `minio_data`.
  - `minio-init` (`minio/mc:latest`): one-shot container that waits until MinIO is reachable, then runs `mc mb --ignore-existing` to ensure the default bucket (`transferx-files`) exists automatically on first boot.

### `.env.example` & `.gitignore`
- **`.env.example`:** Documents all required environment variables (`PORT`, `CLIENT_URL`, `MONGODB_URI`, `REDIS_URL`, `JWT_*`, and `S3_*` for Phase 2+).
- **`.gitignore`:** Excludes `node_modules/`, `.env`, `dist/`, logs, and OS artifacts so secrets and dependencies are never committed.

---

## 3. Backend (`backend/`)

### `backend/src/config/env.js`
- **Deep Logic:** Loads environment variables from both the monorepo root `.env` (`../../../.env`) and `backend/.env` (`../../.env`) using `dotenv.config`, then exports a single typed `env` object with safe development defaults (e.g., `port: Number(process.env.PORT || 5001)`). Centralizing this prevents scattered `process.env` lookups and ensures numeric values like `port` and `jwtRefreshExpiresDays` are parsed once.

### `backend/src/config/db.js`
- **Deep Logic:** Sets `mongoose.set('strictQuery', true)` so unknown query filters aren't silently ignored, then exports `connectDB()` and `disconnectDB()` wrapping `mongoose.connect(env.mongodbUri)`.

### `backend/src/config/redis.js`
- **Deep Logic:** Uses a singleton `redisClient` created lazily with `lazyConnect: true` and `maxRetriesPerRequest: 3`.
  - Attaches an `'error'` listener so an offline Redis server logs a clean message (suppressed when `env.nodeEnv === 'test'`) instead of crashing Node with an unhandled error event.
  - `connectRedis()` only calls `client.connect()` when `client.status === 'wait'`, making it safe to call multiple times.

### `backend/src/models/User.js`
- **Deep Logic:**
  - Schema fields: `name` (trimmed, 2–80 chars), `email` (unique, indexed, lowercased), `passwordHash` (`select: false`), `storageUsedBytes` (default `0`, min `0`).
  - `select: false` on `passwordHash` ensures normal `User.findById()` or `User.findOne()` queries **never** accidentally pull the password hash into memory unless explicitly requested with `.select('+passwordHash')` (used only in `login` and `changePassword`).
  - `comparePassword(plainPassword)`: delegates to `bcrypt.compare`.
  - `User.hashPassword(plainPassword)`: hashes with **bcrypt cost factor 12** (`bcrypt.hash(plainPassword, 12)`).
  - `toPublicJSON()`: returns a clean DTO (`id`, `name`, `email`, `storageUsedBytes`, `createdAt`, `updatedAt`) without Mongoose internals (`__v`, `_id`).

### `backend/src/models/Session.js`
- **Deep Logic:**
  - Tracks each authenticated device/browser session: `userId` (indexed ref to `User`), `tokenHash` (indexed SHA-256 hex digest of the active refresh token), `userAgent`, `ipAddress`, `lastActiveAt`, `expiresAt`, and `revokedAt`.
  - **TTL Index:** `sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 })` instructs MongoDB's background TTL monitor to automatically delete expired session documents when `expiresAt` passes, keeping the collection bounded without a cron job.
  - **Why hash the refresh token (`tokenHash`)?** If the database is ever leaked, attackers cannot use raw `tokenHash` values as refresh cookies.

### `backend/src/utils/jwt.js`
- **Deep Logic:**
  - `signAccessToken(payload)` / `verifyAccessToken(token)`: signs and verifies short-lived access tokens (`15m`) using `env.jwtAccessSecret`.
  - `signRefreshToken(payload)`: signs long-lived refresh tokens (`7d`) using `env.jwtRefreshSecret`, injecting `{ ...payload, jti: crypto.randomUUID() }`.
    - **Why `jti` is critical:** JWT `iat` (issued-at) has **1-second resolution**. Without a unique `jti`, two refresh tokens minted in the same second for the same `{ sub, sid }` would produce the exact same JWT string, breaking rotation uniqueness.
  - `hashToken(token)`: computes `crypto.createHash('sha256').update(token).digest('hex')` for storing/comparing refresh tokens in `Session`.

### `backend/src/middleware/auth.js`
- **Deep Logic (`requireAuth`):**
  1. Reads `req.headers.authorization` and checks for the `Bearer ` prefix.
  2. Extracts the token and verifies it with `verifyAccessToken(token)`.
  3. Queries `User.findById(decoded.sub)` to ensure the account still exists.
  4. Attaches `req.user` and `req.sessionId = decoded.sid || null` to `req` and calls `next()`.
  5. Any failure returns `401` immediately.

### `backend/src/middleware/rateLimiter.js`
- **Deep Logic:** Configures `express-rate-limit` on `/register` and `/login` (`15-minute` window, max `30` requests per IP in normal runs, `1000` when `NODE_ENV === 'test'`), returning standard `RateLimit-*` headers and a `429` JSON error on abuse.

### `backend/src/middleware/errorHandler.js`
- **Deep Logic:**
  - `notFoundHandler`: catches any unmatched route and returns `404` JSON.
  - `errorHandler`: catches errors passed via `next(err)`. Specifically translates MongoDB duplicate key errors (`err.code === 11000`) into `409 Conflict` with the offending field name, and returns `500` (with `stack` only in `development`) for unexpected errors.

### `backend/src/controllers/authController.js`
Contains all authentication and session business logic using plain `async/await` + `try/catch`:
- **`createSession(user, req, res)`:**
  1. Pre-generates a `mongoose.Types.ObjectId()` for `sessionId` so both tokens can embed `{ sub: userId, sid: sessionId }` before saving.
  2. Mints `accessToken` and `refreshToken`, hashes `refreshToken` with SHA-256, and inserts the `Session` document with `userAgent`, `ipAddress`, and `expiresAt`.
  3. Sets the `refreshToken` cookie with `httpOnly: true`, `sameSite: 'lax'`, `secure: env.nodeEnv === 'production'`, `path: '/api/auth'`.
- **`register`:** Validates `name` (min 2), `email` (contains `@`), `password` (min 8); checks for existing email (`409`); hashes password; creates user & session; returns `201`.
- **`login`:** Fetches user with `.select('+passwordHash')`; compares password (`401` on mismatch without revealing whether email or password was wrong); creates session; returns `200`.
- **`refresh` (Token Rotation + Reuse Detection):**
  1. Reads `req.cookies.refreshToken` (`401` if missing) and verifies signature (`verifyRefreshToken`).
  2. Loads `Session` by `decoded.sid`; rejects if missing, `revokedAt` is set, or `expiresAt <= now`.
  3. **Reuse Detection:** Compares `session.tokenHash !== hashToken(incomingToken)`. Because every refresh rotates the stored hash, a mismatch means an **old** refresh token was replayed (possible theft). It immediately revokes the entire session (`session.revokedAt = new Date()`), clears the cookie, and returns `401`.
  4. Otherwise mints a new `accessToken` + new `refreshToken`, updates `session.tokenHash` and `lastActiveAt`, sets the new cookie, and returns `200`.
- **`logout` / `logoutAll`:**
  - `logout`: decodes cookie if present, sets `revokedAt` on that specific `Session`, and clears the cookie.
  - `logoutAll`: sets `revokedAt` on all active sessions where `userId === req.user._id` and clears the cookie.
- **`getMe` / `updateProfile`:** Returns or updates `req.user.name`.
- **`changePassword`:** Loads `passwordHash`, verifies `currentPassword`, saves new Bcrypt hash, and **revokes all other active sessions** (`_id: { $ne: req.sessionId }`) while keeping the current device signed in.
- **`getSessions` / `revokeSession`:** Lists non-revoked, non-expired sessions for the user (flagging `isCurrent: req.sessionId === s._id.toString()`), and allows revoking a specific session by ID (verified with `userId: req.user._id` so users can only revoke their own sessions).

### `backend/src/routes/authRoutes.js`
- **Deep Logic:** Maps REST endpoints to `authController` handlers, applying `authRateLimiter` to `/register` and `/login`, and `requireAuth` to protected endpoints (`/logout-all`, `/me`, `/profile`, `/password`, `/sessions`, `/sessions/:sessionId`).

### `backend/src/app.js` & `backend/src/server.js`
- **`app.js`:** Exports `createApp()` separately from `server.js` so tests can mount the Express app on an ephemeral port without side effects. Configures `helmet()`, `cors({ origin: env.clientUrl, credentials: true })`, `morgan('dev')` (skipped in `test`), `express.json({ limit: '1mb' })`, `cookieParser()`, `/api/health`, `/api/auth`, `notFoundHandler`, and `errorHandler`.
- **`server.js`:** Connects MongoDB (`await connectDB()`), attempts Redis (`connectRedis()`, continuing with a warning if unavailable), and starts listening on `env.port`.

### `backend/tests/auth.test.js`
- **Deep Logic:** Uses Node's built-in `node:test` and `node:assert/strict` with `fetch` against a live ephemeral HTTP server (`server.listen(0, '127.0.0.1')`) connected to MongoDB. Tests the full lifecycle in sequence: register (`201`) -> duplicate email (`409`) -> login (`200`) -> `/me` (`200`) -> refresh rotation (`200`, verifying new cookie differs from old cookie) -> profile update (`200`) -> session listing (`2` sessions) -> password change (`200`, verifying other session revoked leaving `1` active) -> logout (`200`) -> post-logout refresh rejected (`401`).

---

## 4. Frontend (`frontend/`)

### `frontend/vite.config.js`
- **Deep Logic:** Configures `@vitejs/plugin-react` and `@tailwindcss/vite`, and proxies all `/api/*` requests from `:5173` to `http://localhost:5001`. Using a same-origin proxy in dev ensures cookies (`refreshToken`) work seamlessly without cross-origin cookie issues.

### `frontend/src/lib/api.js`
- **Deep Logic:**
  - Holds `accessToken` in module scope (in-memory only).
  - `refreshAccessToken()`: calls `POST /api/auth/refresh` with `credentials: 'include'`. If `200`, updates `accessToken` and returns `{ user, accessToken }`.
  - `apiRequest(path, options = {}, retry = true)`:
    1. Attaches `Authorization: Bearer <accessToken>` if present, and `Content-Type: application/json` for non-`FormData` bodies.
    2. Sends `fetch('/api' + path, { credentials: 'include' })`.
    3. **Transparent Token Refresh:** If the server responds `401` and `retry === true` (and it wasn't already `/auth/refresh`), it calls `refreshAccessToken()`. If a new token is returned, it retries the original request once with `retry = false`.
    4. Parses JSON and throws `new Error(data?.error || 'Request failed')` on non-2xx responses.

### `frontend/src/context/AuthContext.jsx`
- **Deep Logic:**
  - Provides `{ user, setUser, loading, login, register, logout, logoutAll }` via React Context.
  - **Silent Session Restore on Page Reload:** On mount (`useEffect`), calls `refreshAccessToken()`. Because the `HttpOnly` refresh cookie persists across page reloads, the user stays logged in without storing tokens in `localStorage`. `loading` stays `true` until this check finishes so `ProtectedRoute` doesn't flash `/login`.

### `frontend/src/components/ProtectedRoute.jsx`
- **Deep Logic:** Reads `{ user, loading }` from `useAuth()`. Shows a loading state while `loading` is `true`, redirects to `/login` (`<Navigate to="/login" replace />`) if `user` is `null`, or renders `children`.

### `frontend/src/pages/LoginPage.jsx` & `RegisterPage.jsx`
- **Deep Logic:** Controlled forms calling `login(email, password)` / `register(name, email, password)` from `useAuth()`, displaying server validation errors inline, disabling submit while in-flight, and navigating to `/dashboard` on success.

### `frontend/src/pages/DashboardPage.jsx`
- **Deep Logic:**
  - Renders the sidebar navigation (`Overview`, `Files & Uploads` [Phase 2], `Cross-Device QR` [Phase 6], `Compression` [Phase 5], `Share Links` [Phase 4], `Account & Sessions`).
  - **Overview tab:** Displays `formatBytes(user?.storageUsedBytes)` and phase status cards.
  - **Account & Sessions tab:**
    - Loads active sessions via `GET /api/auth/sessions` when opened.
    - **Profile form:** `PATCH /api/auth/profile` updates `user` in `AuthContext`.
    - **Password form:** `PATCH /api/auth/password` updates password and reloads `sessions` to reflect that other sessions were revoked.
    - **Sessions list:** Displays `userAgent`, `ipAddress`, `lastActiveAt`, a `Current` badge on `s.isCurrent`, per-session revoke (`DELETE /api/auth/sessions/:id`), and `Sign out all devices` (`logoutAll`).

### `frontend/src/App.jsx` & `frontend/src/main.jsx`
- **`App.jsx`:** Wraps the app in `<AuthProvider>` and `<BrowserRouter>`, routing `/login`, `/register`, `/dashboard` (inside `<ProtectedRoute>`), and `*` -> `/dashboard`.
- **`main.jsx`:** Mounts `<App />` into `#root` with `<StrictMode>` and imports `index.css` (`@import "tailwindcss";`).
