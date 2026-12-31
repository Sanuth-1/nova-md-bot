import fs from 'node:fs';
import readline from 'node:readline';
import { Boom } from '@hapi/boom';
import express from 'express';
import pino from 'pino';
import chalk from 'chalk';
import qrcode from 'qrcode-terminal';
import makeWASocket, {
  Browsers,
  DisconnectReason,
  fetchLatestBaileysVersion,
  isJidStatusBroadcast,
  makeCacheableSignalKeyStore,
  useMultiFileAuthState,
} from '@whiskeysockets/baileys';

import config from './config.js';
import db from './lib/database.js';
import registry from './lib/pluginLoader.js';
import { serializeMessage } from './lib/serialize.js';
import { handleAntiLink, handleGroupParticipantsUpdate } from './lib/groupEvents.js';
import { AUTH_DIR, restoreSessionFromEnv } from './lib/session.js';

const AUTO_REACT_EMOJIS = ['🔥', '⚡', '✨', '👍', '❤️', '😂', '🤖', '💎', '🎯', '🙌'];

const botState = {
  startedAt: Date.now(),
  connected: false,
  user: null,
};

function parseCliArgs() {
  const args = process.argv.slice(2);
  let authMethod = config.authMethod;
  let pairingNumber = config.pairingNumber;

  for (const arg of args) {
    if (arg === '--qr') authMethod = 'qr';
    if (arg === '--pairing' || arg === '--pair') authMethod = 'pairing';
    if (arg.startsWith('--pair=')) {
      authMethod = 'pairing';
      pairingNumber = arg.split('=')[1].replace(/[^0-9]/g, '');
    }
  }

  return { authMethod, pairingNumber };
}

function askQuestion(promptText) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
    });
    rl.question(promptText, (answer) => {
      rl.close();
      resolve(answer.trim());
    });
  });
}

function startHealthServer() {
  const app = express();
  app.get('/', (_req, res) => {
    res.json({
      bot: config.botName,
      version: config.version,
      status: botState.connected ? 'connected' : 'connecting',
      mode: db.data.settings.mode,
      prefix: db.data.settings.prefix,
      uptimeSeconds: Math.floor((Date.now() - botState.startedAt) / 1000),
      pluginsLoaded: registry.plugins.length,
      commandsRun: db.data.stats.commandsRun,
    });
  });

  app.get('/health', (_req, res) => res.status(200).send('OK'));

  const server = app.listen(config.port, () => {
    console.log(chalk.cyan(`[SERVER] Health endpoint listening on port ${config.port}`));
  });

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.warn(chalk.yellow(`[SERVER] Port ${config.port} already in use — skipping health server.`));
    } else {
      console.error('[SERVER] Error:', err.message);
    }
  });

  return server;
}

function printBanner() {
  console.log(
    chalk.magentaBright(`
╔══════════════════════════════════════════════╗
║   ⚡ ${config.botName.padEnd(38)} ║
║   WhatsApp Multi-Device Bot (Baileys v7)     ║
╚══════════════════════════════════════════════╝`)
  );
}

let pairingRequested = false;

