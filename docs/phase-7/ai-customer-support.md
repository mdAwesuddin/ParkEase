# AI Customer Support Assistant

## Overview

Parqorbit extends the Phase 6 Support Ticket System (`/support`, `/owner/support`) with an integrated **AI Support Assistant** tab powered by `AIAssistantService` (`contextType: "SUPPORT_ASSISTANT"`).

## Grounded Knowledge Sources

Answers are strictly grounded in approved internal knowledge (`PARQORBIT_KNOWLEDGE_BASE` in `backend/src/modules/ai/ai.prompts.ts`):
- Booking workflows and reservation holds
- Pricing rules, daily/overnight rates, and overtime grace periods
- Cancellation windows and Razorpay refund policies
- Payment policies (`UPFRONT`, `AFTER_PARKING`, `BOTH`) and payment obligations
- Owner verification documents and listing moderation rules
- Support ticket and booking dispute workflows

The assistant never invents company policies or promises unauthorized refunds.

## Human Escalation Workflow

When the assistant detects an issue requiring human review (e.g., billing dispute, stuck refund, gate access denial, double charge) or cannot resolve a question using verified records:
1. It flags `escalationRecommended: true` and presents the **Escalate to Human Support** action.
2. Submitting the escalation form invokes `POST /api/v1/ai/assistant/conversations/:id/escalate`.
3. `AIAssistantService.escalateToSupportTicket` delegates directly to Phase 6 `SupportAndDisputesService.createSupportTicket`.
4. The user's original message is preserved verbatim; a PII-redacted summary of recent assistant questions is attached **only** when the user explicitly opts in (`includeConversationSummary: true`).
5. Human Parqorbit support agents review, assign, add internal notes, and resolve the ticket independently in `/admin/support`.
