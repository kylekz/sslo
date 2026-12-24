# Build from the root of the repository: docker build -f apps/admin/Dockerfile .
FROM oven/bun:1.5.0-alpine AS workspace
WORKDIR /app
COPY package.json bun.lock bunfig.toml ./
COPY apps/admin/package.json apps/admin/
COPY packages/auth/package.json packages/auth/
COPY packages/beatmaps/package.json packages/beatmaps/
COPY packages/content/package.json packages/content/
COPY packages/database/package.json packages/database/
COPY packages/lint/package.json packages/lint/
COPY packages/toolkit/package.json packages/toolkit/
COPY packages/typescript/package.json packages/typescript/

FROM workspace AS build
RUN bun install --frozen-lockfile --filter @sslo/admin
COPY apps/admin apps/admin
COPY packages/auth/src packages/auth/src
COPY packages/beatmaps/src packages/beatmaps/src
COPY packages/content/src packages/content/src
COPY packages/database/src packages/database/src
COPY packages/typescript packages/typescript
RUN cd apps/admin && bun run build

FROM workspace AS dependencies
RUN bun install --frozen-lockfile --production --filter @sslo/admin

FROM oven/bun:1.5.0-alpine
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3100 CONTENT_ROOT=/content
WORKDIR /app
COPY --from=dependencies /app .
COPY --from=build /app/apps/admin/dist apps/admin/dist
COPY apps/admin/main.ts apps/admin/
# The build contains the packages, but the script that makes someone an admin reads them
COPY apps/admin/scripts/set-admin.ts apps/admin/scripts/
COPY packages/content/src packages/content/src
COPY packages/database/src packages/database/src
# The game's files are copyrighted, so they are mounted instead of being part of the image
VOLUME /content
USER bun
EXPOSE 3100
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --start-interval=1s CMD wget -qO /dev/null http://127.0.0.1:3100/sign-in || exit 1
WORKDIR /app/apps/admin
CMD ["bun", "main.ts"]
