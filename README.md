# ⚡ Sanuth — WhatsApp Multi-Device Group & Utility Bot

A modular, fast, Levanter / Queen Anita–style **WhatsApp Multi-Device (MD) Bot** built with **Node.js 22 (ESM)** and **`@whiskeysockets/baileys` v7**.

---

## ✨ Features

- **Flexible Triggers:** Run commands by prefixing with **`Sanuth`** (case-insensitive, e.g. `Sanuth menu`, `sanuth kick @user`, `Sanuth sticker`) **OR by replying directly to any message from the bot** without any prefix (e.g. reply `menu`, `ping`, `ai hello`).
- **Dual Authentication:** Link via **8-digit Pairing Code** (no second device needed!) or **QR Code**, plus portable `SESSION_ID` export for cloud PaaS hosts.
- **Modular Plugin System:** Drop new `.js` files into `plugins/` and run `Sanuth reload` without restarting.
- **👥 Group Admin & Protection:** `.kick`, `.add`, `.promote`, `.demote`, `.tagall`, `.hidetag`, `.mute`, `.unmute`, `.antilink` (`delete` / `warn` / `kick`), `.welcome`, `.goodbye`, `.warn`, `.resetwarn`, `.warnings`, `.groupinfo`, `.link`, `.revoke`, `.setname`, `.setdesc`, `.listadmins`
- **🎨 Stickers & Media:** `.sticker` / `.s` (image & animated video stickers with custom EXIF pack/author), `.take` / `.steal`, `.toimg`, `.vv` (view-once saver to chat or DM), `.getpp`
- **📥 Media Downloaders:** `.play` / `.song` (YouTube MP3), `.video` / `.ytmp4`, `.yts`, `.tiktok` / `.tt` (no watermark + audio mode), `.ig`, `.fb`
- **🤖 AI & Utilities:** `.ai` / `.gpt` / `.gemini` (supports Gemini, OpenAI, or zero-config free fallback), `.tts` (voice notes), `.translate`, `.weather`, `.lyrics`, `.wiki`, `.define`, `.calc`, `.shorturl`, `.qr`
- **🎮 Fun & Games:** Interactive 2-player `.tictactoe`, live `.trivia`, `.truth`, `.dare`, `.td`, `.joke`, `.quote`, `.fact`, `.meme`, `.ship`, `.8ball`, `.flip`, `.roll`
- **👑 Owner & Auto Features:** `.mode public/private`, `.sudo`, `.ban`/`.unban`, `.autoreact`, `.autostatus`, `.autolike`, `.autoread`, `.broadcast`, `.join`, `.leave`, `.setprefix`, `.setppbot`, `.reload`, `.session`

---

## 🚀 Quick Start (VPS / Local / Panel / Termux)

### 1. Prerequisites
- **Node.js 20+** (Node 22 recommended)
- **`ffmpeg`** (for `.sticker`, `.toimg`, and audio conversion)
- **`yt-dlp`** (optional, required for `.play`, `.video`, `.ig`, `.fb`)

**Ubuntu / Debian VPS:**
```bash
sudo apt update && sudo apt install -y ffmpeg python3
sudo curl -L https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp -o /usr/local/bin/yt-dlp
sudo chmod a+rx /usr/local/bin/yt-dlp
```

**Termux (Android):**
```bash
pkg update && pkg upgrade -y
pkg install -y nodejs git ffmpeg python
pip install yt-dlp
```

### 2. Configure `.env`
```bash
cp .env.example .env
nano .env
```
Set your `OWNER_NUMBER` (international format without `+`, e.g. `2348012345678`) and `PAIRING_NUMBER`.

### 3. Install & Run
```bash
npm install
npm start
```

- **Pairing Code mode (default):** Set `AUTH_METHOD=pairing` and `PAIRING_NUMBER=2348012345678` (or run `node index.js --pair=2348012345678`). Enter the 8-digit code in **WhatsApp → Settings → Linked Devices → Link a Device → Link with phone number instead**.
- **QR Code mode:** Set `AUTH_METHOD=qr` (or run `node index.js --qr`) and scan the terminal QR code.

---

## 🖥️ Hosting Guides (Panel, VPS, Termux & Cloud PaaS)

### 1. 🎛️ Bot Hosting Panels (KataBump, Bot-Hosting.net, SillyDev, Pterodactyl)
Works on any Node.js 20/22 Pterodactyl panel **without root access**:
1. Create a **Node.js** server on your panel (choose **Node 20** or **Node 22** under the **Startup** tab).
2. Either:
   - **GitHub deploy (easiest):** Paste `https://github.com/Sanuth-1/nova-md-bot` in your panel's Git Repository field, OR
   - **ZIP upload (KataBump / File Manager):** Download this repo as a ZIP from GitHub → upload & unarchive in the panel's **Files** tab, OR
   - **Self-hosted Pterodactyl admins:** Import [`panel/egg-sanuth-bot.json`](panel/egg-sanuth-bot.json) directly in Pterodactyl Admin → Nests → Import Egg.
