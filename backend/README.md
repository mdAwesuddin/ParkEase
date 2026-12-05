# ParkEase Backend — Phase 2

Modular Express + TypeScript + PostgreSQL/PostGIS + Prisma backend providing passwordless 6-digit Email OTP authentication, multi-role RBAC (`CUSTOMER`, `OWNER`, `ADMIN`), rotating HttpOnly refresh token sessions, and Nodemailer + Mailpit email delivery.

## Quick Start (Docker Compose)

1. Start PostgreSQL (PostGIS `16-3.7`) and Mailpit (`v1.34.1`) from the repository root:
   ```bash
   docker compose up -d
   ```
2. Configure environment variables:
   ```bash
   cd backend
   cp .env.example .env
   ```
3. Install dependencies, run migrations, and seed the pre-provisioned dev admin:
   ```bash
   npm install
   npx prisma migrate deploy
   npx prisma db seed
   ```
4. Start the development server:
   ```bash
   npm run dev
   ```
   - API: `http://localhost:4000/api/v1`
   - Mailpit Web Inbox: `http://localhost:8025`

## Native Setup (Without Docker)

See [docs/phase-2/local-setup.md](../docs/phase-2/local-setup.md) for Ubuntu/Debian and macOS installation commands for PostgreSQL 16 + PostGIS and Mailpit.

## Scripts

- `npm run dev` — Start development server with `tsx watch`
- `npm run typecheck` — Run strict TypeScript check (`tsc --noEmit`)
- `npm run build` — Compile production JavaScript to `dist/`
- `npm test` — Run Vitest unit + Supertest integration suite against `TEST_DATABASE_URL`
- `npm run prisma:migrate:deploy` — Apply versioned Prisma migrations
- `npm run prisma:seed` — Idempotently seed the pre-provisioned admin account
