#!/bin/bash
# Použití: ./start.sh [port] [--lan]
# Bez --lan je server dostupný jen z tohoto počítače. S --lan ho uvidí celá Wi-Fi,
# a to včetně všech souborů ve složce.
set -euo pipefail

cd "$(dirname "$0")"

PORT=8080
BIND=127.0.0.1
for arg in "$@"; do
  case "$arg" in
    --lan) BIND=0.0.0.0 ;;
    *) PORT="$arg" ;;
  esac
done

PORT=$(python3 - "$PORT" "$BIND" <<'PY'
import socket, sys
start = int(sys.argv[1])
for p in range(start, start + 50):
    with socket.socket() as s:
        s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        try:
            s.bind((sys.argv[2], p))
            print(p)
            sys.exit(0)
        except OSError:
            continue
print(start)
PY
)

echo "=========================================="
echo "  Krajina za oknem běží!"
echo "  Na tomto Macu:  http://localhost:$PORT"
if [ "$BIND" = "0.0.0.0" ]; then
  LAN_IP=$(ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null || echo "")
  [ -n "$LAN_IP" ] && echo "  Na mobilu/WiFi: http://$LAN_IP:$PORT"
fi
echo ""
echo "  Pro ukončení stiskněte Ctrl+C nebo zavřete toto okno."
echo "=========================================="

if command -v open >/dev/null 2>&1; then
  (sleep 1 && open "http://localhost:$PORT") >/dev/null 2>&1 || true &
fi

exec python3 -m http.server "$PORT" --bind "$BIND"
