# Personalization & Privacy

## Permitted First-Party Signals

When enabled globally (`AI_PERSONALIZATION_ENABLED=true`) and at the account level (`CustomerAIPreference.personalizationEnabled=true`), recommendations may incorporate only first-party Parqorbit signals:

- Customer-saved preferences (`preferredVehicleType`, `preferredCategory`, `preferredAmenities`, `preferredCity`, `maxHourlyBudgetPaise`).
- Sanitized recent search queries (capped at 10 entries, PII-redacted before storage).
- Non-cancelled first-party booking patterns created after the user's last `clearedAt` timestamp.

## Privacy Safeguards

- **Transparency:** Every recommendation response includes `personalization: { active, reason, historicalBookingCount }` displayed directly in `/search`.
- **Opt-Out & Controls:** Customers can toggle personalization on/off via `PATCH /api/v1/ai/preferences` (or the inline checkbox on `/search`) and clear all stored preferences and search history via `DELETE /api/v1/ai/preferences`.
- **Cold Start:** Users with no history or saved preferences receive transparent deterministic ranking without fabricated personalized claims.
- **No Sensitive Inference:** Parqorbit never infers protected/sensitive personal attributes and redacts emails, phone numbers, and vehicle license plates before dispatching prompts to external AI providers.
