#!/usr/bin/env bash
set -euo pipefail

REPO_URL="${REPO_URL:-https://github.com/Sanuth-1/nova-md-bot.git}"
INSTALL_DIR="${INSTALL_DIR:-$HOME/sanuth-bot}"

echo "=================================================="
echo "  ⚡ Sanuth WhatsApp Bot — Ubuntu/Debian VPS Setup"
echo "=================================================="

SUDO=""
if [ "$(id -u)" -ne 0 ] && command -v sudo >/dev/null 2>&1; then
  SUDO="sudo"
fi

echo "📦 Updating packages and installing git, curl, ffmpeg, python3..."
$SUDO apt-get update -y
$SUDO apt-get install -y git curl ca-certificates ffmpeg python3

# Install Node.js 22 if missing or older than v20
NEED_NODE=1
if command -v node >/dev/null 2>&1; then
  NODE_MAJOR="$(node -v | sed 's/v//' | cut -d. -f1)"
  if [ "$NODE_MAJOR" -ge 20 ]; then
    NEED_NODE=0
    echo "✅ Node.js $(node -v) already installed."
  fi
fi

if [ "$NEED_NODE" -eq 1 ]; then
  echo "📦 Installing Node.js 22 LTS..."
  curl -fsSL https://deb.nodesource.com/setup_22.x | $SUDO -E bash -
  $SUDO apt-get install -y nodejs
fi

# Install yt-dlp for YouTube / IG / FB downloaders
if ! command -v yt-dlp >/dev/null 2>&1; then
  echo "📦 Installing yt-dlp..."
  $SUDO curl -fsSL https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp -o /usr/local/bin/yt-dlp
  $SUDO chmod a+rx /usr/local/bin/yt-dlp
fi

# Install PM2 for 24/7 background process management
if ! command -v pm2 >/dev/null 2>&1; then
  echo "📦 Installing PM2 process manager..."
  $SUDO npm install -g pm2
fi

# Clone or update repository
if [ -f "./package.json" ] && grep -q '"nova-md-bot"' ./package.json; then
  INSTALL_DIR="$(pwd)"
  echo "📁 Using current directory: $INSTALL_DIR"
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
npm install --omit=dev

# Interactive .env setup if not already present
if [ ! -f ".env" ]; then
  cp .env.example .env
  echo ""
  echo "⚙️  Let's configure your Sanuth bot (.env):"
  read -r -p "👑 Enter Owner WhatsApp number (international format, e.g. 2348012345678): " OWNER_NUM </dev/tty || OWNER_NUM=""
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
echo "=================================================="
echo "  🚀 Setup complete!"
echo "=================================================="
echo "  1) First time linking? Run in foreground to see your Pairing Code / QR:"
echo "       cd $INSTALL_DIR && npm start"
echo ""
echo "  2) Once WhatsApp says 'Connected', press Ctrl+C and keep it running 24/7 with PM2:"
echo "       cd $INSTALL_DIR && pm2 start ecosystem.config.cjs && pm2 save && pm2 startup"
echo "=================================================="
