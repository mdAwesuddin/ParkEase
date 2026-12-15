# AI Security & Guardrails

## Defense-in-Depth Architecture

Implemented primarily in `backend/src/modules/ai/ai.guardrails.ts` (`AIGuardrailService`, `AIRequestValidator`):

1. **Prompt Injection Protection:**
   - Screens untrusted inputs for instruction-override, system-prompt exfiltration, environment-variable probing, SQL/code execution, and RBAC bypass attempts.
   - Blocks detected prompt injections before invoking any external model provider.
   - Frames all untrusted user text, conversation history, and owner draft descriptions inside `<UNTRUSTED_*_DATA>` boundary tags with stripped control fences.

2. **PII Redaction & Secret Protection:**
   - Redacts email addresses, phone numbers, and vehicle license plates before dispatching prompts to external AI providers.
   - Scrubs Razorpay keys, Gemini/OpenAI keys, JWTs, PostgreSQL URIs, and all loaded server secrets from outbound prompts and inbound completions.
   - `backend/src/utils/logger.ts` explicitly redacts `apiKey`, `aiApiKey`, `AI_API_KEY`, secrets, and OTPs.
   - `AI_API_KEY` is never persisted in PostgreSQL and never returned in `/api/v1/health`, `/api/v1/ai/status`, `/api/v1/admin/ai-settings`, or `/api/v1/admin/ai-usage`.

3. **Zero-Trust Structured Output Validation:**
   - All structured LLM outputs are parsed and strictly validated with Zod (`llmSearchIntentOutputSchema`, `llmListingWriterOutputSchema`, `llmInsightSummaryOutputSchema`, `llmAnomalyRankOutputSchema`).
   - Malformed JSON or schema mismatches are rejected and handled via deterministic fallback.
   - No generated SQL or code is ever executed; no model-generated database IDs are trusted.

4. **Authorization & Non-Autonomy:**
   - Booking lookups in `AIAssistantService` strictly verify caller ownership.
   - Owner analytics and listing writer require `Role.OWNER`.
   - Admin insights, usage, settings, and anomaly scans require `Role.ADMIN`.
   - AI never confirms bookings, initiates refunds/payments, changes prices automatically, approves owners, or suspends accounts.
