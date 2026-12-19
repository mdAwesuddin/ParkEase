# Parqorbit Phase 10 – Cloud Infrastructure Architecture

## Primary Cloud Provider Selection
**Selected Default Target:** Amazon Web Services (**AWS**, region `ap-south-1` Mumbai for the India parking marketplace).  
**Status:** Infrastructure-as-Code prepared in `infra/terraform/`. **No paid AWS resources have been provisioned** — deployment requires explicit account credentials, budget authorization, and domain delegation.

## Architecture Topology

```
Users (Web / Mobile Browser)
  ├── Static SPA + Public Media ──► Route 53 ─► CloudFront (TLS 1.2+, OAC) ─► Private S3 (frontend / public_media)
  └── API + Socket.IO (/api/v1, /socket.io) ──► Route 53 ─► ALB (HTTPS ACM, Sticky Cookie)
                                                               │
                                                Private App Subnets (2 AZs)
                                                               ▼
                                                   ECS Fargate (Backend API)
                                                (2+ tasks in prod, non-root)
                                                    │          │         │
                               Private Data Subnets ▼          ▼         ▼
                                       RDS PostgreSQL 16   ElastiCache  Private S3 Bucket
                                        (PostGIS, Multi-AZ)  Redis 7    (Owner KYC & Evidence)
                                        (Automated Backups) (TLS+AUTH)  (SSE-AES256, Signed URLs)
```

## Component Rationale
- **Frontend (`infra/terraform/s3_cloudfront.tf`):** Static Vite SPA uploaded to a private S3 bucket fronted by CloudFront Origin Access Control (OAC) with `403/404 -> /index.html` SPA routing and immutable caching on `/assets/*`.
- **Backend (`infra/terraform/ecs_alb.tf`):** Dockerized Express/Node.js 22 service (`backend/Dockerfile`) deployed on ECS Fargate in private subnets with zero public IP exposure, behind an HTTPS Application Load Balancer with `/health/ready` checks and automatic deployment circuit-breaker rollback.
- **Database (`infra/terraform/rds.tf`):** Managed RDS PostgreSQL 16 with forced TLS (`rds.force_ssl=1`), encrypted `gp3` storage, AWS Secrets Manager managed master password, automated daily backups with Point-in-Time Recovery (PITR), and Multi-AZ standby in production. PostGIS extension is enabled before applying Prisma migrations.
- **Redis (`infra/terraform/redis.tf`):** Managed ElastiCache Redis 7 in private data subnets with transit and at-rest encryption, powering distributed rate limiting, Socket.IO cross-instance pub/sub, caching, and distributed job locking.
- **Secrets & Observability (`infra/terraform/secrets_monitoring.tf`):** Runtime secrets stored in AWS Secrets Manager (`parqorbit-<env>/app-secrets`), structured JSON logs shipped to CloudWatch Logs, and CloudWatch Alarms wired to SNS.

## Estimated Monthly Operating Cost Assumptions (`ap-south-1`, USD Estimates)
> These are planning estimates based on standard on-demand AWS pricing and must be confirmed in the AWS Pricing Calculator prior to provisioning.

| Resource | Staging (`staging.tfvars`) | Production (`production.tfvars`) |
| --- | --- | --- |
| ECS Fargate (API tasks) | 1 task (0.5 vCPU / 1 GB): ~$18/mo | 2 tasks (1 vCPU / 2 GB): ~$72/mo |
| Application Load Balancer + NAT GW | 1 ALB + 1 NAT GW: ~$55/mo | 1 ALB + 1–2 NAT GW: ~$55–$90/mo |
| RDS PostgreSQL 16 (`gp3`) | `db.t4g.micro` Single-AZ: ~$16/mo | `db.t4g.medium` Multi-AZ: ~$110/mo |
| ElastiCache Redis 7 | 1× `cache.t4g.micro`: ~$13/mo | 2× `cache.t4g.small` Multi-AZ: ~$52/mo |
| S3 + CloudFront + Route 53 + CloudWatch | Low traffic: ~$10–$20/mo | Moderate traffic: ~$25–$60/mo |
| **Estimated Monthly Total** | **~$112–$122/mo** | **~$314–$384/mo** |
