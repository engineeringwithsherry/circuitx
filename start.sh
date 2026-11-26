#!/usr/bin/env bash
#
# CIRCUITX — One-command start
#
# Usage:
#   bash start.sh
#
# Starts BOTH the backend (port 8001) and frontend (port 3000)
# in one command. Opens http://localhost:3000 automatically.
#
# Press Ctrl+C to stop both.
#
set -euo pipefail

cd "$(dirname "$0")"
ROOT="$(pwd)"
BACKEND_PID=""
FRONTEND_PID=""

# ----------------------------------------------------------
# Cleanup on exit
# ----------------------------------------------------------
cleanup() {
  echo ""
  echo "Stopping CIRCUITX..."
  [ -n "$BACKEND_PID" ] && kill "$BACKEND_PID" 2>/dev/null || true
  [ -n "$FRONTEND_PID" ] && kill "$FRONTEND_PID" 2>/dev/null || true
  # Kill any children
  pkill -P "$BACKEND_PID" 2>/dev/null || true
  pkill -P "$FRONTEND_PID" 2>/dev/null || true
  echo "Stopped."
}
trap cleanup EXIT INT TERM

# ----------------------------------------------------------
# 1. Check dependencies are installed
# ----------------------------------------------------------
if [ ! -d "$ROOT/node_modules" ]; then
  echo "▶ node_modules not found. Running setup first..."
  bash "$ROOT/setup.sh"
fi

# ----------------------------------------------------------
# 2. Start backend (port 8001)
# ----------------------------------------------------------
echo ""
echo "▶ Starting backend (port 8001)..."

# Kill any stale backend on port 8001
if command -v lsof &>/dev/null; then
  lsof -ti :8001 2>/dev/null | xargs kill 2>/dev/null || true
fi

cd "$ROOT/backend"
python3 -m uvicorn app.main:app --host 0.0.0.0 --port 8001 > /tmp/circuitx-backend.log 2>&1 &
BACKEND_PID=$!
cd "$ROOT"

# Wait for backend to be ready
echo -n "  Waiting for backend"
for i in $(seq 1 20); do
  if curl -sf "http://localhost:8001/api/health" > /dev/null 2>&1; then
    echo " ✓"
    echo "  Backend: $(curl -s http://localhost:8001/api/health)"
    break
  fi
  echo -n "."
  sleep 0.5
  if [ "$i" -eq 20 ]; then
    echo " ✗"
    echo "  Backend failed to start. Check /tmp/circuitx-backend.log"
    exit 1
  fi
done

# ----------------------------------------------------------
# 3. Start frontend (port 3000)
# ----------------------------------------------------------
echo ""
echo "▶ Starting frontend (port 3000)..."

if command -v bun &>/dev/null; then
  bun run dev > /tmp/circuitx-frontend.log 2>&1 &
else
  npm run dev > /tmp/circuitx-frontend.log 2>&1 &
fi
FRONTEND_PID=$!

# Wait for frontend to be ready
echo -n "  Waiting for frontend"
for i in $(seq 1 30); do
  if curl -sf "http://localhost:3000" > /dev/null 2>&1; then
    echo " ✓"
    break
  fi
  echo -n "."
  sleep 1
  if [ "$i" -eq 30 ]; then
    echo " ✗"
    echo "  Frontend failed to start. Check /tmp/circuitx-frontend.log"
    exit 1
  fi
done

# ----------------------------------------------------------
# 4. Open browser
# ----------------------------------------------------------
echo ""
echo "╔══════════════════════════════════════════╗"
echo "║   ✓ CIRCUITX is running!                 ║"
echo "║                                          ║"
echo "║   Open:  http://localhost:3000           ║"
echo "║                                          ║"
echo "║   Press Ctrl+C to stop.                  ║"
echo "╚══════════════════════════════════════════╝"
echo ""

# Try to open the browser
if command -v xdg-open &>/dev/null; then
  xdg-open "http://localhost:3000" 2>/dev/null || true
elif command -v open &>/dev/null; then
  open "http://localhost:3000" 2>/dev/null || true
fi

# ----------------------------------------------------------
# 5. Wait — keep both processes alive
# ----------------------------------------------------------
wait
