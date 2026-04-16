#!/usr/bin/env bash
# rebuild_frontend.sh — Read .ports file, update frontend .env, rebuild
set -e
PORTS_FILE="$(dirname "$0")/.ports"
FRONTEND_DIR="/home/nishant/ssc_chat_agent/frontend"

if [[ ! -f "$PORTS_FILE" ]]; then
    echo "ERROR: .ports file not found at $PORTS_FILE" >&2
    exit 1
fi

# Read port vars
while IFS='=' read -r key val; do
    export "$key=$val"
done < "$PORTS_FILE"

# Detect Cloudflare public API if configured, prefer it for production builds
CLOUDFLARE_CFG="$HOME/.cloudflared/config.yml"
if [[ -f "$CLOUDFLARE_CFG" ]] && grep -q "ssc-api.beyondatagroup.com" "$CLOUDFLARE_CFG"; then
    PUBLIC_API="https://ssc-api.beyondatagroup.com/api/v1"
else
    PUBLIC_API="http://${NIP_API}:${CADDY_API_PORT}/api/v1"
fi

# Update frontend .env (used by vite build)
cat > "$FRONTEND_DIR/.env" <<EOF
VITE_API_URL=${PUBLIC_API}
VITE_SERVER_IP=${SERVER_IP}
VITE_BACKEND_PORT=${BACKEND_PORT}
VITE_FRONTEND_PORT=${FRONTEND_PORT}
VITE_CADDY_API_PORT=${CADDY_API_PORT}
VITE_CADDY_APP_PORT=${CADDY_APP_PORT}
VITE_NIP_API=http://${NIP_API}:${CADDY_API_PORT}
VITE_NIP_APP=http://${NIP_APP}:${CADDY_APP_PORT}
EOF

echo "Frontend .env updated → API at ${PUBLIC_API}"
cd "$FRONTEND_DIR" && /usr/bin/npm run build
echo "Frontend built ✅"
