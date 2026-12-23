#!/usr/bin/env bash
# Vercel build. Only production deploys touch the database schema or seed:
# preview builds share the production DATABASE_URL, so they must never migrate it.
set -euo pipefail
npx prisma generate
if [ "${VERCEL_ENV:-}" = "production" ]; then
  npx prisma migrate deploy
  SEED_IF_EMPTY=1 npx prisma db seed
else
  echo "Preview/dev build (VERCEL_ENV=${VERCEL_ENV:-unset}): skipping migrations and seed."
fi
npx next build
