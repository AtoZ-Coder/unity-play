#!/bin/bash
# Puts the relay online and connects the server to it. Run once: ./setup-relay.sh
set -euo pipefail
cd "$(dirname "$0")/relay"
command -v node >/dev/null || { echo "Install Node.js first: https://nodejs.org (LTS), then run this again."; exit 1; }
node -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>22||a===22&&b>=9?0:1)' || { echo "Node.js $(node -v) is too old. Install the LTS version from https://nodejs.org"; exit 1; }
[ ! -e ../server/.env ] || { echo "server/.env exists already. Delete it to set up a new key."; exit 1; }

npm install --silent
(cd ../server && npm install --silent)
echo "Your browser opens now. Log in to Cloudflare and click Allow."
npx wrangler login

out=$(mktemp); trap 'rm -f "$out"' EXIT
WRANGLER_OUTPUT_FILE_PATH="$out" npx wrangler deploy
address=$(grep -o 'https://[^"]*workers\.dev' "$out" | head -1) || { echo "No workers.dev address found. Send Claude the text above."; exit 1; }

key=$(openssl rand -hex 32)
printf '%s' "$key" | npx wrangler secret put HOST_KEY
(umask 077; printf 'RELAY_URL=%s\nRELAY_KEY=%s\nSHOW_CODE=DEMO1\n' "${address/https:/wss:}" "$key" > ../server/.env)
printf '\nDone. Send this address to Claude:\n\n  %s\n\n' "$address"
