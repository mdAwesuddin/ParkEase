# Parqorbit AI Parking Assistant

## Route & UI

- **Frontend Route:** `/parking-assistant` (`ParkingAssistantPage` -> `ParkingAssistant`, `AssistantConversation`, `SuggestedQuestions`).
- **Backend Endpoints:** `POST /api/v1/ai/assistant/message`, `GET/DELETE /api/v1/ai/assistant/conversations[/:id]`, `POST /api/v1/ai/assistant/messages/:messageId/flag`, `POST /api/v1/ai/assistant/conversations/:id/escalate`.

## Grounding & Ownership Enforcement

Implemented in `backend/src/modules/ai/ai.assistant.service.ts` (`AIAssistantService`):
- **Listings & Pricing:** Queries live `ParkingDiscoveryService` and `BookingPricingService` to cite actual approved listings and verified INR rates/quotes.
- **Policies:** Matches approved `PARQORBIT_KNOWLEDGE_BASE` articles (booking holds, overnight pricing, free cancellation window, QR entry passes, grace period & overtime multiplier, `UPFRONT`/`AFTER_PARKING`/`BOTH` payment policies).
- **Personal Bookings:** Verifies `req.auth.userId` and strict resource ownership (`booking.customerId === userId || booking.listing.ownerId === userId`). Cross-customer booking lookups (by UUID or booking reference) are rejected with `providerUsed: "authorization-enforced"`.
- **Read-Only Guarantee:** The assistant never executes bookings, cancellations, refunds, payments, or account updates.

## Conversation Lifecycle & Safety

- Conversations persist for signed-in users with automatic retention expiration (`AI_CONVERSATION_RETENTION_DAYS`, purged hourly by `server.ts`).
- Users can clear threads, delete conversations, retry failed requests, flag inaccurate replies, and escalate to a human Support Ticket.
