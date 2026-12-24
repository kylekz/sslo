# Build from the root of the repository: docker build -f apps/server/Dockerfile .
FROM oven/bun:1.5.0-alpine AS dependencies
WORKDIR /app
COPY package.json bun.lock bunfig.toml ./
COPY apps/server/package.json apps/server/
COPY packages/auth/package.json packages/auth/
COPY packages/beatmaps/package.json packages/beatmaps/
COPY packages/content/package.json packages/content/
COPY packages/database/package.json packages/database/
COPY packages/lint/package.json packages/lint/
COPY packages/toolkit/package.json packages/toolkit/
COPY packages/typescript/package.json packages/typescript/
RUN bun install --frozen-lockfile --production --filter @sslo/server

FROM oven/bun:1.5.0-alpine
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8080 CONTENT_ROOT=/content
WORKDIR /app
COPY --from=dependencies /app .
COPY apps/server/src apps/server/src
# Fills a new database
COPY apps/server/scripts/seed.ts apps/server/scripts/
COPY packages/auth/src packages/auth/src
COPY packages/content/src packages/content/src
COPY packages/database/src packages/database/src
COPY packages/database/migrations packages/database/migrations
# The game's files are copyrighted, so they are mounted instead of being part of the image
VOLUME /content
USER bun
EXPOSE 8080
HEALTHCHECK --interval=10s --timeout=4s CMD wget -qO- http://127.0.0.1:8080/health || exit 1
WORKDIR /app/apps/server
CMD ["bun", "src/main.ts"]
