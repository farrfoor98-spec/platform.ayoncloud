# syntax=docker/dockerfile:1
# Образ Node-приложения монорепозитория: api, provisioning-dispatcher, notification-dispatcher, migrator.
# Собирается на сервере staging (infra/staging/compose.yml); команду запуска задаёт compose.
#   APP — имя пакета (@ayon/api), GIT_SHA — коммит для /healthz.
FROM node:22-alpine AS base
RUN corepack enable
WORKDIR /app

FROM base AS build
ARG APP
COPY . .
RUN --mount=type=cache,id=pnpm,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile
RUN pnpm turbo run build --filter="${APP}..."
# В образ — только боевые зависимости этого приложения и его пакетов.
RUN --mount=type=cache,id=pnpm,target=/root/.local/share/pnpm/store \
    find . -name node_modules -type d -prune -exec rm -rf {} + \
    && pnpm install --frozen-lockfile --prod --filter="${APP}..."

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build --chown=node:node /app /app
USER node
ARG GIT_SHA=local
ENV GIT_SHA=${GIT_SHA}
