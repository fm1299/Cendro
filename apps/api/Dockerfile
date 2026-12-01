# The API's image. Build it from the repository root, which holds the lockfile and the shared package:
#   docker build -f apps/api/Dockerfile .
FROM node:24-bookworm-slim AS base
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable
WORKDIR /app

# Fills the package store from the lockfile alone, so it is downloaded again only when dependencies change.
FROM base AS fetched
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
RUN pnpm fetch

FROM fetched AS build
COPY . .
RUN pnpm install --prefer-offline --frozen-lockfile --filter "@expenses/api..."
RUN pnpm --filter "@expenses/api..." run build

# What runs in production. It starts from the manifests alone, not from `fetched`: `pnpm fetch` fills
# node_modules with the whole lockfile, development tools included, and a later install doesn't remove them.
FROM base AS production-dependencies
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
COPY apps/api/package.json apps/api/
COPY packages/config/package.json packages/config/
COPY packages/shared/package.json packages/shared/
# --filter-prod: choosing projects by `--filter` would follow dev dependencies to the lint configuration.
RUN pnpm install --frozen-lockfile --prod --filter-prod "@expenses/api..."

FROM node:24-bookworm-slim AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=production-dependencies /app/node_modules node_modules
COPY --from=production-dependencies /app/apps/api/node_modules apps/api/node_modules
COPY --from=production-dependencies /app/packages/shared/node_modules packages/shared/node_modules
COPY apps/api/package.json apps/api/
COPY packages/shared/package.json packages/shared/
COPY --from=build /app/apps/api/dist apps/api/dist
COPY --from=build /app/packages/shared/dist packages/shared/dist
WORKDIR /app/apps/api
USER node
EXPOSE 3001
# Migrations are a separate step, run from this image: node dist/infra/db/migrate.js
CMD ["node", "dist/main.js"]
