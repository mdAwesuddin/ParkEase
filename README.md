# ParkEase – Parking Management Marketplace

ParkEase is a modern parking marketplace connecting drivers looking for convenient urban spaces with property owners who want to list unused parking inventory.

## Repository Structure

```text
parking-management-platform/
├── frontend/     # React + TypeScript + Vite + Tailwind CSS + Shadcn/Radix UI + Redux Toolkit
├── backend/      # Placeholder for Phase 2 (Node.js, Express, TypeScript, PostgreSQL, PostGIS, Prisma)
├── docs/         # Architecture notes, roadmap, and design system documentation
└── README.md
```

## Phase 1 Scope (Public Marketplace Landing Page & Auth Entry Routes)

- Interactive public-facing landing page backed by local demonstration datasets (`frontend/src/data/`).
- Bespoke interactive stylized map preview with zoom, pan, price-pill markers, and two-way listing card synchronization (modular adapter interface ready for Leaflet + OpenStreetMap in Phase 2).
- Prepared authentication entry views (`/user/login`, `/owner/login`, and unlinked `/admin/login` reserved for future role-based backend authorization).
- Zero paid APIs or external credentials required.

> **Prototype Data Notice:** All parking listings, pricing estimates, and illustrative scenarios displayed in Phase 1 use local mock data for demonstration purposes only. Live inventory, payment processing, and backend authentication will be introduced in subsequent phases.

## Getting Started (Frontend)

```bash
cd frontend
npm install
npm run dev
```

### Verification Commands

```bash
cd frontend
npx tsc --noEmit
npm run build
```
