# Parqorbit Phase 10 – Domain, DNS, HTTPS & Network Configuration

> **Status:** No custom production domain has been purchased or delegated yet. Placeholder domains (`app.example-parqorbit-domain.com`, `api.example-parqorbit-domain.com`) are used in templates and Terraform `.tfvars` until domain access is provided.

## Recommended Domain Layout

| Environment | Frontend SPA (CloudFront) | Backend API + Socket.IO (ALB) | Public Media CDN (CloudFront) |
| --- | --- | --- | --- |
| Staging | `staging.<domain>` | `api-staging.<domain>` | `media-staging.<domain>` |
| Production | `app.<domain>` (or apex `<domain>`) | `api.<domain>` | `media.<domain>` |

## Required DNS Records (Route 53 or External DNS)

| Record Name | Type | Target | Purpose |
| --- | --- | --- | --- |
| `app.<domain>` | `ALIAS` / `CNAME` | `<cloudfront_domain_name>` | Frontend SPA CDN |
| `api.<domain>` | `ALIAS` / `CNAME` | `<alb_dns_name>` | Backend REST API & WebSockets |
| `media.<domain>` | `ALIAS` / `CNAME` | `<media_cloudfront_domain>` | Public approved listing images |
| `_<hash>.<domain>` | `CNAME` | ACM validation target | TLS cert validation (`us-east-1` for CloudFront + `ap-south-1` for ALB) |
| `<domain>` / `_dmarc.<domain>` | `TXT` + `CNAME` | SPF / DKIM / DMARC | Transactional email authentication |

## TLS, Cookies & Cross-Subdomain Alignment
- **HTTPS Everywhere:** CloudFront enforces `viewer_protocol_policy = "redirect-to-https"` with `TLSv1.2_2021`; ALB redirects port `80 -> 443` (`301`) with `ELBSecurityPolicy-TLS13-1-2-2021-06`; Express sends `Strict-Transport-Security` (`HSTS`) in production.
- **Same-Site Cookies Across Subdomains:** Because `app.<domain>` and `api.<domain>` share the same registrable eTLD+1 site, set:
  - `COOKIE_DOMAIN=.<domain>`
  - `COOKIE_SAME_SITE=lax`
  - `CORS_ORIGIN=https://app.<domain>`
  - `TRUST_PROXY=1`
- **Cache Policies:**
  - `/assets/*`: `Cache-Control: public, max-age=31536000, immutable`
  - `/index.html`: `Cache-Control: no-cache, no-store, must-revalidate`
  - `/sitemap.xml`: routed to backend `/api/v1/seo/sitemap.xml` (`Cache-Control: public, max-age=3600`)
  - `/api/*`: uncached dynamic origin pass-through

## Network Security Isolation (`infra/terraform/vpc.tf`)
- **Public Subnets:** ALB & NAT Gateway only.
- **Private App Subnets:** ECS Fargate backend tasks (no public IP; ingress port `4000` exclusively from ALB SG).
- **Private Data Subnets:** RDS PostgreSQL (`5432`) and ElastiCache Redis (`6379`) accessible exclusively from ECS backend SG — zero public internet reachability.
- **Admin Route Hygiene:** `/admin/login` is unlinked anywhere in public UI and guarded server-side by pre-provisioned `ADMIN` OTP + live DB RBAC checks (optionally restrictable by AWS WAF IP allowlist on `/api/v1/auth/admin/*` and `/api/v1/admin/*`).
