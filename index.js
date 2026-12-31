import fs from 'node:fs';
import readline from 'node:readline';
import { Boom } from '@hapi/boom';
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
import { startWebServer } from './lib/webServer.js';

const AUTO_REACT_EMOJIS = ['🔥', '⚡', '✨', '👍', '❤️', '😂', '🤖', '💎', '🎯', '🙌'];

const botState = {
  startedAt: Date.now(),
  connected: false,
  user: null,
  latestQr: null,
  activeSock: null,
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

function printBanner() {
  console.log(
    chalk.magentaBright(`
╔══════════════════════════════════════════════╗
║   ⚡ ${config.botName.padEnd(38)} ║
║   WhatsApp Multi-Device Bot (Baileys v7)     ║
╚══════════════════════════════════════════════╝`)
  );
}

const msgStore = new Map();
function rememberMessage(keyId, message) {
  if (!keyId || !message) return;
  msgStore.set(keyId, message);
  if (msgStore.size > 500) {
    const oldestKey = msgStore.keys().next().value;
    msgStore.delete(oldestKey);
  }
}

const processedIds = new Set();
function markProcessed(id) {
  if (!id) return true;
  if (processedIds.has(id)) return false;
  processedIds.add(id);
  if (processedIds.size > 1000) {
    const first = processedIds.values().next().value;
    processedIds.delete(first);
  }
  return true;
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

  // Ask for phone number interactively if using pairing mode in a local/VPS/Termux TTY
  if (!state.creds.registered && authMethod === 'pairing' && !pairingNumber) {
    if (process.stdin.isTTY) {
      const input = await askQuestion(
        chalk.yellow('\n📱 Enter your WhatsApp number with country code (e.g. 2349019991381), or leave blank for QR/Web Pairing: ')
      );
      pairingNumber = input.replace(/[^0-9]/g, '');
    } else {
      console.log(
        chalk.cyan(
          `[AUTH] Headless Cloud PaaS mode detected. Open http://0.0.0.0:${config.port} (your app URL) to link via Pairing Code or QR Code, or set SESSION_ID / PAIRING_NUMBER.`
        )
      );
    }
  }

  const useEnvPairing = !state.creds.registered && authMethod === 'pairing' && Boolean(pairingNumber);

  // Use Baileys 7.3+ native reconnect engine (`autoConnect: false` + `sock.connect()`)
  // so post-pairing `515` restarts happen immediately in memory on the same authState!
  const sock = makeWASocket({
    version,
    logger,
    autoConnect: false,
    auth: {
      creds: state.creds,
      keys: makeCacheableSignalKeyStore(state.keys, logger),
    },
    browser: Browsers.ubuntu('Chrome'),
    markOnlineOnConnect: true,
    generateHighQualityLinkPreview: true,
    syncFullHistory: false,
    defaultQueryTimeoutMs: 60_000,
    getMessage: async (key) => {
      return msgStore.get(key?.id) || undefined;
    },
  });

  botState.activeSock = sock;

  // Serialize creds writes so rapid pair-success updates never race
  let saveChain = Promise.resolve();
  sock.ev.on('creds.update', () => {
    saveChain = saveChain.then(() => saveCreds()).catch((err) => {
      console.error('[AUTH] Failed to save creds:', err.message);
    });
  });

  sock.ev.on('connection.update', async (update) => {
    const { connection, lastDisconnect, qr } = update;

    if (qr) {
      botState.latestQr = qr;

      // Request pairing code right when the Noise handshake is ready (first QR event)
      if (useEnvPairing && !state.creds.registered && !pairingRequested) {
        pairingRequested = true;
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
      } else if (!useEnvPairing) {
        console.log(chalk.cyan('\n📲 Scan this QR code in WhatsApp → Linked Devices → Link a Device (or open the web dashboard):\n'));
        qrcode.generate(qr, { small: true });
      }
    }

    if (connection === 'open') {
      botState.connected = true;
      botState.latestQr = null;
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
        const curPrefix = db.data.settings.prefix;
        const cmdPrefix = /[a-zA-Z0-9]$/.test(curPrefix) ? `${curPrefix} ` : curPrefix;
        sock
          .sendMessage(ownerJid, {
            text:
              `⚡ *${config.botName} is Online!*\n\n` +
              `• *Prefix:* \`${curPrefix}\` _(or reply directly to my messages)_\n` +
              `• *Mode:* ${db.data.settings.mode.toUpperCase()}\n` +
              `• *Commands Loaded:* ${registry.plugins.length}\n\n` +
              `Type *${cmdPrefix}menu* (or reply *menu* to this message) to see all commands.`,
          })
          .catch(() => {});
      }
    }

    if (connection === 'close') {
      botState.connected = false;
      const statusCode = new Boom(lastDisconnect?.error)?.output?.statusCode;

      if (statusCode === DisconnectReason.restartRequired) {
        console.log(chalk.cyan('[WA] Pairing accepted (code: 515) — completing login automatically...'));
        return;
      }

      if (statusCode === DisconnectReason.loggedOut) {
        pairingRequested = false;
        console.log(chalk.red('[WA] Session logged out (code: 401).'));
        if (!config.sessionId) {
          try {
            fs.rmSync(AUTH_DIR, { recursive: true, force: true });
            console.log(chalk.yellow('[WA] Automatically cleared stale auth_info/. Restart with `npm start` to pair again.'));
          } catch {
            console.log(chalk.yellow('[WA] Delete auth_info/ and restart with `npm start` to pair again.'));
          }
        } else {
          console.log(chalk.yellow('[WA] Clear or regenerate SESSION_ID and restart to pair again.'));
        }
        return;
      }

      console.log(
        chalk.yellow(`[WA] Connection closed (code: ${statusCode || 'unknown'}). Baileys will reconnect automatically...`)
      );
    }
  });

  // Incoming messages
  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify' && type !== 'append') return;

    const nowSec = Math.floor(Date.now() / 1000);

    for (const rawMsg of messages) {
      try {
        if (!rawMsg.message) continue;

        rememberMessage(rawMsg.key?.id, rawMsg.message);

        // For 'append' sync events, only process fresh self-sent messages from the last 20 seconds
        if (type === 'append') {
          const ts = Number(rawMsg.messageTimestamp || 0);
          if (!rawMsg.key?.fromMe || !ts || Math.abs(nowSec - ts) > 20) continue;
        }

        if (!markProcessed(rawMsg.key?.id)) continue;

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

        const m = await serializeMessage(sock, rawMsg, {
          getStoredMessage: (id) => msgStore.get(id),
        });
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

        if (m.isCmd && m.command) {
          console.log(chalk.gray(`[CMD] ${m.senderNumber} (${m.isGroup ? 'group' : 'dm'}) -> ${m.command}`));
        }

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

  // Start the connection after all listeners are attached
  sock.connect().catch((err) => {
    console.error(chalk.red('[WA] Connection ended:'), err?.message || err);
  });
}

async function main() {
  printBanner();
  const count = await registry.loadAll();
  console.log(chalk.green(`[PLUGINS] Loaded ${count} commands across ${registry.getByCategory().size} categories.`));

  startWebServer(botState, {
    requestPairingCode: async (phone) => {
      if (!botState.activeSock) throw new Error('WhatsApp socket is not ready yet.');
      return await botState.activeSock.requestPairingCode(phone);
    },
  });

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
