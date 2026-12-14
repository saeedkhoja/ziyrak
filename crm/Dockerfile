# syntax=docker/dockerfile:1

# Ziyrak CRM: Express API + build qilingan React panel bitta image'da.
# Build konteksti — crm/ papkasi:  docker build -t ziyrak-crm crm

ARG NODE_VERSION=24

FROM node:${NODE_VERSION}-alpine AS base
ENV NPM_CONFIG_UPDATE_NOTIFIER=false NPM_CONFIG_FUND=false NPM_CONFIG_AUDIT=false

# ---- frontend bog'liqliklari (lock fayl o'zgarmasa keshdan olinadi) ----
FROM base AS web-deps
WORKDIR /app/web
COPY web/package.json web/package-lock.json ./
RUN --mount=type=cache,id=npm,target=/root/.npm npm ci

# ---- frontend build ----
FROM web-deps AS web-build
COPY web/ ./
RUN npm run build

# ---- backend production bog'liqliklari ----
FROM base AS server-deps
WORKDIR /app/server
COPY server/package.json server/package-lock.json ./
RUN --mount=type=cache,id=npm,target=/root/.npm npm ci --omit=dev

# ---- yakuniy image ----
FROM node:${NODE_VERSION}-alpine AS runtime
RUN apk add --no-cache su-exec
ENV NODE_ENV=production PORT=4000 DATA_DIR=/data
WORKDIR /app/server
COPY --link --from=server-deps /app/server/node_modules ./node_modules
COPY --link server/package.json ./
COPY --link server/src ./src
# server/src/index.js frontendni ../../web/dist dan qidiradi
COPY --link --from=web-build /app/web/dist /app/web/dist

EXPOSE 4000
VOLUME ["/data"]
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -q -O /dev/null "http://127.0.0.1:${PORT}/api/health" || exit 1

# Bind-mount qilingan /data root'niki bo'lib yaratiladi: egasini to'g'rilab, node foydalanuvchisiga o'tamiz
ENTRYPOINT ["/bin/sh", "-c", "mkdir -p \"$DATA_DIR\" && chown -R node:node \"$DATA_DIR\" && exec su-exec node \"$0\" \"$@\""]
CMD ["node", "--disable-warning=ExperimentalWarning", "src/index.js"]
