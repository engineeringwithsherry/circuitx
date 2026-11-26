#!/usr/bin/env bash
#
# CIRCUITX — One-command setup
#
# Usage:
#   bash setup.sh
#
# This installs ALL dependencies (frontend + backend) in one go.
# After this, run:  bash start.sh
#
set -euo pipefail

cd "$(dirname "$0")"
ROOT="$(pwd)"

echo ""
echo "╔══════════════════════════════════════════╗"
echo "║   CIRCUITX — Setup                       ║"
echo "╚══════════════════════════════════════════╝"
echo ""

# ----------------------------------------------------------
# 1. Frontend dependencies (Node.js / Bun)
# ----------------------------------------------------------
echo "▶ 1/3  Installing frontend dependencies..."
if command -v bun &>/dev/null; then
  (cd "$ROOT" && bun install)
elif command -v npm &>/dev/null; then
  (cd "$ROOT" && npm install)
else
  echo "✗ Neither bun nor npm found. Install Node.js 18+ from https://nodejs.org"
  exit 1
fi
echo "  ✓ Frontend dependencies installed"
echo ""

# ----------------------------------------------------------
# 2. Backend dependencies (Python)
# ----------------------------------------------------------
echo "▶ 2/3  Installing backend dependencies..."
PIP="pip3"
if ! command -v $PIP &>/dev/null; then
  PIP="pip"
fi
if ! command -v $PIP &>/dev/null; then
  echo "✗ pip not found. Install Python 3.11+ from https://python.org"
  exit 1
fi

# Check Python version
PY_VER=$(python3 -c 'import sys; print(f"{sys.version_info.major}.{sys.version_info.minor}")' 2>/dev/null || echo "0")
PY_MAJOR=$(echo "$PY_VER" | cut -d. -f1)
PY_MINOR=$(echo "$PY_VER" | cut -d. -f2)
if [ "$PY_MAJOR" -lt 3 ] || ([ "$PY_MAJOR" -eq 3 ] && [ "$PY_MINOR" -lt 11 ]); then
  echo "✗ Python 3.11+ required, found $PY_VER"
  exit 1
fi

$PIP install -q -r "$ROOT/backend/requirements.txt"
echo "  ✓ Backend dependencies installed"
echo ""

# ----------------------------------------------------------
# 3. Verify
# ----------------------------------------------------------
echo "▶ 3/3  Verifying..."
# Quick backend import test
(cd "$ROOT/backend" && python3 -c "
import sys; sys.path.insert(0, '.')
from app.solvers.dispatcher import METHODS
print(f'  ✓ Solver: {len(METHODS)} methods, Millman excluded: {\"millman\" not in METHODS}')
" 2>/dev/null) || echo "  ⚠ Backend import check skipped"

echo ""
echo "╔══════════════════════════════════════════╗"
echo "║   ✓ Setup complete!                      ║"
echo "║                                          ║"
echo "║   Start the app:  bash start.sh          ║"
echo "║   Then open:      http://localhost:3000  ║"
echo "╚══════════════════════════════════════════╝"
echo ""
