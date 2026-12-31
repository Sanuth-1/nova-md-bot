import os from 'node:os';
import config from '../config.js';
import db from '../lib/database.js';

function formatUptime(ms) {
  const sec = Math.floor(ms / 1000);
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return [d && `${d}d`, h && `${h}h`, m && `${m}m`, `${s}s`].filter(Boolean).join(' ');
}

const CATEGORY_ICONS = {
  General: '📌',
  Group: '👥',
  Media: '🎨',
  Downloader: '📥',
  'AI & Tools': '🤖',
  'Fun & Games': '🎮',
  Owner: '👑',
};

export const commands = [
  {
    name: 'menu',
    aliases: ['help', 'list', 'commands'],
    category: 'General',
    description: 'Display all available commands or details for a specific command',
    usage: '[command_name]',
    async execute(_sock, m, { registry, startedAt }) {
      const p = m.prefix;

      // Detailed help for one command: Sanuth menu kick
      if (m.args[0]) {
        const cleanedArg = m.args[0].toLowerCase().replace(new RegExp(`^${(m.rawPrefix || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i'), '').trim();
        const target = registry.get(cleanedArg || m.args[0]);
        if (!target) {
          return m.reply(`❓ Command *${m.args[0]}* not found. Use *${p}menu* to list all commands.`);
        }
        const aliases = target.aliases.length ? target.aliases.map((a) => `${p}${a}`).join(', ') : 'None';
        const perms = [
          target.ownerOnly && 'Owner',
          target.sudoOnly && 'Sudo',
          target.groupOnly && 'Group Only',
          target.adminOnly && 'Group Admin',
          target.botAdminOnly && 'Bot Admin',
        ].filter(Boolean);

        return m.reply(
          `📖 *Command Info: ${p}${target.name}*\n\n` +
            `• *Category:* ${target.category}\n` +
            `• *Description:* ${target.description}\n` +
            `• *Usage:* \`${p}${target.name}${target.usage ? ' ' + target.usage : ''}\`\n` +
            `• *Aliases:* ${aliases}\n` +
            `• *Permissions:* ${perms.length ? perms.join(', ') : 'Everyone'}`
        );
      }

      const grouped = registry.getByCategory();
      const uptime = formatUptime(Date.now() - (startedAt || Date.now()));
      const memMB = (process.memoryUsage().rss / 1024 / 1024).toFixed(1);

      let out =
        `╭━━━〔 ⚡ *${config.botName}* ⚡ 〕━━━╮\n` +
        `┃ 👤 *User:* ${m.pushName}\n` +
        `┃ 👑 *Owner:* ${config.ownerName}\n` +
        `┃ ⚙️ *Mode:* ${db.data.settings.mode.toUpperCase()}\n` +
        `┃ 🔣 *Prefix:* [ ${m.rawPrefix || p.trim()} ] or _Reply to Bot_\n` +
        `┃ ⏱️ *Uptime:* ${uptime}\n` +
        `┃ 💾 *RAM:* ${memMB} MB\n` +
        `┃ 🧩 *Commands:* ${registry.plugins.length}\n` +
        `╰━━━━━━━━━━━━━━━━━━━━━━━╯\n`;

      for (const [cat, list] of grouped.entries()) {
        const icon = CATEGORY_ICONS[cat] || '✨';
        out += `\n╭──〔 ${icon} *${cat.toUpperCase()}* 〕──\n`;
        for (const cmd of list) {
          out += `│ ▸ ${p}${cmd.name}${cmd.usage ? ` _${cmd.usage}_` : ''}\n`;
        }
        out += `╰──────────────────\n`;
      }

      out += `\n💡 _Tip: Type *${p}menu <command>* for details, or reply directly to any of my messages with a command!_`;
      await m.reply(out);
    },
  },
  {
    name: 'ping',
    aliases: ['speed', 'latency'],
    category: 'General',
    description: 'Check bot response speed',
    async execute(sock, m) {
      const start = Date.now();
      const sent = await m.reply('🏓 Pinging...');
      const latency = Date.now() - start;
      await sock.sendMessage(m.chat, {
        text: `🏓 *Pong!*\n⚡ Response Speed: *${latency} ms*`,
        edit: sent.key,
      });
    },
  },
  {
    name: 'alive',
    aliases: ['runtime', 'uptime', 'bot'],
    category: 'General',
    description: 'Check if the bot is online and view system stats',
    async execute(_sock, m, { registry, startedAt }) {
      const uptime = formatUptime(Date.now() - (startedAt || Date.now()));
      const memUsed = (process.memoryUsage().rss / 1024 / 1024).toFixed(1);
      const totalMem = (os.totalmem() / 1024 / 1024 / 1024).toFixed(1);

      await m.reply(
        `⚡ *${config.botName} is Alive & Running!*\n\n` +
          `• *Version:* v${config.version}\n` +
          `• *Uptime:* ${uptime}\n` +
          `• *Mode:* ${db.data.settings.mode.toUpperCase()}\n` +
          `• *Prefix:* \`${m.prefix}\`\n` +
          `• *Commands:* ${registry.plugins.length}\n` +
          `• *Commands Run:* ${db.data.stats.commandsRun}\n` +
          `• *RAM:* ${memUsed} MB / ${totalMem} GB\n` +
          `• *Platform:* ${os.platform()} (${os.arch()})\n\n` +
          `Type *${m.prefix}menu* to explore commands.`
      );
    },
  },
  {
    name: 'owner',
    aliases: ['creator', 'dev'],
    category: 'General',
    description: 'Get the bot owner contact card',
    async execute(sock, m) {
      const ownerNum = config.ownerNumbers[0];
      if (!ownerNum) {
        return m.reply(`👑 *Bot Owner:* ${config.ownerName}\n(Set OWNER_NUMBER in .env to share contact card)`);
      }

      const vcard =
        'BEGIN:VCARD\n' +
        'VERSION:3.0\n' +
        `FN:${config.ownerName}\n` +
        `ORG:${config.botName};\n` +
        `TEL;type=CELL;type=VOICE;waid=${ownerNum}:+${ownerNum}\n` +
        'END:VCARD';

      await sock.sendMessage(
        m.chat,
        {
          contacts: {
            displayName: config.ownerName,
            contacts: [{ vcard }],
          },
        },
        { quoted: m.raw }
      );
    },
  },
];
