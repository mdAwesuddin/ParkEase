# Parqorbit Phase 10 – Environment Separation Strategy

Parqorbit enforces strict four-tier environment isolation via `NODE_ENV` and `APP_ENV` validated at process startup in `backend/src/config/env.ts`.

## Environments Matrix

| Dimension | LOCAL (`APP_ENV=local`) | TEST (`APP_ENV=test`) | STAGING (`APP_ENV=staging`) | PRODUCTION (`APP_ENV=production`) |
| --- | --- | --- | --- | --- |
| `NODE_ENV` | `development` | `test` | `production` | `production` |
| Database | Local Docker PostGIS (`parkease_dev`) | Ephemeral local/CI PostGIS (`parkease_test`) | Dedicated Staging RDS | Dedicated Multi-AZ Prod RDS |
| Redis | Local Docker Redis (`parqorbit:local:`) | Local/CI Redis (`parqorbit:test:`) | Dedicated Staging ElastiCache (`parqorbit:staging:`) | Dedicated Multi-AZ Prod ElastiCache (`parqorbit:prod:`) |
| Storage | Local disk (`STORAGE_PROVIDER=local`) | Temp dirs (`STORAGE_PROVIDER=local`) | Separate Staging S3 buckets (`STORAGE_PROVIDER=s3`) | Separate Prod S3 buckets (`STORAGE_PROVIDER=s3`) |
| Email | Local Mailpit (`127.0.0.1:1025`) | InMemory / Mailpit | Production SMTP (SES/Postmark, sandbox/staging domain) | Production SMTP (SES/Postmark, verified SPF/DKIM/DMARC) |
| Razorpay | Disabled or Test Mode | Mocked / Test Mode | Test Mode (`rzp_test_`) ONLY | Live Mode (`rzp_live_`) ONLY after Stage A/B sign-off |
| Secrets | `.env` (gitignored) | Test harness defaults | AWS Secrets Manager (`parqorbit-staging/app-secrets`) | AWS Secrets Manager (`parqorbit-production/app-secrets`) |
| Template | `backend/.env.example` | CI workflow env | `backend/.env.staging.example` | `backend/.env.production.example` |

## Fail-Closed Startup Guardrails (`NODE_ENV=production`)
Verified by unit tests in `backend/tests/unit/production-readiness.unit.test.ts`:
1. `APP_ENV` must be `staging` or `production` (rejects `local` / `test`).
2. `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `OTP_HASH_SECRET`, and `QR_TOKEN_SECRET` must each be ≥32 chars, distinct from each other, and free of placeholder tokens (`dev-only`, `replace-with`, `changeme`, `example-secret`, `test-secret`).
3. `MAIL_HOST` cannot be `localhost`, `127.0.0.1`, `mailpit`, or port `1025`; `MAIL_FROM` cannot use `.local` or `.example`.
4. `FRONTEND_URL`, `BACKEND_URL`, `PUBLIC_SITE_URL`, and every origin in `CORS_ORIGIN` must be explicit `https://` non-localhost URLs (wildcards disallowed).
5. `STORAGE_PROVIDER` must be `s3` with distinct `S3_PUBLIC_BUCKET` and `S3_PRIVATE_BUCKET`.

## Frontend Build-Time Separation
Frontend variables live in `frontend/.env.example` (`VITE_API_BASE_URL`, `VITE_PUBLIC_SITE_URL`, `VITE_SUPPORT_EMAIL`). No backend secret or private API key is ever prefixed with `VITE_`. Development notices (e.g., Mailpit tips) are guarded strictly by `import.meta.env.DEV` and dead-code eliminated in production Vite builds.
