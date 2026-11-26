#!/usr/bin/env bash
# CIRCUITX backend launcher.
#
# Starts the Python FastAPI solver on port 8001.
# The Next.js frontend reaches it via the Caddy gateway using
# the XTransformPort=8001 query parameter.

set -euo pipefail

cd "$(dirname "$0")"

PORT="${CIRCUITX_PORT:-8001}"
LOG_FILE="${CIRCUITX_LOG:-/tmp/circuitx-backend.log}"

# Kill any stale instance
if [ -f /tmp/circuitx-backend.pid ] && kill -0 "$(cat /tmp/circuitx-backend.pid)" 2>/dev/null; then
  kill "$(cat /tmp/circuitx-backend.pid)" 2>/dev/null || true
  sleep 0.5
fi

# Start the server detached
nohup python3 -m uvicorn app.main:app \
  --host 0.0.0.0 \
  --port "$PORT" \
  > "$LOG_FILE" 2>&1 &

echo $! > /tmp/circuitx-backend.pid
disown || true

echo "CIRCUITX backend starting on port $PORT (PID $(cat /tmp/circuitx-backend.pid))"
echo "Log: $LOG_FILE"

# Wait for readiness
for i in $(seq 1 15); do
  if curl -sf "http://localhost:$PORT/api/health" > /dev/null 2>&1; then
    echo "✓ Ready: $(curl -s http://localhost:$PORT/api/health)"
    exit 0
  fi
  sleep 0.5
done

echo "✗ Backend did not become ready in 7.5s — check $LOG_FILE"
exit 1
