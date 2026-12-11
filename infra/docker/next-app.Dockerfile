# Образ Next-приложения (web, admin) в режиме standalone.
#   APP — имя пакета (@ayon/web), APP_DIR — папка (packages/app/web), PORT — порт приложения,
#   NEXT_PUBLIC_API_URL — адрес API для браузера (вшивается при сборке), GIT_SHA — коммит для /healthz,
#   NEXT_PUBLIC_SUPPORT_TELEGRAM_URL — Telegram поддержки для «Написать инженеру» (кабинет; пусто — кнопки нет).
FROM node:22-alpine AS base
RUN corepack enable
WORKDIR /app

FROM base AS build
ARG APP
ARG NEXT_PUBLIC_API_URL
ARG NEXT_PUBLIC_SUPPORT_TELEGRAM_URL
ENV NEXT_PUBLIC_API_URL=${NEXT_PUBLIC_API_URL} NEXT_PUBLIC_SUPPORT_TELEGRAM_URL=${NEXT_PUBLIC_SUPPORT_TELEGRAM_URL} NEXT_TELEMETRY_DISABLED=1
COPY . .
RUN --mount=type=cache,id=pnpm,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile
RUN pnpm turbo run build --filter="${APP}..."

FROM node:22-alpine
WORKDIR /app
ARG APP_DIR
ARG PORT=3000
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=${PORT} APP_DIR=${APP_DIR}
COPY --from=build --chown=node:node /app/${APP_DIR}/.next/standalone ./
COPY --from=build --chown=node:node /app/${APP_DIR}/.next/static ./${APP_DIR}/.next/static
USER node
ARG GIT_SHA=local
ENV GIT_SHA=${GIT_SHA}
CMD node "$APP_DIR/server.js"
