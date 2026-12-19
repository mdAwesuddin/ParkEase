# Parqorbit Phase 10 – Security & Reliability Incident Response Procedure

## Severity Classification
- **SEV-1 (Critical):** Complete service outage, database corruption, active security/credential compromise, unauthorized PII exposure, or duplicate/lost payment captures. Target acknowledgment: **15 minutes**.
- **SEV-2 (High):** Degraded core flow (OTP email failures, Redis outage, webhook backlog, elevated 5xx). Target acknowledgment: **30 minutes**.
- **SEV-3 (Medium):** Non-core degradation (AI provider timeout with deterministic fallback active, isolated listing/UI bug). Target acknowledgment: **4 hours**.

## Incident Lifecycle Steps
1. **Detect & Triage:** Alert fires via CloudWatch SNS (`ops-alerts`) or Admin Risk/Reconciliation dashboard. Assign Incident Commander (IC).
2. **Contain & Stabilize:**
   - **Bad release:** Execute `docs/phase-10/rollback-runbook.md`.
   - **Credential / secret leak:** Immediately rotate compromised secret in AWS Secrets Manager (`JWT_*`, `OTP_HASH_SECRET`, `QR_TOKEN_SECRET`, `RAZORPAY_*`, `AI_API_KEY`, `MAIL_PASSWORD`) and force ECS rollout; revoke affected user refresh tokens in `refresh_tokens`.
   - **Abuse / brute-force:** Tighten rate limits, block offending IPs via AWS WAF, or suspend compromised accounts via Admin portal (automatically terminates active Socket.IO sessions via `disconnectUserSockets`).
   - **Payment webhook / gateway anomaly:** Keep `PaymentWebhookEvent` inbox intact, pause automated settlements (`RAZORPAY_ROUTE_ENABLED=false`), and run manual reconciliation via Admin Reconciliation dashboard once gateway recovers.
3. **Investigate:** Query CloudWatch Logs by `requestId`, inspect `AdminAuditLog` and `PaymentAuditLog`, and preserve evidence snapshots before mutating state.
4. **Communicate:** Notify affected customers/owners honestly via verified email channel without speculating or exposing security internals. Engage legal counsel if personal data breach notifications (e.g., CERT-In / DPDP Act) apply.
5. **Postmortem:** Within 48 hours of resolution, document timeline, root cause, customer/financial impact, and concrete preventive action items (tests, alarms, runbook updates).
