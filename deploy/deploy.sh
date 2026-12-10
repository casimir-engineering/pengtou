#!/bin/sh
# Build the client here, send the server and the built client over SSH, and
# build a small runtime image on the server (it only pulls node:22-alpine).
#   DEPLOY_SSH="root@server" [DEPLOY_SSH_OPTS="-i key"] [APP_STACK=pengtou] deploy/deploy.sh
# First time: put docker-compose.yml from this folder in /opt/stacks/$APP_STACK
# with a .env holding APP_BASE_URL=https://your.host, and route your hostname
# to the container (nginx-server-block.conf).
set -eu
: "${DEPLOY_SSH:?set DEPLOY_SSH, e.g. root@server}"
STACK="${APP_STACK:-pengtou}"
cd "$(dirname "$0")/.."
(cd web && npm ci --no-audit --no-fund && npm run build)
COPYFILE_DISABLE=1 tar --no-xattrs -czf - package.json brand.json server web/dist deploy/Dockerfile.run | \
  ssh ${DEPLOY_SSH_OPTS:-} "$DEPLOY_SSH" "set -e; cd /opt/stacks/$STACK; rm -rf src.new; mkdir src.new; tar -xzf - -C src.new; rm -rf src; mv src.new src; docker compose up -d --build; docker image prune -f >/dev/null"
