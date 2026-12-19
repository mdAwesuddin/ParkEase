# =============================================================================
# Parqorbit Frontend — Production Multi-Stage Static Build + Hardened Nginx
# Builds Vite production bundle; never runs Vite dev server in production.
# =============================================================================

FROM node:22-alpine AS builder
WORKDIR /app

ARG VITE_API_BASE_URL=/api/v1
ARG VITE_PUBLIC_SITE_URL=
ARG VITE_SUPPORT_EMAIL=

ENV VITE_API_BASE_URL=$VITE_API_BASE_URL
ENV VITE_PUBLIC_SITE_URL=$VITE_PUBLIC_SITE_URL
ENV VITE_SUPPORT_EMAIL=$VITE_SUPPORT_EMAIL

COPY package.json package-lock.json ./
RUN npm ci

COPY index.html vite.config.ts tsconfig.json tsconfig.app.json tsconfig.node.json tailwind.config.ts postcss.config.js ./
COPY public ./public
COPY src ./src

RUN npm run build

# Stage 2: Unprivileged Nginx static server (listens on 8080 as non-root)
FROM nginxinc/nginx-unprivileged:1.27-alpine AS runner

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder --chown=nginx:nginx /app/dist /usr/share/nginx/html

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/healthz || exit 1

CMD ["nginx", "-g", "daemon off;"]
