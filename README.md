# ⚡ NOVA-MD — WhatsApp Multi-Device Group & Utility Bot

A modular, fast, Levanter / Queen Anita–style **WhatsApp Multi-Device (MD) Bot** built with **Node.js 22 (ESM)** and **`@whiskeysockets/baileys` v7**.

---

## ✨ Features

- **Dual Authentication:** Link via **8-digit Pairing Code** (no second device needed!) or **QR Code**, plus portable `SESSION_ID` export for cloud PaaS hosts.
- **Modular Plugin System:** Drop new `.js` files into `plugins/` and run `.reload` without restarting.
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

### Cloud PaaS (Render / Koyeb)
1. Link your WhatsApp once locally or on a panel.
2. Send `.session` to the bot — it will DM you a `NOVA-MD~...` session string.
3. Deploy this repo using the included `Dockerfile` and set `SESSION_ID=NOVA-MD~...` and `OWNER_NUMBER=...` in your host's environment variables.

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
