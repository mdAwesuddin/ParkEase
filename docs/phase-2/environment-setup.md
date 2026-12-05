# ParkEase Phase 2 — Environment & Local Infrastructure Setup

---

## 1. Local Infrastructure via Docker Compose (Recommended)

The root `docker-compose.yml` provisions both local dependencies with all ports bound strictly to `127.0.0.1` (localhost):

| Service | Image | Ports (Localhost-Bound) | Persistence / Health |
| :--- | :--- | :--- | :--- |
| `postgres` | `postgis/postgis:16-3.7` | `127.0.0.1:5432:5432` | Named volume `parkease_pgdata`; `pg_isready` healthcheck |
| `mailpit` | `axllent/mailpit:v1.34.1` | SMTP `127.0.0.1:1025:1025`, Web UI `127.0.0.1:8025:8025` | Local email trap; zero external email credentials needed |

### Start Infrastructure
```bash
# From repository root (parking-management-platform/)
docker compose up -d
docker compose ps
```

### Verify PostGIS & Create Isolated Test Database
```bash
docker exec parkease-postgres psql -U parkease -d parkease_dev -c "SELECT version(), PostGIS_Version();"
docker exec parkease-postgres psql -U parkease -d postgres -c "CREATE DATABASE parkease_test OWNER parkease;"
```

---

## 2. Environment Variables Reference

Actual `.env` files are strictly git-ignored and **must never be committed**. Copy from `.env.example` for local development.

### Backend (`backend/.env.example`)
| Variable | Example (Dev) | Purpose |
| :--- | :--- | :--- |
| `NODE_ENV` | `development` | Controls cookie `Secure` flag and logging (`development` \| `test` \| `production`) |
| `PORT` | `4000` | Express server port |
| `FRONTEND_URL` | `http://localhost:5173` | Frontend canonical origin |
| `BACKEND_URL` | `http://localhost:4000` | Backend canonical origin |
| `CORS_ORIGIN` | `http://localhost:5173` | Comma-separated CORS & CSRF origin allowlist |
| `POSTGRES_USER` | `parkease` | Docker Compose PostgreSQL user |
| `POSTGRES_PASSWORD` | `parkease_dev_password` | Docker Compose PostgreSQL password (dev only) |
| `POSTGRES_DB` | `parkease_dev` | Docker Compose default database name |
| `DATABASE_URL` | `postgresql://parkease:...@localhost:5432/parkease_dev?schema=public` | Primary Prisma PostgreSQL connection URL |
| `TEST_DATABASE_URL` | `postgresql://parkease:...@localhost:5432/parkease_test?schema=public` | Isolated database URL used by Vitest integration tests |
| `JWT_ACCESS_SECRET` | `>=32-char random hex` | HS256 signing secret for access JWTs |
| `JWT_ACCESS_EXPIRES_IN` | `15m` | Short-lived access JWT TTL |
| `JWT_REFRESH_SECRET` | `>=32-char random hex` | Dedicated HMAC-SHA256 key for hashing refresh tokens |
| `JWT_REFRESH_EXPIRES_IN` | `7d` | Long-lived refresh session TTL |
| `OTP_HASH_SECRET` | `>=32-char random hex` | Dedicated HMAC-SHA256 key for hashing 6-digit OTPs |
| `OTP_LENGTH` | `6` | OTP digit length |
| `OTP_EXPIRY_MINUTES` | `10` | OTP validity duration |
| `OTP_MAX_ATTEMPTS` | `5` | Incorrect attempt lockout threshold |
| `OTP_RESEND_COOLDOWN_SECONDS` | `60` | Minimum wait between OTP requests |
| `RATE_LIMIT_WINDOW_MS` | `900000` | Rate limiter window (15 minutes) |
| `RATE_LIMIT_OTP_IP_MAX` | `20` | Max OTP requests per IP per window |
| `RATE_LIMIT_OTP_EMAIL_MAX` | `10` | Max OTP requests per normalized email per window |
| `MAIL_HOST` | `localhost` | SMTP host (`localhost` for Mailpit) |
| `MAIL_PORT` | `1025` | SMTP port (`1025` for Mailpit) |
| `MAIL_SECURE` | `false` | TLS flag (`true` for port 465 in production SMTP) |
| `MAIL_USER` | *(empty in dev)* | Optional SMTP username |
| `MAIL_PASSWORD` | *(empty in dev)* | Optional SMTP password |
| `MAIL_FROM` | `ParkEase <noreply@parkease.local>` | Sender header |
| `MAILPIT_WEB_URL` | `http://localhost:8025` | Local Mailpit Web Inbox URL |
| `SEED_ADMIN_EMAIL` | `admin@parkease.local` | Pre-provisioned dev `ADMIN` account email |

### Frontend (`frontend/.env.example`)
| Variable | Example (Dev) | Purpose |
| :--- | :--- | :--- |
| `VITE_API_BASE_URL` | `/api/v1` | Uses Vite dev proxy (`/api -> http://127.0.0.1:4000`) for clean same-origin cookies; override with full API URL in deployed builds |

---

## 3. Mailpit Local Email Testing Workflow

1. Ensure Mailpit is running (`docker compose ps` shows `parkease-mailpit` healthy).
2. Request an OTP from `/user/login`, `/owner/login`, or `/admin/login`.
3. Open **http://localhost:8025** in your browser.
4. Click the received **ParkEase verification code** email (rendered in both HTML and plain text) and read the 6-digit OTP.
5. Enter the 6-digit code in ParkEase to verify and establish your session.

---

## 4. Prisma Migrations & Development Seeding

```bash
cd backend
cp .env.example .env
npm install
npx prisma generate
npx prisma migrate deploy
npx prisma db seed

# Apply migration to isolated test DB
DATABASE_URL="postgresql://parkease:parkease_dev_password@localhost:5432/parkease_test?schema=public" npx prisma migrate deploy
```

---

## 5. Native Local Setup (Without Docker)

### PostgreSQL 16 + PostGIS
- **Ubuntu / Debian:**
  ```bash
  sudo apt-get update && sudo apt-get install -y postgresql-16 postgresql-16-postgis-3
  sudo -u postgres psql -c "CREATE USER parkease WITH PASSWORD 'parkease_dev_password' CREATEDB;"
  sudo -u postgres psql -c "CREATE DATABASE parkease_dev OWNER parkease;"
  sudo -u postgres psql -c "CREATE DATABASE parkease_test OWNER parkease;"
  ```
- **macOS (Homebrew):**
  ```bash
  brew install postgresql@16 postgis
  brew services start postgresql@16
  createuser -s parkease
  createdb -O parkease parkease_dev
  createdb -O parkease parkease_test
  ```

### Mailpit (Native)
- **macOS:** `brew install mailpit && mailpit`
- **Linux / Windows:** Download the official release binary from https://mailpit.axllent.org/docs/install/ and run `mailpit` (listens on SMTP `:1025` and Web UI `:8025`).
