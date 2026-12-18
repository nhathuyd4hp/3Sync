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
RUN npm run build

FROM node:24-bookworm-slim
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates tzdata sqlite3 \
 && rm -rf /var/lib/apt/lists/* \
 && mkdir /data && chown node:node /data
COPY --from=rclone /usr/local/bin/rclone /usr/local/bin/rclone
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 \
    TZ=UTC DB_PATH=/data/synchub.db \
    HOSTNAME=0.0.0.0
# output: "standalone" — server.js + đúng các file trong node_modules mà app dùng
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
COPY --from=build --chown=node:node /app/drizzle ./drizzle
USER node
VOLUME /data
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=5s --retries=5 --start-period=20s \
  CMD node -e "fetch('http://localhost:'+process.env.PORT+'/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
# chạy node trực tiếp (không qua npm) để SIGTERM tới thẳng app → huỷ run đang chạy cho gọn
CMD ["node", "server.js"]
