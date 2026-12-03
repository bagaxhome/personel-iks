# syntax=docker/dockerfile:1.7
# Tek Dockerfile, üç hedef: api (API + worker + migrate/seed), web
#   docker build -f infra/docker/Dockerfile --target api .
#   docker build -f infra/docker/Dockerfile --target web .

FROM node:22-bookworm-slim AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH NEXT_TELEMETRY_DISABLED=1 CI=true
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/* \
  && corepack enable && corepack prepare pnpm@10.28.0 --activate
WORKDIR /app

# ---- Bağımlılıklar (kilit dosyası değişmedikçe önbellekten gelir) ----
FROM base AS deps
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json .npmrc ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/db/package.json packages/db/
COPY packages/shared/package.json packages/shared/
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile

# ---- Derleme ----
FROM deps AS build
# Next.js yeniden yönlendirmeleri derleme anında sabitlenir; compose içindeki API adresi
ARG API_INTERNAL_URL=http://api:4000
ENV API_INTERNAL_URL=$API_INTERNAL_URL
COPY . .
RUN pnpm turbo run build

# ---- API / worker / migrate ----
FROM base AS api
ENV NODE_ENV=production
COPY --from=build /app /app
# Web derleme çıktısı API imajında gereksiz
RUN rm -rf apps/web/.next
USER node
EXPOSE 4000
CMD ["node", "apps/api/dist/main.js"]

# ---- Web (Next.js standalone) ----
FROM node:22-bookworm-slim AS web
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
WORKDIR /app
COPY --from=build --chown=node:node /app/apps/web/.next/standalone ./
COPY --from=build --chown=node:node /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=build --chown=node:node /app/apps/web/public ./apps/web/public
USER node
EXPOSE 3000
CMD ["node", "apps/web/server.js"]