3. Set Startup File to **`index.js`** (or Startup Command to `npm start`).
4. Add a `.env` file (or use the panel's **Variables / Environment** tab):
   ```env
   BOT_NAME=Sanuth
   PREFIX=Sanuth
   OWNER_NUMBER=2348012345678
   AUTH_METHOD=pairing
   PAIRING_NUMBER=2348012345678
   ```
5. Click **Start** → copy the **8-digit Pairing Code** printed in the console → enter it in **WhatsApp → Linked Devices → Link with phone number instead**!

---

### 2. 🖥️ Linux VPS (Ubuntu / Debian) — 1-Command Setup
Run this single command on any fresh Ubuntu/Debian VPS (installs Node.js 22, `ffmpeg`, `yt-dlp`, `pm2`, clones the bot, and guides you through `.env`):
```bash
curl -fsSL https://raw.githubusercontent.com/Sanuth-1/nova-md-bot/main/scripts/install-vps.sh | bash
```
Then link once in foreground (`npm start`) and run 24/7 with PM2:
```bash
cd ~/sanuth-bot
pm2 start ecosystem.config.cjs
pm2 save && pm2 startup
```

Or deploy via Docker Compose:
```bash
docker compose up -d --build
docker compose logs -f
```

---

### 3. 📱 Android Termux — 1-Command Setup
> **Important:** Install **Termux from [F-Droid](https://f-droid.org/packages/com.termux/)** (not Google Play Store, which is outdated).

Open Termux and run:
```bash
pkg install -y curl && curl -fsSL https://raw.githubusercontent.com/Sanuth-1/nova-md-bot/main/scripts/install-termux.sh | bash
```
The script installs `nodejs-lts`, `git`, `ffmpeg`, `python`, `yt-dlp`, enables `termux-wake-lock` (so Android won't kill the bot when your screen locks), configures `.env`, and starts **Sanuth** immediately!

---

### 4. ☁️ Cloud PaaS Hosting (Render, Koyeb, Railway, Heroku, Fly.io)

Sanuth includes a built-in **Web Status & Browser Pairing Dashboard** (`/`), a `/health` probe endpoint, automatic `RENDER_EXTERNAL_URL` / `KOYEB_PUBLIC_DOMAIN` / `APP_URL` self-ping keep-alive, and portable `SESSION_ID` restoration so it stays logged in across cloud redeploys.

#### Step-by-Step Cloud Pairing Workflow (Zero Terminal Required)
1. Deploy the repository to any Cloud PaaS below (set `OWNER_NUMBER` and optionally `WEB_PASSWORD`).
2. Open your deployed app URL (e.g. `https://nova-md-bot.onrender.com`) in your browser.
3. Enter your WhatsApp number (e.g. `2348012345678`) and click **Get Pairing Code** (or scan the live QR code shown on the page).
4. Once connected, send **`Sanuth session`** (or reply `session` to any bot message) in WhatsApp — it will DM you a `NOVA-MD~...` session string.
5. Paste that string into your platform's **`SESSION_ID`** environment variable so the bot reconnects automatically after restarts or redeploys!

- **Render (`render.yaml`):** New → Blueprint → select repo → set `OWNER_NUMBER`.
- **Koyeb (`Dockerfile`):** Create Service → GitHub → Docker builder → Port `3000`, health check `/health`.
- **Railway (`railway.json`):** New Project → Deploy from GitHub Repo → set `OWNER_NUMBER`.
- **Heroku (`app.json` + `heroku.yml`):** Uses `container` stack automatically (`ffmpeg` + `yt-dlp` included).
- **Fly.io (`fly.toml`):** `fly launch --no-deploy && fly secrets set OWNER_NUMBER=... && fly deploy`.

---

## 💸 Where to Host for Free

| Category | Provider | Free Allowance | Card Needed? | Notes |
| --- | --- | --- | --- | --- |
| **Bot Panel** | **[KataBump](https://katabump.com)** | 308 MB RAM, 716 MB Disk, Node.js | **No** | Free renewal click every 4 days in dashboard |
| **Bot Panel** | **[Bot-Hosting.net](https://bot-hosting.net)** | 24/7 Pterodactyl Node.js panel | **No** | Deploy from GitHub; renew with free daily coins |
| **Bot Panel** | **[SillyDev](https://sillydev.co.uk)** | 24/7 Node.js bot hosting | **No** | Free Pterodactyl panel tier |
| **Phone (Local)** | **[Termux (F-Droid)](https://f-droid.org/packages/com.termux/)** | Your Android phone | **No** | 100% free forever; uses `termux-wake-lock` |
| **Always-Free VPS** | **[Oracle Cloud Free Tier](https://www.oracle.com/cloud/free/)** | 2 Arm OCPUs + 12 GB RAM + 200 GB disk | Yes (verification only) | Best 24/7 forever VPS; runs PM2 or Docker easily |
| **Always-Free VPS** | **[Google Cloud Free Tier](https://cloud.google.com/free)** | 1 `e2-micro` VM (1 GB RAM, 30 GB disk) | Yes (verification only) | Must pick US region (`us-west1`/`us-central1`/`us-east1`) |
| **Cloud PaaS** | **[Render](https://render.com)** | 750 hrs/mo free Docker web service | **No** | Sleeps after 15m idle — ping `/health` with free [UptimeRobot](https://uptimerobot.com) |
| **Cloud PaaS** | **[Koyeb](https://www.koyeb.com)** | 1 free Docker instance (512 MB RAM) | Varies | Scales to zero after 1h idle; set `SESSION_ID` |

---

## 🧩 Adding Your Own Plugins

Create a new file in `plugins/`, e.g. `plugins/hello.js`:
```js
export const commands = [
  {
    name: 'hello',
    aliases: ['hi'],
    category: 'General',
    description: 'Say hello!',
    async execute(sock, m) {
      await m.reply(`👋 Hello, *${m.pushName}*!`);
    },
  },
];
```
Then send `.reload` in WhatsApp — no restart required!

---

## ⚠️ Disclaimer
This bot uses the unofficial WhatsApp Web multi-device library (`@whiskeysockets/baileys`). Avoid spamming or mass unsolicited broadcasting to reduce the risk of account bans.
