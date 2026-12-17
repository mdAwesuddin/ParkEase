# SEO & Customer Acquisition Improvements

## Public Discovery Metadata (`frontend/index.html` & `SeoHead.tsx`)

- **Base HTML (`frontend/index.html`)**: Includes Open Graph (`og:site_name`, `og:title`, `og:description`, `og:type`), Twitter Card (`twitter:card`, `twitter:title`, `twitter:description`), and descriptive meta tags.
- **Dynamic Route Metadata (`SeoHead.tsx`)**: Dynamically updates `<title>`, `<meta name="description">`, `<link rel="canonical">`, Open Graph, Twitter Card tags, and optional real-data-only JSON-LD structured data on public pages (`/offers`, `/parking-in/:citySlug`, etc.).

## Crawl Directives & Sitemaps

- **`frontend/public/robots.txt`**: Permits indexing of public discovery routes (`/`, `/search`, `/offers`, `/parking/`, `/parking-in/`) while disallowing private customer, owner, and admin portals (`/admin/`, `/owner/`, `/account`, `/bookings`, `/payments`).
- **`frontend/public/sitemap.xml`**: Static baseline sitemap for core public entry points.
- **Dynamic XML Sitemap (`GET /api/v1/seo/sitemap.xml`)**: Dynamically outputs valid XML containing only live `APPROVED` listings from `ACTIVE` owners and cities that actually have approved listings.

## Data-Backed City Landing Pages (`/parking-in/:citySlug`)

- `GET /api/v1/seo/cities` returns only cities with >=1 `APPROVED` listing from an `ACTIVE` owner.
- `GET /api/v1/seo/cities/:citySlug` returns `404` when no approved listings exist—preventing mass-generated empty doorway SEO pages.
- `CityParkingPage` emits `ItemList` / `ParkingFacility` JSON-LD using strictly real database titles and postal addresses (never fabricating ratings, reviews, or availability), lazy-loads listing images with descriptive alt text, and clearly discloses sponsored listings.
