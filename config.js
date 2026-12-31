import dotenv from 'dotenv';
dotenv.config({ override: true });

const parseBool = (val, fallback = false) => {
  if (val === undefined || val === '') return fallback;
  return ['true', '1', 'yes', 'on'].includes(String(val).trim().toLowerCase());
};

const parseNumbers = (val) => {
  if (!val) return [];
  return String(val)
    .split(',')
    .map((n) => n.replace(/[^0-9]/g, ''))
    .filter(Boolean);
};

// Ignore system shell $PREFIX paths (e.g. Termux's /data/data/com.termux/files/usr)
const rawEnvPrefix = process.env.BOT_PREFIX || process.env.PREFIX || '';
const safeEnvPrefix =
  rawEnvPrefix && !rawEnvPrefix.includes('/com.termux/') && !rawEnvPrefix.startsWith('/usr')
    ? rawEnvPrefix
    : '';

export const config = {
  botName: process.env.BOT_NAME || 'Sanuth',
  ownerName: process.env.OWNER_NAME || 'Sanuth',
  ownerNumbers: parseNumbers(process.env.OWNER_NUMBER || ''),
  prefix: safeEnvPrefix || 'Sanuth',
  mode: (process.env.MODE || 'public').toLowerCase() === 'private' ? 'private' : 'public',
  authMethod: (process.env.AUTH_METHOD || 'pairing').toLowerCase(), // 'pairing' | 'qr'
  pairingNumber: (process.env.PAIRING_NUMBER || '').replace(/[^0-9]/g, ''),
  sessionId: process.env.SESSION_ID || '',
  stickerPack: process.env.STICKER_PACK || process.env.BOT_NAME || 'Sanuth',
  stickerAuthor: process.env.STICKER_AUTHOR || process.env.OWNER_NAME || 'Sanuth',
  autoViewStatus: parseBool(process.env.AUTO_VIEW_STATUS, true),
  autoLikeStatus: parseBool(process.env.AUTO_LIKE_STATUS, false),
  autoLikeEmoji: process.env.AUTO_LIKE_EMOJI || '❤️',
  autoReact: parseBool(process.env.AUTO_REACT, false),
  autoRead: parseBool(process.env.AUTO_READ, false),
  maxWarnings: Math.max(1, parseInt(process.env.MAX_WARNINGS || '3', 10) || 3),
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  openaiApiKey: process.env.OPENAI_API_KEY || '',
  port: parseInt(process.env.PORT || '3000', 10) || 3000,
  appUrl: process.env.APP_URL || process.env.RENDER_EXTERNAL_URL || process.env.KOYEB_PUBLIC_DOMAIN || '',
  webPanelPassword: process.env.WEB_PASSWORD || '',
  timezone: process.env.TIMEZONE || 'Africa/Lagos',
  logLevel: process.env.LOG_LEVEL || 'silent',
  version: '1.0.0',
  repoUrl: 'https://github.com/Sanuth-1/nova-md-bot',
};

export default config;
