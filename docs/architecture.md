# ParkEase Phase 1 Architecture & Design System

## Design Tokens

| Token | Hex | Usage |
| :--- | :--- | :--- |
| Primary | `#0F172A` | Primary ink, high-contrast surfaces, navigation brand emphasis |
| Accent | `#0D9488` | Primary interactive CTAs, active filters, selected map markers |
| Secondary | `#F59E0B` | Highlights, feature tags, rating accents |
| Background | `#FFFFFF` | Primary cards and elevated panels |
| Soft Background | `#F8FAFC` | Page canvas and alternating section surfaces |

## Typography

- **Headings / Display:** `Plus Jakarta Sans`
- **Body / UI Controls:** `Inter` (with `tabular-nums` for currency, duration, and distance values)

## Modular Map Architecture

The interactive map preview (`frontend/src/features/landing/components/map/`) isolates map rendering behind a clean `ParkingMapProps` contract (`listings`, `selectedId`, `hoveredId`, `onSelect`, `onHover`, `activeLocationLabel`). Phase 1 uses `StylizedCityMap`, a zero-dependency interactive vector/HTML map with pan, zoom, and marker-card synchronization. Phase 2 can swap in `LeafletCityMap` (Leaflet + OpenStreetMap tiles) without changing Redux state or parent components.

## Data Honesty Guidelines

- Mock listings are explicitly tagged as **Demo Preview Data** and never presented as real-time live inventory.
- The Owner Earnings Estimator performs transparent arithmetic (`spaces * rate * active days`) labeled as an **Illustrative Estimate** (not guaranteed income).
- Scenario quotes in the community section are clearly marked as **Illustrative Use-Case Perspectives**.
