# API and scan worker in one image. Run with docker compose (see docker-compose.yml at the repo root).
FROM node:22-alpine AS build
WORKDIR /app
RUN corepack enable
# Manifests first, so dependencies are only reinstalled when they change.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/core/package.json packages/core/
COPY packages/remote/package.json packages/remote/
COPY apps/web/server/package.json apps/web/server/
COPY apps/web/frontend/package.json apps/web/frontend/
RUN pnpm install --frozen-lockfile --ignore-scripts --filter @repo-safety/web-server... --filter @repo-safety/web-frontend...
COPY packages/core packages/core
COPY packages/remote packages/remote
COPY apps/web apps/web
RUN pnpm --filter @repo-safety/web-server... --filter @repo-safety/web-frontend build \
 && pnpm deploy --filter @repo-safety/web-server --prod --legacy --ignore-scripts /out

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production PUBLIC_DIR=/app/public
COPY --from=build /out .
COPY --from=build /app/apps/web/frontend/dist ./public
# Scans never run repo code, and the process has no root rights either.
USER node
EXPOSE 8080
CMD ["node", "dist/api.js"]
