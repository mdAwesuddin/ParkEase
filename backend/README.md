# ParkEase Backend (Phase 2 Placeholder)

This directory is reserved for the future ParkEase backend service.

## Planned Stack

- **Runtime & Framework:** Node.js, Express.js, TypeScript
- **Database & Geospatial:** PostgreSQL with PostGIS extension
- **ORM:** Prisma ORM
- **Authentication & RBAC:** Server-side session / JWT authentication with strict role-based access control (`USER`, `OWNER`, `ADMIN`). Note that hiding `/admin/login` on the frontend is purely a UX navigation choice and does not provide security; all admin endpoints will enforce server-side authentication and authorization.
- **Future AI Integration:** Server-side proxy to Google Gemini API free-tier models via Google AI Studio (no API keys exposed in client bundles).

No backend code is implemented in Phase 1.
