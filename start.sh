#!/bin/bash
set -euo pipefail

cd "$(dirname "$0")"

PORT="${1:-8080}"
PORT=$(python3 - "$PORT" <<'PY'
import socket, sys
start = int(sys.argv[1])
for p in range(start, start + 50):
    with socket.socket(socket.AF_INET6, socket.SOCK_STREAM) as s:
        s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        try:
            s.bind(("::", p))
            print(p)
            sys.exit(0)
        except OSError:
            continue
print(start)
PY
)

LAN_IP=$(ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null || echo "")

echo "=========================================="
echo "  Krajina za oknem běží!"
echo "=========================================="
echo "  Na tomto Macu:  http://localhost:$PORT"
if [ -n "$LAN_IP" ]; then
  echo "  Na mobilu/WiFi: http://$LAN_IP:$PORT"
fi
echo ""
echo "  Pro ukončení stiskněte Ctrl+C nebo zavřete toto okno."
echo "=========================================="

if command -v open >/dev/null 2>&1; then
  (sleep 1 && open "http://localhost:$PORT") >/dev/null 2>&1 || true &
fi

exec python3 -m http.server "$PORT"
