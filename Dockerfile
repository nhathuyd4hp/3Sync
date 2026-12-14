# rclone build sẵn (binary tĩnh) — chép sang image Debian
FROM rclone/rclone:1.76.1 AS rclone

FROM node:24-bookworm-slim AS build
# better-sqlite3 chưa có bản build sẵn cho Node 24 → cần compiler
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --fetch-retries=5 --fetch-retry-maxtimeout=120000
COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:24-bookworm-slim
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates tzdata sqlite3 \
 && rm -rf /var/lib/apt/lists/* \
 && mkdir /data && chown node:node /data
COPY --from=rclone /usr/local/bin/rclone /usr/local/bin/rclone
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 \
    TZ=Asia/Ho_Chi_Minh DB_PATH=/data/synchub.db
COPY --from=build --chown=node:node /app/package.json /app/next.config.ts ./
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/.next ./.next
COPY --from=build --chown=node:node /app/public ./public
COPY --from=build --chown=node:node /app/drizzle ./drizzle
USER node
VOLUME /data
EXPOSE 3000
# chạy node trực tiếp (không qua npm) để SIGTERM tới thẳng app → huỷ run đang chạy cho gọn
CMD ["node", "node_modules/next/dist/bin/next", "start"]
