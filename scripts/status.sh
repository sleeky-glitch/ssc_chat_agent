#!/usr/bin/env bash
# status.sh — Show running status and URLs for SSC Chat Agent
set -e
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

echo ""
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "  SSC Chat Agent — Status"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"

PORTS_FILE="$SCRIPT_DIR/scripts/.ports"
if [[ -f "$PORTS_FILE" ]]; then
    source "$PORTS_FILE"
    echo ""
    echo "  🌐 nip.io URLs:"
    echo "     API  : http://${NIP_API}:${CADDY_API_PORT}/api/v1"
    echo "     App  : http://${NIP_APP}:${CADDY_APP_PORT}"
    echo "     Docs : http://${NIP_API}:${CADDY_API_PORT}/docs"
    echo ""
    echo "  💻 Direct Ports:"
    echo "     Backend  : ${SERVER_IP}:${BACKEND_PORT}"
    echo "     Frontend : ${SERVER_IP}:${CADDY_APP_PORT}"
    echo ""
fi

echo "  🔄 Service Status:"
for svc in ssc-backend ssc-frontend; do
    STATUS=$(systemctl --user is-active "$svc" 2>/dev/null || echo "inactive")
    if [[ "$STATUS" == "active" ]]; then
        echo "     ✅ $svc — $STATUS"
    else
        echo "     ❌ $svc — $STATUS"
    fi
done

echo ""
echo "  📊 Quick health check:"
if [[ -n "${BACKEND_PORT}" ]]; then
    curl -sf "http://localhost:${BACKEND_PORT}/api/v1/health" 2>/dev/null | python3 -c "
import sys, json
try:
    d = json.load(sys.stdin)
    print(f'     ✅ Backend: {d[\"app\"]} v{d[\"version\"]}')
    print(f'        Embed model : {d[\"embed_model\"]}')
    print(f'        Default LLM : {d[\"default_llm\"]}')
except:
    print('     ❌ Backend not responding')
" 2>/dev/null || echo "     ❌ Backend not responding"
fi

echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
