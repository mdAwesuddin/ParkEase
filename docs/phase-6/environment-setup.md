# Parqorbit Phase 6 – Environment Setup & Configuration

## Phase 6 Environment Variables (`backend/.env`)

All Phase 6 variables have safe development defaults in `backend/src/config/env.ts` and placeholders in `backend/.env.example`:

```env
# Private document storage (NEVER mounted on express.static)
PRIVATE_UPLOAD_DIR=./private-uploads
MAX_PRIVATE_DOCUMENT_BYTES=10485760

# Configurable owner verification required categories (comma-separated, optional)
OWNER_REQUIRED_DOCUMENT_CATEGORIES=IDENTITY_PROOF,BUSINESS_ADDRESS_PROOF

# Reviews & ratings configuration
REVIEW_REQUIRE_MODERATION=false
REVIEW_EDIT_WINDOW_HOURS=168

# Advisory rules-based risk monitoring thresholds (never auto-bans)
RISK_CANCELLATION_THRESHOLD=5
RISK_FAILED_PAYMENT_THRESHOLD=5
RISK_REPORT_THRESHOLD=3
RISK_DISPUTE_THRESHOLD=3
RISK_EXPIRED_HOLD_THRESHOLD=5
```

## Database Setup & Migrations

1. Ensure PostgreSQL + PostGIS and Mailpit containers are running:
   ```bash
   docker compose up -d
   ```
2. Generate Prisma client and deploy all migrations (including Phase 6 migrations) to development and test databases:
   ```bash
   cd backend
   npx prisma generate
   npx prisma migrate deploy
   DATABASE_URL="postgresql://parkease:parkease_dev_password@localhost:5432/parkease_test?schema=public" npx prisma migrate deploy
   ```
3. Seed initial admin user and parking amenities (if starting from a clean database):
   ```bash
   npm run prisma:seed
   ```

## Running Locally

- **Backend:**
  ```bash
  cd backend
  npm run build && node dist/server.js
  # or development watch mode: npm run dev
  ```
- **Frontend:**
  ```bash
  cd frontend
  npm run dev -- --host 0.0.0.0 --port 5173
  ```
- **Mailpit Web UI (OTP & Operational Emails):** `http://localhost:8025`
- **Hidden Admin Login Route:** `/admin/login` (default seeded admin email: `admin@parkease.local`)
