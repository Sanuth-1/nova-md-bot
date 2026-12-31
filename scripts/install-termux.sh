#!/data/data/com.termux/files/usr/bin/bash
set -euo pipefail

REPO_URL="${REPO_URL:-https://github.com/Sanuth-1/nova-md-bot.git}"
INSTALL_DIR="${INSTALL_DIR:-$HOME/sanuth-bot}"

echo "=================================================="
echo "  ⚡ Sanuth WhatsApp Bot — Android Termux Setup"
echo "=================================================="

echo "📦 Updating Termux packages..."
pkg update -y && pkg upgrade -y

echo "📦 Installing nodejs-lts, git, ffmpeg, python, curl..."
pkg install -y nodejs-lts git ffmpeg python curl

echo "📦 Installing yt-dlp (for YouTube / IG / FB downloaders)..."
pip install --upgrade yt-dlp || echo "⚠️  Skipped yt-dlp (optional — TikTok & other commands still work)."

# Acquire Android wake lock so Termux stays alive in background
if command -v termux-wake-lock >/dev/null 2>&1; then
  termux-wake-lock || true
  echo "🔋 Enabled termux-wake-lock to keep the bot alive with screen off."
fi

# Clone or update repository
if [ -f "./package.json" ] && grep -q '"nova-md-bot"' ./package.json; then
  INSTALL_DIR="$(pwd)"
else
  if [ -d "$INSTALL_DIR/.git" ]; then
    echo "🔄 Updating existing repository in $INSTALL_DIR..."
    git -C "$INSTALL_DIR" pull --ff-only
  else
    echo "📥 Cloning repository into $INSTALL_DIR..."
    git clone "$REPO_URL" "$INSTALL_DIR"
  fi
  cd "$INSTALL_DIR"
fi

echo "📦 Installing Node dependencies..."
npm install --omit=dev --omit=optional

if [ ! -f ".env" ]; then
  cp .env.example .env
  echo ""
  echo "⚙️  Let's configure your Sanuth bot (.env):"
  read -r -p "👑 Enter Owner WhatsApp number (e.g. 2348012345678): " OWNER_NUM </dev/tty || OWNER_NUM=""
  read -r -p "🔗 Link method [pairing/qr] (default: pairing): " AUTH_M </dev/tty || AUTH_M="pairing"
  AUTH_M="${AUTH_M:-pairing}"
  PAIR_NUM=""
  if [ "$AUTH_M" = "pairing" ]; then
    read -r -p "📱 Enter WhatsApp number to pair (default: same as owner): " PAIR_NUM </dev/tty || PAIR_NUM=""
    PAIR_NUM="${PAIR_NUM:-$OWNER_NUM}"
  fi

  OWNER_NUM="$(echo "$OWNER_NUM" | tr -cd '0-9')"
  PAIR_NUM="$(echo "$PAIR_NUM" | tr -cd '0-9')"

  sed -i "s|^OWNER_NUMBER=.*|OWNER_NUMBER=${OWNER_NUM}|" .env
  sed -i "s|^AUTH_METHOD=.*|AUTH_METHOD=${AUTH_M}|" .env
  sed -i "s|^PAIRING_NUMBER=.*|PAIRING_NUMBER=${PAIR_NUM}|" .env
  echo "✅ Saved configuration to $INSTALL_DIR/.env"
fi

echo ""
echo "🚀 Starting Sanuth Bot now! (Press Ctrl+C anytime to stop; run 'cd $INSTALL_DIR && npm start' to restart)"
exec npm start