async function startBot() {
  const { authMethod, pairingNumber: initialPairingNumber } = parseCliArgs();
  let pairingNumber = initialPairingNumber;

  const restored = restoreSessionFromEnv(config.sessionId);
  if (restored) {
    console.log(chalk.green('[SESSION] Restored WhatsApp session from SESSION_ID environment variable.'));
  }

  fs.mkdirSync(AUTH_DIR, { recursive: true });
  const { state, saveCreds } = await useMultiFileAuthState(AUTH_DIR);

  const logger = pino({ level: config.logLevel });

  let version;
  try {
    const latest = await fetchLatestBaileysVersion();
    version = latest.version;
    console.log(chalk.gray(`[WA] Using WhatsApp Web v${version.join('.')}`));
  } catch {
    console.warn(chalk.yellow('[WA] Could not fetch latest WA version, using bundled default.'));
  }

  // Ask for phone number interactively if using pairing mode and no creds/number exist yet
  if (!state.creds.registered && authMethod === 'pairing' && !pairingNumber) {
    if (process.stdin.isTTY) {
      const input = await askQuestion(
        chalk.yellow('\n📱 Enter your WhatsApp number with country code (e.g. 2348012345678), or leave blank for QR code: ')
      );
      pairingNumber = input.replace(/[^0-9]/g, '');
    } else {
      console.log(
        chalk.yellow(
          '[AUTH] AUTH_METHOD=pairing but PAIRING_NUMBER is empty in non-interactive terminal. Falling back to QR code.'
        )
      );
    }
  }

  const usePairing = !state.creds.registered && authMethod === 'pairing' && Boolean(pairingNumber);

  const sock = makeWASocket({
    version,
    logger,
    auth: {
      creds: state.creds,
      keys: makeCacheableSignalKeyStore(state.keys, logger),
    },
    browser: Browsers.ubuntu('Chrome'),
    markOnlineOnConnect: true,
    generateHighQualityLinkPreview: true,
    syncFullHistory: false,
    defaultQueryTimeoutMs: 60_000,
  });

  sock.ev.on('creds.update', saveCreds);

  // Request 8-digit pairing code after short socket handshake delay
  if (usePairing && !pairingRequested) {
    pairingRequested = true;
    setTimeout(async () => {
      try {
        const code = await sock.requestPairingCode(pairingNumber);
        const formatted = code?.match(/.{1,4}/g)?.join('-') || code;
        console.log(chalk.bgGreen.black.bold(`\n 🔑 YOUR WHATSAPP PAIRING CODE:  ${formatted} `));
        console.log(
          chalk.cyan(
            '👉 On WhatsApp: Settings → Linked Devices → Link a Device → "Link with phone number instead"\n'
          )
        );
      } catch (err) {
        pairingRequested = false;
        console.error(chalk.red('[AUTH] Failed to request pairing code:'), err.message);
      }
    }, 3000);
  }

  sock.ev.on('connection.update', async (update) => {
    const { connection, lastDisconnect, qr } = update;

    if (qr && !usePairing) {
      console.log(chalk.cyan('\n📲 Scan this QR code in WhatsApp → Linked Devices → Link a Device:\n'));
      qrcode.generate(qr, { small: true });
    }

    if (connection === 'open') {
      botState.connected = true;
      botState.user = sock.user;
      pairingRequested = false;
      console.log(
        chalk.greenBright(
          `\n✅ ${config.botName} connected as ${sock.user?.name || 'WhatsApp Bot'} (${sock.user?.id})\n` +
            `   Prefix: "${db.data.settings.prefix}" | Mode: ${db.data.settings.mode.toUpperCase()} | Commands: ${registry.plugins.length}`
        )
      );

      // Notify owner once on startup (in own DM)
      if (config.ownerNumbers.length > 0) {
        const ownerJid = `${config.ownerNumbers[0]}@s.whatsapp.net`;
        sock
          .sendMessage(ownerJid, {
            text:
              `⚡ *${config.botName} is Online!*\n\n` +
              `• *Prefix:* \`${db.data.settings.prefix}\`\n` +
              `• *Mode:* ${db.data.settings.mode.toUpperCase()}\n` +
              `• *Commands Loaded:* ${registry.plugins.length}\n\n` +
              `Type *${db.data.settings.prefix}menu* to see all commands.`,
          })
          .catch(() => {});
      }
    }

    if (connection === 'close') {
      botState.connected = false;
      const statusCode = new Boom(lastDisconnect?.error)?.output?.statusCode;
      const shouldReconnect = statusCode !== DisconnectReason.loggedOut;

      console.log(
        chalk.yellow(`[WA] Connection closed (code: ${statusCode || 'unknown'}). Reconnecting: ${shouldReconnect}`)
      );

      if (shouldReconnect) {
        setTimeout(() => startBot(), 3000);
      } else {
        console.log(
          chalk.red(
            '[WA] Session logged out. Delete the auth_info/ folder and restart to pair or scan QR again.'
          )
        );
      }
    }
  });

  // Incoming messages
  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return;

    for (const rawMsg of messages) {
      try {
        if (!rawMsg.message) continue;

        const remoteJid = rawMsg.key?.remoteJid || '';

        // Handle WhatsApp Status updates (Auto View / Auto Like)
        if (isJidStatusBroadcast(remoteJid)) {
          if (db.data.settings.autoViewStatus && !rawMsg.key.fromMe) {
            await sock.readMessages([rawMsg.key]).catch(() => {});
            if (db.data.settings.autoLikeStatus && rawMsg.key.participant) {
              await sock
                .sendMessage(
                  remoteJid,
                  {
                    react: {
                      text: db.data.settings.autoLikeEmoji || '❤️',
                      key: rawMsg.key,
                    },
                  },
                  { statusJidList: [rawMsg.key.participant] }
                )
                .catch(() => {});
            }
          }
          continue;
        }

        // Ignore broadcast / newsletter channels
        if (remoteJid.endsWith('@newsletter') || remoteJid.endsWith('@broadcast')) continue;

        db.data.stats.messagesHandled += 1;

        const m = await serializeMessage(sock, rawMsg);
        if (!m) continue;

        // Auto-read incoming messages if enabled
        if (db.data.settings.autoRead && !m.fromMe) {
          sock.readMessages([m.key]).catch(() => {});
        }

        // Auto-react to incoming messages if enabled
        if (db.data.settings.autoReact && !m.fromMe && m.body) {
          const emoji = AUTO_REACT_EMOJIS[Math.floor(Math.random() * AUTO_REACT_EMOJIS.length)];
          m.react(emoji).catch(() => {});
        }

        // Anti-Link enforcement in groups
        const blockedByAntiLink = await handleAntiLink(sock, m);
        if (blockedByAntiLink) continue;

        // Dispatch command or active interactive game listener
        await registry.dispatch(sock, m, { startedAt: botState.startedAt });
      } catch (err) {
        console.error('[MSG] Handler error:', err.message);
      }
    }
  });

  // Group join / leave events (Welcome & Goodbye)
  sock.ev.on('group-participants.update', async (update) => {
    try {
      await handleGroupParticipantsUpdate(sock, update);
    } catch (err) {
      console.error('[GROUP_UPDATE] Error:', err.message);
    }
  });
}

async function main() {
  printBanner();
  const count = await registry.loadAll();
  console.log(chalk.green(`[PLUGINS] Loaded ${count} commands across ${registry.getByCategory().size} categories.`));

  startHealthServer();
  await startBot();
}

process.on('SIGINT', () => {
  db.saveSync();
  process.exit(0);
});

process.on('SIGTERM', () => {
  db.saveSync();
  process.exit(0);
});

process.on('unhandledRejection', (reason) => {
  console.error('[UNHANDLED REJECTION]', reason);
});

main().catch((err) => {
  console.error(chalk.red('[FATAL] Startup failed:'), err);
  process.exit(1);
});
