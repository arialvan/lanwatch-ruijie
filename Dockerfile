# Image LanWatch: API Fastify + dashboard statis dalam satu container.
FROM node:22-alpine AS build
WORKDIR /repo
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci
COPY . .
RUN npm run build -w @lanwatch/api && npm run build -w @lanwatch/web

FROM node:22-alpine
ENV NODE_ENV=production TZ=Asia/Jakarta
RUN apk add --no-cache tzdata wget
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --omit=dev -w @lanwatch/api && npm cache clean --force
COPY --from=build /repo/apps/api/dist apps/api/dist
COPY --from=build /repo/apps/web/dist apps/web/dist
COPY apps/api/scripts apps/api/scripts
COPY apps/api/src apps/api/src
COPY apps/api/migrations apps/api/migrations
RUN mkdir -p /app/data && chown node:node /app/data
USER node
WORKDIR /app/apps/api
ENV WEB_DIST=/app/apps/web/dist DATA_DIR=/app/data API_HOST=0.0.0.0 API_PORT=3580
EXPOSE 3580
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s CMD wget -qO- http://127.0.0.1:3580/api/v1/health || exit 1
# Migrasi database dijalankan otomatis oleh server saat start.
CMD ["node", "dist/server.js"]
