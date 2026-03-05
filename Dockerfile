# ── ArkFins AI — Production Dockerfile ──
# Multi-stage build for minimal attack surface

# ── Stage 1: Build ──
FROM node:20-alpine AS builder

WORKDIR /app

# Install only production deps first (leverages layer cache)
COPY package.json package-lock.json* ./
RUN npm ci --omit=dev

# Generate Prisma client
COPY prisma ./prisma/
RUN npx prisma generate

# ── Stage 2: Runtime ──
FROM node:20-alpine AS runtime

# Security: non-root user
RUN addgroup -g 1001 -S arkfins && \
    adduser  -u 1001 -S arkfins -G arkfins

WORKDIR /app

# Copy built deps + prisma client
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/prisma       ./prisma

# Copy application source
COPY src    ./src
COPY public ./public

# Metadata
LABEL maintainer="ArkFins AI <ops@arkfins.ai>"
LABEL org.opencontainers.image.source="https://github.com/balaji-msft/ai-webp"

# Environment defaults (override at runtime)
ENV NODE_ENV=production \
    PORT=8080

# Health check (Azure App Service uses /healthz)
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://localhost:8080/api/health/healthz || exit 1

# Expose port
EXPOSE 8080

# Switch to non-root
USER arkfins

# Run with node directly (not npm) for proper signal handling
CMD ["node", "src/server.js"]
