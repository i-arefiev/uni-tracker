#!/bin/sh
set -e

# Apply pending database migrations before starting the API.
echo "Applying database migrations..."
npx --no-install prisma migrate deploy

exec "$@"
