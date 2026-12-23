# Build from the root of the repository: docker build -f apps/server/Dockerfile .
FROM oven/bun:1.4.2-alpine AS dependencies
WORKDIR /app
COPY package.json bun.lock ./
COPY apps/server/package.json apps/server/
COPY packages/toolkit/package.json packages/toolkit/
RUN bun install --frozen-lockfile --production --filter @sslo/server

FROM oven/bun:1.4.2-alpine
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8080 CONTENT_ROOT=/content
WORKDIR /app
COPY --from=dependencies /app .
COPY apps/server/src apps/server/src
COPY apps/server/migrations apps/server/migrations
# The game's files are copyrighted, so they are mounted instead of being part of the image
VOLUME /content
USER bun
EXPOSE 8080
HEALTHCHECK --interval=10s --timeout=4s CMD wget -qO- http://127.0.0.1:8080/health || exit 1
WORKDIR /app/apps/server
CMD ["bun", "src/main.ts"]
