#!/usr/bin/env bash
# =============================================================================
# setup.sh — One-time setup for SSC Chat Agent
# Run once after cloning:  bash setup.sh
# =============================================================================
set -e
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PYTHON=/home/nishant/miniconda3/bin/python3
PIP=/home/nishant/miniconda3/bin/pip

echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "  SSC Chat Agent — Setup"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"

# 1. Install Python dependencies
echo ""
echo "▶ [1/5] Installing Python backend dependencies..."
$PIP install -r "$SCRIPT_DIR/backend/requirements.txt" -q

# 2. Install Node dependencies
echo "▶ [2/5] Installing Node frontend dependencies..."
(cd "$SCRIPT_DIR/frontend" && npm install --silent)

# 3. Check Caddy reverse proxy
echo "▶ [3/5] Checking Caddy reverse proxy..."
if command -v caddy &>/dev/null; then
    echo "    ✅ Caddy $(caddy version) found at $(which caddy)"
else
    echo "    Downloading Caddy..."
    mkdir -p ~/.local/bin
    curl -fsSL 'https://caddyserver.com/api/download?os=linux&arch=amd64' -o ~/.local/bin/caddy
    chmod +x ~/.local/bin/caddy
    export PATH="$HOME/.local/bin:$PATH"
    echo "    ✅ Caddy installed"
fi

# 4. Detect ports and generate configs
echo "▶ [4/5] Detecting free ports and generating configs..."
$PYTHON "$SCRIPT_DIR/scripts/find_ports.py"

# Build frontend with the detected API URL
source "$SCRIPT_DIR/scripts/.ports"
echo "    Building frontend for production..."
(cd "$SCRIPT_DIR/frontend" && \
    echo "VITE_API_URL=http://${NIP_API}:${CADDY_API_PORT}/api/v1" > .env && \
    npm run build --silent)
echo "    ✅ Frontend built"

# 5. Install and enable systemd user services
echo "▶ [5/5] Installing systemd user services..."

# Enable user linger — services start at boot without login
loginctl enable-linger "$USER"

SYSTEMD_USER_DIR=~/.config/systemd/user
mkdir -p "$SYSTEMD_USER_DIR"

cp "$SCRIPT_DIR/systemd/ssc-backend.service" "$SYSTEMD_USER_DIR/"
cp "$SCRIPT_DIR/systemd/ssc-frontend.service" "$SYSTEMD_USER_DIR/"

systemctl --user daemon-reload
systemctl --user enable ssc-backend.service ssc-frontend.service
systemctl --user start ssc-backend.service ssc-frontend.service

echo ""
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "  ✅ Setup complete! Services started and enabled on boot."
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
source "$SCRIPT_DIR/scripts/.ports"
echo ""
echo "  🌐 nip.io URLs (accessible anywhere on the network):"
echo "     API  : http://${NIP_API}:${CADDY_API_PORT}/api/v1"
echo "     App  : http://${NIP_APP}:${CADDY_APP_PORT}"
echo "     Docs : http://${NIP_API}:${CADDY_API_PORT}/docs"
echo ""
echo "  💻 Local URLs:"
echo "     API  : http://localhost:${BACKEND_PORT}/api/v1"
echo "     App  : http://localhost:${CADDY_APP_PORT}"
echo ""
echo "  🔧 Service commands:"
echo "     Status : systemctl --user status ssc-backend ssc-frontend"
echo "     Logs   : journalctl --user -u ssc-backend -f"
echo "     Restart: systemctl --user restart ssc-backend ssc-frontend"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
