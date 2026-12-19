# Parqorbit Phase 10 – Socket.IO Production Scaling

## Horizontal Scaling (`backend/src/modules/realtime/socket.service.ts`)
- When `REDIS_ENABLED=true`, `RealtimeService.attachRedisAdapter()` attaches `@socket.io/redis-adapter` using dedicated `socket-pub` and `socket-sub` `ioredis` clients, ensuring events emitted on ECS Task A reach clients connected to ECS Task B.
- **ALB Compatibility (`infra/terraform/ecs_alb.tf`):** Target group enables `lb_cookie` stickiness (3600s) for HTTP long-polling upgrades, while WebSocket frames stay persistent across the 60s+ keep-alive connection (`httpServer.keepAliveTimeout = 65000`, `pingInterval = 25000`, `pingTimeout = 20000`).

## Authentication & Room Authorization
1. **Handshake Verification:** Every Socket.IO connection validates the Bearer JWT via `JwtService.verifyAccessToken()` **and** performs a live Prisma lookup checking `user.accountStatus === AccountStatus.ACTIVE` and current `user.roles`. Suspended/deactivated accounts are rejected with `ACCOUNT_INACTIVE` even if they hold an unexpired JWT.
2. **Immediate Revocation:** `RealtimeService.disconnectUserSockets(userId)` is invoked automatically on account suspension (`OwnerAndCustomerManagementService`) to sever active sockets immediately across all replicas via the Redis adapter.
3. **Room Isolation:**
   - `user:<userId>`: joined automatically for authenticated user only.
   - `admin:bookings`, `admin:payments`, `admin:operations`: joined exclusively for live `ADMIN` role.
   - `listing:<listingId>`: verified against `parkingListing.ownerId === userId` (or `ADMIN`).
   - `booking:<bookingId>`: verified against `booking.customerId === userId || booking.listing.ownerId === userId` (or `ADMIN`).
4. **Non-Authoritative Payloads:** Socket events carry only non-PII identifiers and statuses (`bookingId`, `status`, `occurredAt`) prompting RTK Query to refetch authoritative state from the REST API.

## Verification
Live Redis adapter mode (`adapterMode === 'redis'`), suspended-account rejection (`ACCOUNT_INACTIVE`), and forced `disconnectUserSockets()` termination are verified in `backend/tests/integration/production-readiness.integration.test.ts`.
