# Contributing to TransferX

**Everyone is welcome to contribute to TransferX!** Whether you want to fix a bug, improve the UI, optimize media compression, add a new cloud storage adapter, or improve documentation, we appreciate your help.

---

## How to Contribute

1. **Fork the repository** on GitHub and clone your fork:
   ```bash
   git clone https://github.com/<your-username>/TransferX.git
   cd TransferX
   ```
2. **Create a new branch** from `main` (never commit directly to `main`):
   ```bash
   git checkout -b feat/your-feature-name   # or fix/your-bug-fix
   ```
3. **Set up your local environment:**
   ```bash
   cp .env.example .env
   npm run infra:up
   npm --prefix backend install
   npm --prefix frontend install
   ```
4. **Make your changes** and test them locally (`dev:backend`, `dev:worker`, `dev:frontend`).
5. **Run all tests and production build** before pushing:
   ```bash
   npm run test:backend
   npm run build:frontend
   ```
6. **Commit and push** to your fork, then **open a Pull Request** targeting `main`.

---

## Contributor Rules

1. **Pull Requests Only:** All changes must go through a Pull Request against `main` with a clear description of *what* changed and *why*.
2. **Keep PRs Focused:** Submit one feature, fix, or docs improvement per Pull Request so reviews stay fast and clean.
3. **Code Style & Simplicity:**
   - Use **JavaScript ESM** (`import` / `export`) across both `backend/` and `frontend/`.
   - Keep code readable, modular, and well-commented with short purpose comments above functions/components.
   - Follow the existing `.cb` design system tokens (`var(--cb-*)`) for any UI changes so all 4 palettes and light/dark modes stay consistent.
4. **Security & Privacy:**
   - **Never commit** `.env` files, API keys, JWT secrets, database dumps, or personal credentials.
   - Never expose S3 credentials or `passwordHash` in API responses or logs.
   - Validate ownership and permissions on all protected backend routes.
5. **Tests Must Pass:** Do not break existing features. `npm run test:backend` and `npm run build:frontend` must pass before your PR can be merged.
6. **Be Respectful:** Keep discussions constructive, welcoming, and respectful in Issues and Pull Requests.

---

## Great Areas to Contribute

- **Multi-Provider Cloud Storage:** Adapters for Cloudflare R2, Backblaze B2, or Oracle Cloud Object Storage.
- **Peer-to-Peer / WebRTC Transfer:** Direct local-network file transfer without cloud round-trips.
- **Compression Improvements:** Better presets, batch queue controls, or audio/archive optimization.
- **UI/UX & Accessibility:** Keyboard shortcuts, drag-and-drop polish, mobile responsiveness.
- **Tests & Docs:** Additional edge-case tests, guides, or bug reports.
