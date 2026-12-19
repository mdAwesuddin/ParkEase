# Parqorbit Phase 10 – Docker & Container Deployment

## Container Definitions

### Backend (`backend/Dockerfile` + `backend/.dockerignore`)
- **3-stage build (`node:22-alpine`):**
  1. `builder`: installs all dependencies, runs `npx prisma generate`, compiles TypeScript (`npm run build`).
  2. `deps`: installs production dependencies only (`npm ci --omit=dev`) and generates Prisma Client.
  3. `runner`: minimal Alpine image with `openssl` and `dumb-init`, copies only `node_modules`, `dist`, `prisma`, and `package.json`, runs as non-root `USER node`, binds `0.0.0.0:4000`, exposes `HEALTHCHECK` against `/health/live`, and launches via `ENTRYPOINT ["dumb-init", "--"] CMD ["node", "dist/server.js"]` for proper PID-1 SIGTERM handling.
- Zero `.env` or secret files are copied into image layers (`.dockerignore` excludes `.env`, `.env.*`, tests, local uploads, and private storage).

### Frontend (`frontend/Dockerfile` + `frontend/nginx.conf` + `frontend/.dockerignore`)
- **2-stage build:**
  1. `builder` (`node:22-alpine`): injects public `VITE_*` build args and runs `npm run build` (`tsc -b && vite build`).
  2. `runner` (`nginxinc/nginx-unprivileged:1.27-alpine`): serves static `dist/` on port `8080` as non-root `nginx` user with zero Vite dev server in production.
- `frontend/nginx.conf` configures:
  - SPA client-side routing (`try_files $uri $uri/ /index.html`).
  - Immutable 1-year caching for content-hashed `/assets/*`, `no-cache, no-store` for `/index.html`.
  - Security headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, `server_tokens off`).
  - Reverse proxy blocks for `/api/`, `/socket.io/` (WebSocket upgrade), `/sitemap.xml` (`-> /api/v1/seo/sitemap.xml`), and `/healthz`.

## Compose Stacks
- **Local Development (`docker-compose.yml`):** PostGIS 16-3.7 (`127.0.0.1:5433`), Redis 7 Alpine (`127.0.0.1:6379` with password auth), and Mailpit (`127.0.0.1:1025` / `8025`). Developers run the full stack locally with zero cloud dependency.
- **Production-Style Local Verification (`docker-compose.prod.yml`):** Multi-service stack (`postgres`, `redis`, `backend`, `frontend`) on a private bridge network with resource limits, healthchecks, `restart: always`, and no Mailpit.

## Verification Commands
```powershell
docker compose config --quiet
docker compose up -d postgres redis mailpit
docker build -t parqorbit-backend:local ./backend
docker build -t parqorbit-frontend:local ./frontend
```
