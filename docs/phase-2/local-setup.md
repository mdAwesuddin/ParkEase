# ParkEase Phase 2 — Local Setup Guide (Docker & Native)

## Option A: Recommended — Docker Compose (PostgreSQL + PostGIS + Mailpit)

### Prerequisites
- Node.js `>= 20` (tested on `v22.x`)
- Docker Desktop / Docker Engine with `docker compose`

### 1. Start PostgreSQL (PostGIS 16-3.7) and Mailpit (v1.34.1)
From the repository root (`parking-management-platform/`):

```bash
cp backend/.env.example backend/.env
docker compose up -d
```

Ports bound strictly to `127.0.0.1` (localhost):
- **PostgreSQL + PostGIS:** `127.0.0.1:5432`
- **Mailpit SMTP:** `127.0.0.1:1025`
- **Mailpit Web Inbox:** `http://localhost:8025`

### 2. Run Migrations, Seed, and Start Backend

```bash
cd backend
npm install
npx prisma migrate deploy
npx prisma db seed
npm run dev
```

### 3. Start Frontend

```bash
cd frontend
cp .env.example .env
npm install
npm run dev
```

---

## Option B: Native Local Installation (Without Docker)

### PostgreSQL 16 + PostGIS
- **Ubuntu / Debian:**
  ```bash
  sudo apt-get update
  sudo apt-get install -y postgresql-16 postgresql-16-postgis-3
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

### Mailpit
- **macOS (Homebrew):** `brew install mailpit && mailpit`
- **Linux:** Follow official binary release instructions at https://mailpit.axllent.org/docs/install/
- Mailpit listens on SMTP `localhost:1025` and serves its web inbox at `http://localhost:8025`.

---

## Running Automated Tests

```bash
cd backend
npm test
```

Tests run against `TEST_DATABASE_URL` (`parkease_test`) with clean table isolation between test suites and zero external paid APIs.
