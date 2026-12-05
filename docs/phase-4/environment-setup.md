# Parqorbit – Phase 4 Environment Setup & Local Verification

## 1. Local Infrastructure

Start PostgreSQL 16 + PostGIS 3.7 and Mailpit SMTP/Web UI:
```bash
docker compose up -d
```

## 2. Phase 4 Environment Variables (`backend/.env`)

All new Phase 4 variables have safe local defaults in `backend/.env.example`:
- `BOOKING_HOLD_TTL_MINUTES=15` — Upfront payment reservation hold duration
- `BOOKING_CHECKIN_EARLY_MINUTES=30` — Minutes before `startTime` when check-in opens
- `BOOKING_MAX_DURATION_HOURS=168` — Maximum booking length (7 days)
- `BOOKING_HOLD_SWEEP_INTERVAL_MS=60000` — Periodic background hold expiration interval
- `QR_TOKEN_SECRET` — Optional >=32-char HMAC/AES key for QR tokens (defaults to `OTP_HASH_SECRET`)
- `RATE_LIMIT_BOOKING_VERIFY_MAX=60` — Verification/check-in rate limit per window
- `MAIL_FROM="Parqorbit <noreply@parqorbit.local>"`

## 3. Database Migration Commands

```bash
cd backend
npx prisma validate
npx prisma generate
npx prisma migrate deploy
npm run prisma:seed
```

For the test database (`parkease_test`):
```bash
DATABASE_URL="postgresql://parkease:parkease_dev_password@localhost:5432/parkease_test?schema=public" npx prisma migrate deploy
```

## 4. Running Locally & Verifying

```bash
# Backend
cd backend
npm run typecheck && npm run lint && npm test && npm run build
npm start

# Frontend
cd frontend
npx tsc -p tsconfig.app.json --noEmit && npm run lint && npm test && npm run build
npm run dev
```

Mailpit Web UI for inspecting Parqorbit OTP & booking emails: `http://localhost:8025`.
