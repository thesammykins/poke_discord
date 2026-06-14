# ── Stage 1: Build ──────────────────────────────────────────────
FROM node:22-alpine AS builder

RUN corepack enable && corepack prepare pnpm@latest --activate

WORKDIR /app

COPY pnpm-lock.yaml package.json ./
RUN pnpm install --frozen-lockfile --config.ignore-scripts=true

COPY tsconfig.json ./
COPY src/ ./src/
RUN pnpm build

# ── Stage 2: Production ─────────────────────────────────────────
FROM node:22-alpine AS runner

RUN corepack enable && corepack prepare pnpm@latest --activate

WORKDIR /app

COPY pnpm-lock.yaml package.json ./
RUN pnpm install --frozen-lockfile --prod --config.ignore-scripts=true

COPY --from=builder /app/dist/ ./dist/

USER node

EXPOSE 3000

CMD ["node", "dist/index.js"]
