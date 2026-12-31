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

## 🖥️ Hosting Guides

### Pterodactyl / Bot Panel (Katabump, Bot-Hosting, etc.)
1. Upload the files or connect your GitHub repository.
2. Select **Node.js 20+** as the startup egg (`npm start` or `node index.js`).
3. Set `OWNER_NUMBER`, `AUTH_METHOD=pairing`, and `PAIRING_NUMBER` in your `.env` or panel environment variables.
4. Start the server and copy the 8-digit pairing code from the console.

### VPS with PM2 (24/7 uptime)
```bash
npm install -g pm2
pm2 start ecosystem.config.cjs
pm2 save
pm2 startup
```

### Docker / Docker Compose
```bash
docker compose up -d --build
docker compose logs -f
```

### ☁️ Cloud PaaS Hosting (Render, Koyeb, Railway, Heroku, Fly.io)

NOVA-MD includes a built-in **Web Status & Browser Pairing Dashboard** (`/`), a `/health` probe endpoint, automatic `RENDER_EXTERNAL_URL` / `KOYEB_PUBLIC_DOMAIN` / `APP_URL` self-ping keep-alive, and portable `SESSION_ID` restoration so it stays logged in across cloud redeploys.

#### Step-by-Step Cloud Pairing Workflow (Zero Terminal Required)
1. Deploy the repository to any Cloud PaaS below (set `OWNER_NUMBER` and optionally `WEB_PASSWORD`).
2. Open your deployed app URL (e.g. `https://nova-md-bot.onrender.com`) in your browser.
3. Enter your WhatsApp number (e.g. `2348012345678`) and click **Get Pairing Code** (or scan the live QR code shown on the page).
4. Once connected, send **`.session`** to the bot in WhatsApp — it will DM you a `NOVA-MD~...` session string.
5. Paste that string into your platform's **`SESSION_ID`** environment variable so the bot reconnects automatically after restarts or redeploys!

#### Render (Blueprint — `render.yaml`)
1. Push this repo to GitHub.
2. In Render Dashboard, click **New → Blueprint** and select your repo (`render.yaml` is auto-detected).
3. Set `OWNER_NUMBER` (and `WEB_PASSWORD` if desired) and deploy.
4. Render's `RENDER_EXTERNAL_URL` is auto-detected for `/health` keep-alive.

#### Koyeb (`Dockerfile`)
1. In Koyeb Dashboard, click **Create Service → GitHub**, select your repo, and choose **Docker** builder (`Dockerfile`).
2. Set Port `3000`, health check path `/health`, and env vars `OWNER_NUMBER` (plus `SESSION_ID` after first link).
3. `KOYEB_PUBLIC_DOMAIN` is auto-detected for keep-alive.

#### Railway (`railway.json`)
1. In Railway, click **New Project → Deploy from GitHub Repo** (`railway.json` auto-selects `Dockerfile` and `/health`).
2. Add `OWNER_NUMBER` (and `SESSION_ID` after first link) in **Variables** and generate a public domain to open the pairing dashboard.

#### Heroku (`app.json` + `heroku.yml`)
1. Uses the `container` stack via `heroku.yml` + `Dockerfile` (so `ffmpeg` and `yt-dlp` work out of the box).
2. Deploy via Heroku Git/GitHub or `heroku stack:set container && git push heroku main`, set `OWNER_NUMBER`, `APP_URL`, and `SESSION_ID`.

#### Fly.io (`fly.toml`)
```bash
fly launch --no-deploy
fly secrets set OWNER_NUMBER=2348012345678 WEB_PASSWORD=yourpassword
fly deploy
```
After linking via the browser dashboard, save your `SESSION_ID`:
```bash
fly secrets set SESSION_ID="NOVA-MD~..."
```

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
