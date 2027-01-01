# Contributing to TransferX

Thank you for your interest in contributing to **TransferX**!

## Development Setup

1. **Fork & Clone** the repository:
   ```bash
   git clone https://github.com/vivek-ambariya/TransferX.git
   cd TransferX
   ```
2. **Environment & Dependencies:**
   ```bash
   cp .env.example .env
   npm --prefix backend install
   npm --prefix frontend install
   ```
3. **Start Local Infrastructure** (MongoDB, Redis, MinIO):
   ```bash
   npm run infra:up
   ```
4. **Run Dev Processes:**
   ```bash
   npm run dev:backend
   npm run dev:worker
   npm run dev:frontend
   ```

## Coding Guidelines

- **JavaScript ESM** (`import` / `export`) across both `backend/` and `frontend/`.
- Keep functions small, clear, and documented with concise purpose comments.
- Never commit `.env` files, credentials, or local storage dumps.

## Before Opening a Pull Request

Ensure all backend integration tests and the frontend production build pass:

```bash
npm run test:backend
npm run build:frontend
```
