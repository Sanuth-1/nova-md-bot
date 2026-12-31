#!/usr/bin/env bash
set -euo pipefail

if [ ! -f ".env" ]; then
  echo "⚙️  Creating .env from .env.example..."
  cp .env.example .env
  echo "👉 Edit .env to set OWNER_NUMBER and PAIRING_NUMBER, then re-run ./start.sh"
fi

if [ ! -d "node_modules" ]; then
  echo "📦 Installing dependencies..."
  npm install
fi

exec npm start -- "$@"
