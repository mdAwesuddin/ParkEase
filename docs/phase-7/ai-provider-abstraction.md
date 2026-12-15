# AI Provider Abstraction

## Design Goals

Parqorbit decouples all business features from any specific AI vendor via `AIProvider` and `AIProviderRegistry` in `backend/src/modules/ai/ai.provider.ts`.

## Supported Providers

1. **Google Gemini (`GeminiAIProvider`, `AI_PROVIDER=gemini`)**
   - Uses official Google Gemini REST API (`POST /v1beta/models/{model}:generateContent`).
   - Authenticates server-side via `x-goog-api-key` header (never sent to frontend).
   - Enforces structured JSON responses via `generationConfig.responseMimeType = "application/json"`.
   - Extracts real token counts from `usageMetadata`.

2. **OpenAI (`OpenAIAIProvider`, `AI_PROVIDER=openai`)**
   - Uses official OpenAI Chat Completions REST API (`POST https://api.openai.com/v1/chat/completions`).
   - Authenticates server-side via `Authorization: Bearer <AI_API_KEY>`.
   - Requests JSON mode via `response_format: { type: "json_object" }` and validates strictly via Zod.
   - Extracts real token counts from `usage`.

3. **OpenAI-Compatible Endpoints (`AI_PROVIDER=openai_compatible`)**
   - Reuses `OpenAIAIProvider` with custom validated `AI_BASE_URL` (supporting Ollama, vLLM, OpenRouter, Groq, etc.).

4. **Disabled Provider (`DisabledAIProvider`, `AI_PROVIDER=disabled` or `AI_ENABLED=false`)**
   - Default safe provider requiring zero external API credentials.

## Reliability Controls

- **Timeouts:** Every provider request is guarded by `AbortController` using `AI_REQUEST_TIMEOUT_MS` (default 15,000 ms).
- **Transient Retries:** Retries HTTP `429`, `500`, `502`, `503`, `504` and transient transport errors up to `AI_MAX_RETRIES` with linear backoff.
- **Model Tiering:** Simple structured tasks (NL search parsing, listing writer, owner summary, anomaly ranking) request `getLightweightModel()` (`AI_LIGHTWEIGHT_MODEL`), reserving `AI_MODEL` for richer conversational tasks.
- **Test Isolation:** Automated unit and integration tests inject `FakeAIProvider` (`backend/tests/fakeAIProvider.ts`), cleanly separated from live provider verification.
