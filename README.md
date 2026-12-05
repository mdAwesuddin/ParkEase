# Parqorbit – Parking Marketplace & Reservation Platform

**Parqorbit** (rebranded from ParkEase in Phase 4) is a full-stack parking marketplace connecting drivers searching for verified urban parking with property owners managing parking capacity, reservations, and gate operations.

## Technology Stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS, Shadcn UI, Radix UI, Redux Toolkit, RTK Query, React Router, Leaflet + OpenStreetMap, `qrcode`, `html5-qrcode`, `socket.io-client`
- **Backend:** Node.js, Express.js, TypeScript, Socket.IO, Zod, JWT + Refresh Token Rotation, HttpOnly Cookies, CSRF Protection, Helmet, Rate Limiting, Multer, Nodemailer + Mailpit
- **Database:** PostgreSQL 16 + PostGIS 3.7 + Prisma ORM

## Implemented Phases

- **Phase 1:** Responsive marketplace landing page, design system, and authentication entry screens.
- **Phase 2:** Backend foundation, Email OTP authentication (Customer, Owner, and unlinked Admin portals), multi-role accounts, JWT + refresh token rotation, RBAC, and Docker Compose (PostgreSQL/PostGIS + Mailpit).
- **Phase 3:** Owner parking listing management (6-step wizard, coordinates + entrance pin, image uploads with magic-byte validation, vehicle capacities, pricing, structured amenities, overnight operating hours), PostGIS spatial discovery (`/search`, `/parking/:id`), and Admin listing moderation with approval history.
- **Phase 4:** Full **Parqorbit** rebranding, real-time availability engine with PostgreSQL `FOR UPDATE` row-level concurrency protection, centralized integer-paise INR pricing engine, owner payment policies (`UPFRONT`, `AFTER_PARKING`, `BOTH`), temporary reservation holds + automatic expiration sweeper, idempotent booking creation, single-use cryptographic QR entry passes, owner QR scanner / manual reference verification, check-in/check-out parking sessions with grace-period & overtime calculation, Customer/Owner/Admin booking dashboards, Parqorbit email notifications, and authenticated Socket.IO real-time updates.

## Quick Start

```bash
# 1. Start PostgreSQL + PostGIS and Mailpit
docker compose up -d

# 2. Backend setup, migrations & seed
cd backend
cp .env.example .env
npm install
npx prisma generate
npx prisma migrate deploy
npm run prisma:seed
npm run build && npm start

# 3. Frontend dev server
cd ../frontend
npm install
npm run dev
```

- Frontend: `http://localhost:5173`
- Backend API: `http://localhost:4000/api/v1/health`
- Mailpit Email Testing UI: `http://localhost:8025`

## Documentation

- `docs/phase-2/` — Authentication, security, and local setup architecture
- `docs/phase-3/` — Parking listings, PostGIS discovery, and moderation
- `docs/phase-4/` — Complete Phase 4 booking engine, availability/concurrency, pricing engine, payment policies, holds, QR access, parking sessions, API specification, security, testing, and known limitations
