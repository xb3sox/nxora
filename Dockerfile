# NEXORA production image (D63). Build and run it through docker-compose.yml;
# the commands are in docs/RUNBOOK.md section 6.
#
#   build   - Node + bun: install, prisma generate, database template, next build
#   tools   - the build stage run as a non-root user, for `prisma db push` and
#             `scripts/backup.ts` against the data volume (compose profile "tools")
#   runtime - bun + the standalone server only (default target)
#
# Nothing a partner writes lives in the image. The SQLite database and the
# capture files are on the volume mounted at /data:
#   /data/db/custom.db   DATABASE_URL        (src/lib/db.ts)
#   /data/captures/      NEXORA_CAPTURE_DIR  (src/lib/capture-files.ts)
#   /data/backups/       scripts/backup.ts run with /data as working directory

# ---------------------------------------------------------------- build ------
# Real Node for `next build` and the prisma CLI (the same pairing as the CI
# runner that proves `bun run build`); bun 1.4.4 is copied in for installs/scripts.
FROM node:22.24.0-bookworm-slim@sha256:bb1bfa8eeb0ecbb463fc52f1b689d147b73f53cc57ab6cf0d22eb27504e27070 AS build

COPY --from=oven/bun:1.4.4-slim@sha256:1846adf22496bd711036aae8be147e57bdebbaea2e5264e3e0b5af1db187d9a4 /usr/local/bin/bun /usr/local/bin/bun
RUN ln -s /usr/local/bin/bun /usr/local/bin/bunx \
 && apt-get update \
 && apt-get install -y --no-install-recommends openssl ca-certificates \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

COPY package.json bun.lock ./
RUN bun install --frozen-lockfile

COPY . .
RUN bunx prisma generate

# What an EMPTY data volume starts with. There is no default: the choice is the
# owner's (D63) and must be passed explicitly.
#   principals - schema + the two partner rows + the Mission Control baseline
#   demo       - the same plus the demo dataset of prisma/seed.ts (companies,
#                contacts, deals, ledger and audit rows), i.e. what `bun run build`
#                has always produced
ARG NEXORA_FIRST_BOOT_DATA
RUN case "${NEXORA_FIRST_BOOT_DATA}" in \
      principals) export NEXORA_SEED_PRINCIPALS_ONLY=1 ;; \
      demo) ;; \
      *) echo "Set --build-arg NEXORA_FIRST_BOOT_DATA=principals or =demo (see docs/RUNBOOK.md section 6)" >&2; exit 1 ;; \
    esac \
 && bun prisma/provision.ts \
 && test -s db/custom.db

# NEXT_PUBLIC_* values are inlined by `next build`, so they are build arguments.
ARG NEXT_PUBLIC_SITE_URL=http://localhost:3000
ARG NEXT_PUBLIC_MISSION_CONTROL=
ENV NEXT_PUBLIC_SITE_URL=${NEXT_PUBLIC_SITE_URL} \
    NEXT_PUBLIC_MISSION_CONTROL=${NEXT_PUBLIC_MISSION_CONTROL}
# The template database above doubles as the build-time database (src/lib/db.ts
# finds db/custom.db under the working directory). Any copy of it that file
# tracing put into the standalone output is removed: the runtime database is
# the one on the volume.
RUN bunx next build \
 && rm -rf .next/standalone/db

# ---------------------------------------------------------------- tools ------
FROM build AS tools
ENV DATABASE_URL=file:/data/db/custom.db
# Owned by the runtime user (uid 1000 in both images), so the volume gets the
# right owner whichever container mounts it first.
RUN mkdir -p /data && chown 1000:1000 /data
USER 1000:1000
WORKDIR /data

# -------------------------------------------------------------- runtime ------
FROM oven/bun:1.4.4-slim@sha256:1846adf22496bd711036aae8be147e57bdebbaea2e5264e3e0b5af1db187d9a4 AS runtime

# The Prisma query engine links against OpenSSL 3.
RUN apt-get update \
 && apt-get install -y --no-install-recommends openssl ca-certificates \
 && rm -rf /var/lib/apt/lists/* \
 && mkdir -p /data /app \
 && chown bun:bun /data /app

WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    DATABASE_URL=file:/data/db/custom.db \
    NEXORA_CAPTURE_DIR=/data/captures

# server.js + traced node_modules (Prisma client and engine included), then the
# assets the standalone output does not carry.
COPY --from=build --chown=bun:bun /app/.next/standalone ./
COPY --from=build --chown=bun:bun /app/.next/static ./.next/static
COPY --from=build --chown=bun:bun /app/public ./public
COPY --from=build --chown=bun:bun /app/db/custom.db /app/db-template/custom.db
COPY --chown=bun:bun deploy/docker-entrypoint.sh /app/docker-entrypoint.sh

USER bun
VOLUME /data
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --start-interval=3s --retries=3 \
  CMD ["bun", "-e", "fetch('http://127.0.0.1:3000/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"]

ENTRYPOINT ["sh", "/app/docker-entrypoint.sh"]
CMD ["bun", "server.js"]
