import express from 'express';
import axios from 'axios';
import chalk from 'chalk';
import config from '../config.js';
import db from './database.js';
import registry from './pluginLoader.js';
import { exportSessionString } from './session.js';

function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderDashboardHtml(botState) {
  const connected = botState.connected;
  const uptimeSec = Math.floor((Date.now() - botState.startedAt) / 1000);
  const statusBadge = connected
    ? '<span class="badge ok">● Connected</span>'
    : '<span class="badge warn">● Waiting to Link</span>';

  const rawPfx = db.data.settings.prefix || config.prefix;
  const cmdPfx = /[a-zA-Z0-9]$/.test(rawPfx) ? `${rawPfx} ` : rawPfx;
  const authCard = connected
    ? `
      <div class="card">
        <h2>✅ Bot Linked & Active</h2>
        <p class="muted">Your WhatsApp account is connected. To persist this session across cloud redeploys (Render, Koyeb, Heroku, Railway), send <code>${escapeHtml(cmdPfx)}session</code> (or reply <code>session</code> to a bot message) in WhatsApp to receive your <code>SESSION_ID</code> privately in your DM.</p>
      </div>`
    : `
      <div class="card">
        <h2>🔗 Link WhatsApp (Cloud PaaS Pairing)</h2>
        <p class="muted">No terminal access needed! Enter your WhatsApp number in international format (digits only, e.g. <code>2348012345678</code>) to get an 8-digit pairing code, or scan the QR code below.</p>
        ${
          config.webPanelPassword
            ? '<label>Panel Password</label><input id="pwd" type="password" placeholder="Enter WEB_PASSWORD" />'
            : ''
        }
        <label>WhatsApp Phone Number (with country code)</label>
        <div class="row">
          <input id="phone" type="tel" value="${escapeHtml(config.pairingNumber || config.ownerNumbers[0] || '')}" placeholder="2349019991381" />
          <button id="pairBtn" onclick="requestCode()">Get Pairing Code</button>
        </div>
        <div id="codeBox" class="code-box hidden">
          <div class="muted">Enter this code in WhatsApp → Linked Devices → Link with phone number:</div>
          <div id="codeVal" class="code-val"></div>
          <button class="secondary" onclick="copyCode()">Copy Code</button>
        </div>
        <div id="errBox" class="err hidden"></div>

        <div id="qrWrap" class="qr-wrap hidden">
          <h3>Or Scan QR Code</h3>
          <img id="qrImg" alt="WhatsApp QR Code" />
          <p class="muted">Auto-refreshes every few seconds while awaiting scan.</p>
        </div>
      </div>`;

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${escapeHtml(config.botName)} — Cloud Status & Pairing</title>
  <style>
    :root { --bg:#0b1020; --card:#131b31; --border:#253154; --text:#eef2ff; --muted:#94a3b8; --accent:#22c55e; --warn:#f59e0b; }
    * { box-sizing:border-box; font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif; }
    body { margin:0; background:var(--bg); color:var(--text); min-height:100vh; display:flex; justify-content:center; padding:24px; }
    .wrap { width:100%; max-width:680px; }
    .header { display:flex; justify-content:space-between; align-items:center; gap:12px; margin-bottom:20px; flex-wrap:wrap; }
    h1 { margin:0; font-size:1.5rem; }
    h2 { margin:0 0 10px; font-size:1.15rem; }
    h3 { margin:16px 0 8px; font-size:1rem; }
    .badge { padding:6px 12px; border-radius:999px; font-size:0.85rem; font-weight:600; }
    .badge.ok { background:rgba(34,197,94,.15); color:#4ade80; border:1px solid rgba(34,197,94,.35); }
    .badge.warn { background:rgba(245,158,11,.15); color:#fbbf24; border:1px solid rgba(245,158,11,.35); }
    .card { background:var(--card); border:1px solid var(--border); border-radius:14px; padding:20px; margin-bottom:16px; }
    .grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(130px,1fr)); gap:12px; }
    .stat { background:#0d1428; border:1px solid var(--border); border-radius:10px; padding:12px; }
    .stat .k { font-size:.75rem; color:var(--muted); text-transform:uppercase; }
    .stat .v { font-size:1.15rem; font-weight:700; margin-top:4px; }
    .muted { color:var(--muted); font-size:.9rem; line-height:1.5; }
    label { display:block; font-size:.85rem; color:var(--muted); margin:12px 0 6px; }
    .row { display:flex; gap:10px; flex-wrap:wrap; }
    input { flex:1; min-width:200px; background:#0b1020; color:var(--text); border:1px solid var(--border); border-radius:10px; padding:11px 14px; font-size:1rem; }
    button { background:var(--accent); color:#052e16; border:0; border-radius:10px; padding:11px 18px; font-weight:700; cursor:pointer; font-size:.95rem; }
    button.secondary { background:#1e293b; color:var(--text); margin-top:10px; }
    button:disabled { opacity:.6; cursor:not-allowed; }
    .code-box { margin-top:16px; background:#081726; border:1px solid rgba(34,197,94,.4); border-radius:12px; padding:16px; text-align:center; }
    .code-val { font-size:2rem; letter-spacing:4px; font-weight:800; color:#4ade80; margin:10px 0; font-family:monospace; }
    .err { margin-top:12px; padding:10px 12px; border-radius:10px; background:rgba(239,68,68,.15); color:#fca5a5; border:1px solid rgba(239,68,68,.35); font-size:.9rem; }
    .qr-wrap { margin-top:18px; text-align:center; padding-top:14px; border-top:1px solid var(--border); }
    .qr-wrap img { width:240px; height:240px; background:#fff; padding:10px; border-radius:12px; }
    .hidden { display:none; }
    code { background:#0b1020; padding:2px 6px; border-radius:5px; color:#93c5fd; }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="header">
      <h1>⚡ ${escapeHtml(config.botName)}</h1>
      ${statusBadge}
    </div>

    <div class="card">
      <div class="grid">
        <div class="stat"><div class="k">Mode</div><div class="v">${escapeHtml(db.data.settings.mode.toUpperCase())}</div></div>
        <div class="stat"><div class="k">Prefix</div><div class="v">${escapeHtml(db.data.settings.prefix)}</div></div>
        <div class="stat"><div class="k">Commands</div><div class="v">${registry.plugins.length}</div></div>
        <div class="stat"><div class="k">Uptime</div><div class="v">${uptimeSec}s</div></div>
      </div>
    </div>

    ${authCard}
  </div>

  <script>
    async function requestCode() {
      const btn = document.getElementById('pairBtn');
      const phone = (document.getElementById('phone')?.value || '').replace(/[^0-9]/g, '');
      const password = document.getElementById('pwd')?.value || '';
      const errBox = document.getElementById('errBox');
      const codeBox = document.getElementById('codeBox');
      errBox.classList.add('hidden');
      if (phone.length < 7) {
        errBox.textContent = 'Enter a valid phone number with country code (e.g. 2348012345678).';
        errBox.classList.remove('hidden');
        return;
      }
      btn.disabled = true;
      btn.textContent = 'Requesting...';
      try {
        const res = await fetch('/api/pair', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ phone, password })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to generate pairing code');
        document.getElementById('codeVal').textContent = data.code;
        codeBox.classList.remove('hidden');
      } catch (e) {
        errBox.textContent = e.message;
        errBox.classList.remove('hidden');
      } finally {
        btn.disabled = false;
        btn.textContent = 'Get Pairing Code';
      }
    }

    function copyCode() {
      const val = document.getElementById('codeVal')?.textContent || '';
      if (val) navigator.clipboard?.writeText(val.replace(/-/g, ''));
    }

    async function pollStatus() {
      try {
        const res = await fetch('/api/status');
        const data = await res.json();
        if (data.connected && !${connected ? 'true' : 'false'}) {
          location.reload();
          return;
        }
        const qrWrap = document.getElementById('qrWrap');
        const qrImg = document.getElementById('qrImg');
        if (qrWrap && qrImg && data.qr && !data.connected) {
          qrImg.src = 'https://api.qrserver.com/v1/create-qr-code/?size=260x260&data=' + encodeURIComponent(data.qr);
          qrWrap.classList.remove('hidden');
        }
      } catch {}
    }
    if (!${connected ? 'true' : 'false'}) {
      pollStatus();
      setInterval(pollStatus, 5000);
    }
  </script>
</body>
</html>`;
}

/**
 * Creates the Express app for Cloud PaaS health checks, status dashboard, and browser Pairing Code / QR linking.
 */
export function createWebApp(botState, hooks = {}) {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  app.get('/', (_req, res) => {
    res.type('html').send(renderDashboardHtml(botState));
  });

  app.get('/health', (_req, res) => {
    res.status(200).json({ ok: true, connected: botState.connected });
  });

  app.get('/api/status', (_req, res) => {
    res.json({
      bot: config.botName,
      version: config.version,
      connected: botState.connected,
      mode: db.data.settings.mode,
      prefix: db.data.settings.prefix,
      uptimeSeconds: Math.floor((Date.now() - botState.startedAt) / 1000),
      pluginsLoaded: registry.plugins.length,
      commandsRun: db.data.stats.commandsRun,
      qr: botState.connected ? null : botState.latestQr || null,
    });
  });

  app.post('/api/pair', async (req, res) => {
    try {
      if (config.webPanelPassword && req.body?.password !== config.webPanelPassword) {
        return res.status(401).json({ error: 'Invalid WEB_PASSWORD.' });
      }
      if (botState.connected) {
        return res.status(400).json({ error: 'Bot is already linked and connected.' });
      }
      const phone = String(req.body?.phone || '').replace(/[^0-9]/g, '');
      if (phone.length < 7 || phone.length > 16) {
        return res.status(400).json({ error: 'Provide a valid phone number in international format (digits only).' });
      }
      if (typeof hooks.requestPairingCode !== 'function') {
        return res.status(503).json({ error: 'WhatsApp socket is initializing. Retry in a few seconds.' });
      }
      const code = await hooks.requestPairingCode(phone);
      const formatted = code?.match(/.{1,4}/g)?.join('-') || code;
      return res.json({ code: formatted, raw: code });
    } catch (err) {
      return res.status(500).json({ error: err.message || 'Failed to request pairing code.' });
    }
  });

  // Protected SESSION_ID export endpoint (only enabled when WEB_PASSWORD is set)
  app.post('/api/session', (req, res) => {
    if (!config.webPanelPassword) {
      return res.status(403).json({
        error: 'Set WEB_PASSWORD in your environment to export SESSION_ID over HTTP, or use the .session command in WhatsApp.',
      });
    }
    if (req.body?.password !== config.webPanelPassword) {
      return res.status(401).json({ error: 'Invalid WEB_PASSWORD.' });
    }
    try {
      const sessionId = exportSessionString();
      return res.json({ sessionId });
    } catch (err) {
      return res.status(404).json({ error: err.message });
    }
  });

  return app;
}

/**
 * Starts the Express web server and optional self-ping keep-alive for free Cloud PaaS tiers (Render, Koyeb, etc.).
 */
export function startWebServer(botState, hooks = {}) {
  const app = createWebApp(botState, hooks);
  const host = '0.0.0.0';

  const server = app.listen(config.port, host, () => {
    console.log(chalk.cyan(`[SERVER] Cloud PaaS dashboard & /health listening on http://${host}:${config.port}`));
  });

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.warn(chalk.yellow(`[SERVER] Port ${config.port} already in use — skipping web server.`));
    } else {
      console.error('[SERVER] Error:', err.message);
    }
  });

  // Optional self-ping keep-alive (auto-detects RENDER_EXTERNAL_URL, KOYEB_PUBLIC_DOMAIN, or APP_URL)
  const rawUrl = (config.appUrl || '').trim().replace(/\/+$/, '');
  const keepAliveBase = rawUrl ? (/^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`) : '';
  let keepAliveTimer = null;
  if (keepAliveBase) {
    const pingUrl = `${keepAliveBase}/health`;
    console.log(chalk.cyan(`[KEEP-ALIVE] Pinging ${pingUrl} every 4 minutes to prevent PaaS idle sleep.`));
    keepAliveTimer = setInterval(() => {
      axios.get(pingUrl, { timeout: 10_000 }).catch(() => {});
    }, 4 * 60 * 1000);
    if (keepAliveTimer.unref) keepAliveTimer.unref();
  }

  return { app, server, keepAliveTimer };
}
