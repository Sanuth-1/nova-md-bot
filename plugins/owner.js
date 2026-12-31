import db from '../lib/database.js';
import config from '../config.js';
import { jidToNumber, numberToJid } from '../lib/serialize.js';
import { exportSessionString } from '../lib/session.js';

function resolveSingleNumber(m, idx = 0) {
  if (m.mentionedJid?.length) return jidToNumber(m.mentionedJid[0]);
  if (m.quoted?.senderNumber) return m.quoted.senderNumber;
  if (m.args[idx]) return m.args[idx].replace(/[^0-9]/g, '');
  return '';
}

export const commands = [
  {
    name: 'mode',
    category: 'Owner',
    description: 'Switch bot between public and private mode',
    usage: '<public|private>',
    ownerOnly: true,
    async execute(_sock, m) {
      const mode = (m.args[0] || '').toLowerCase();
      if (!['public', 'private'].includes(mode)) {
        return m.reply(`⚙️ Current mode: *${db.data.settings.mode.toUpperCase()}*\nUsage: \`${m.prefix}mode public\` or \`${m.prefix}mode private\``);
      }
      db.data.settings.mode = mode;
      db.save();
      await m.reply(`✅ Bot mode switched to *${mode.toUpperCase()}*.`);
    },
  },
  {
    name: 'setprefix',
    category: 'Owner',
    description: 'Change the bot command prefix live (word or symbol)',
    usage: '<prefix>',
    ownerOnly: true,
    async execute(_sock, m) {
      const next = m.args[0];
      if (!next || next.length > 20) {
        return m.reply(`⚠️ Provide a 1–20 character prefix (word or symbol). Example: *${m.prefix}setprefix Sanuth* or *${m.prefix}setprefix .*`);
      }
      db.data.settings.prefix = next;
      db.save();
      const spaced = /[a-zA-Z0-9]$/.test(next) ? `${next} ` : next;
      await m.reply(`✅ Prefix updated to \`${next}\`. Try *${spaced}menu* (or reply to me with *menu*)!`);
    },
  },
  {
    name: 'sudo',
    category: 'Owner',
    description: 'Manage sudo users (add, del, list)',
    usage: '<add|del|list> [@user]',
    ownerOnly: true,
    async execute(_sock, m) {
      const action = (m.args[0] || 'list').toLowerCase();
      if (action === 'list') {
        const list = db.data.sudo;
        if (!list.length) return m.reply('👑 No extra sudo users configured.');
        return m.reply(
          `👑 *Sudo Users (${list.length})*\n\n` + list.map((n, i) => `${i + 1}. @${n}`).join('\n'),
          { mentions: list.map(numberToJid) }
        );
      }

      const num = resolveSingleNumber(m, 1);
      if (!num) return m.reply(`⚠️ Tag/reply to a user or provide a number.\nExample: \`${m.prefix}sudo add @user\``);

      if (action === 'add') {
        if (!db.data.sudo.includes(num)) {
          db.data.sudo.push(num);
          db.save();
        }
        return m.reply(`✅ Added @${num} to *Sudo* users.`, { mentions: [numberToJid(num)] });
      }
      if (action === 'del' || action === 'remove') {
        db.data.sudo = db.data.sudo.filter((n) => n !== num);
        db.save();
        return m.reply(`🗑️ Removed @${num} from *Sudo* users.`, { mentions: [numberToJid(num)] });
      }
      return m.reply(`⚠️ Usage: \`${m.prefix}sudo add|del|list @user\``);
    },
  },
  {
    name: 'ban',
    category: 'Owner',
    description: 'Ban a user from using bot commands',
    usage: '@user / reply',
    sudoOnly: true,
    async execute(_sock, m) {
      const num = resolveSingleNumber(m);
      if (!num) return m.reply(`⚠️ Tag or reply to a user to ban.`);
      if (db.isOwner(num)) return m.reply('🔒 You cannot ban the bot owner.');

      if (!db.data.banned.includes(num)) {
        db.data.banned.push(num);
        db.save();
      }
      await m.reply(`🚫 Banned @${num} from using ${config.botName}.`, { mentions: [numberToJid(num)] });
    },
  },
  {
    name: 'unban',
    category: 'Owner',
    description: 'Unban a previously banned user',
    usage: '@user / reply',
    sudoOnly: true,
    async execute(_sock, m) {
      const num = resolveSingleNumber(m);
      if (!num) return m.reply(`⚠️ Tag or reply to a user to unban.`);
      db.data.banned = db.data.banned.filter((n) => n !== num);
      db.save();
      await m.reply(`✅ Unbanned @${num}.`, { mentions: [numberToJid(num)] });
    },
  },
  {
    name: 'autoreact',
    category: 'Owner',
    description: 'Toggle automatic emoji reactions on incoming messages',
    usage: '<on|off>',
    ownerOnly: true,
    async execute(_sock, m) {
      const val = (m.args[0] || '').toLowerCase();
      if (!['on', 'off'].includes(val)) {
        return m.reply(`✨ Auto-React is currently *${db.data.settings.autoReact ? 'ON' : 'OFF'}*. Use \`on\` or \`off\`.`);
      }
      db.data.settings.autoReact = val === 'on';
      db.save();
      await m.reply(`✅ Auto-React turned *${val.toUpperCase()}*.`);
    },
  },
  {
    name: 'autostatus',
    aliases: ['autoview'],
    category: 'Owner',
    description: 'Toggle auto-viewing WhatsApp statuses',
    usage: '<on|off>',
    ownerOnly: true,
    async execute(_sock, m) {
      const val = (m.args[0] || '').toLowerCase();
      if (!['on', 'off'].includes(val)) {
        return m.reply(`👀 Auto-View Status is *${db.data.settings.autoViewStatus ? 'ON' : 'OFF'}*. Use \`on\` or \`off\`.`);
      }
      db.data.settings.autoViewStatus = val === 'on';
      db.save();
      await m.reply(`✅ Auto-View Status turned *${val.toUpperCase()}*.`);
    },
  },
  {
    name: 'autolike',
    category: 'Owner',
    description: 'Toggle auto-liking WhatsApp statuses (optional emoji)',
    usage: '<on|off> [emoji]',
    ownerOnly: true,
    async execute(_sock, m) {
      const val = (m.args[0] || '').toLowerCase();
      if (!['on', 'off'].includes(val)) {
        return m.reply(
          `❤️ Auto-Like Status is *${db.data.settings.autoLikeStatus ? 'ON' : 'OFF'}* (Emoji: ${db.data.settings.autoLikeEmoji}).`
        );
      }
      db.data.settings.autoLikeStatus = val === 'on';
      if (m.args[1]) db.data.settings.autoLikeEmoji = m.args[1];
      db.save();
      await m.reply(
        `✅ Auto-Like Status turned *${val.toUpperCase()}* (Emoji: ${db.data.settings.autoLikeEmoji}).`
      );
    },
  },
  {
    name: 'autoread',
    category: 'Owner',
    description: 'Toggle auto blue-ticking incoming messages',
    usage: '<on|off>',
    ownerOnly: true,
    async execute(_sock, m) {
      const val = (m.args[0] || '').toLowerCase();
      if (!['on', 'off'].includes(val)) {
        return m.reply(`☑️ Auto-Read is *${db.data.settings.autoRead ? 'ON' : 'OFF'}*. Use \`on\` or \`off\`.`);
      }
      db.data.settings.autoRead = val === 'on';
      db.save();
      await m.reply(`✅ Auto-Read turned *${val.toUpperCase()}*.`);
    },
  },
  {
    name: 'broadcast',
    aliases: ['bc', 'bcgc'],
    category: 'Owner',
    description: 'Broadcast a message to all groups the bot is in',
    usage: '<message>',
    ownerOnly: true,
    async execute(sock, m) {
      if (!m.text) return m.reply(`⚠️ Provide a message to broadcast.\nExample: *${m.prefix}broadcast Hello everyone!*`);

      const groups = await sock.groupFetchAllParticipating();
      const jids = Object.keys(groups);
      if (!jids.length) return m.reply('ℹ️ The bot is not in any groups.');

      await m.reply(`📢 Broadcasting to *${jids.length}* groups...`);
      let sent = 0;
      for (const jid of jids) {
        try {
          await sock.sendMessage(jid, {
            text: `📢 *BROADCAST FROM ${config.botName}*\n\n${m.text}`,
          });
          sent++;
          await new Promise((r) => setTimeout(r, 700)); // gentle rate limit
        } catch {
          // skip failed group
        }
      }
      await m.reply(`✅ Broadcast sent to *${sent}/${jids.length}* groups.`);
    },
  },
  {
    name: 'join',
    category: 'Owner',
    description: 'Join a WhatsApp group using an invite link',
    usage: '<invite_link>',
    ownerOnly: true,
    async execute(sock, m) {
      const match = m.text.match(/chat\.whatsapp\.com\/([0-9A-Za-z]{20,24})/i);
      if (!match) return m.reply('⚠️ Please provide a valid WhatsApp group invite link.');
      const res = await sock.groupAcceptInvite(match[1]);
      await m.reply(`✅ Successfully joined group! (${res || 'Pending admin approval'})`);
    },
  },
  {
    name: 'leave',
    aliases: ['left'],
    category: 'Owner',
    description: 'Make the bot leave the current group',
    groupOnly: true,
    ownerOnly: true,
    async execute(sock, m) {
      await m.reply(`👋 Goodbye everyone! *${config.botName}* is leaving.`);
      await sock.groupLeave(m.chat);
    },
  },
  {
    name: 'setppbot',
    category: 'Owner',
    description: 'Update the bot profile picture (reply to an image)',
    ownerOnly: true,
    async execute(sock, m) {
      const hasImg = m.type === 'imageMessage' || m.quoted?.type === 'imageMessage';
      if (!hasImg) return m.reply('⚠️ Reply to or send an image with this command.');
      const media = m.type === 'imageMessage' ? await m.download() : await m.quoted.download();
      await sock.updateProfilePicture(m.botJid, media.buffer);
      await m.reply('✅ Bot profile picture updated!');
    },
  },
  {
    name: 'reload',
    category: 'Owner',
    description: 'Hot-reload all plugins without restarting the bot',
    ownerOnly: true,
    async execute(_sock, m, { registry }) {
      const count = await registry.loadAll();
      await m.reply(`🔄 Reloaded *${count}* commands across *${registry.getByCategory().size}* categories.`);
    },
  },
  {
    name: 'session',
    category: 'Owner',
    description: 'Export your SESSION_ID string privately to your DM (for cloud PaaS deploys)',
    ownerOnly: true,
    async execute(sock, m) {
      const sessionStr = exportSessionString();
      const targetDm = m.isGroup ? m.sender : m.chat;
      await sock.sendMessage(targetDm, {
        text:
          `🔐 *YOUR ${config.botName} SESSION_ID*\n` +
          `⚠️ *KEEP THIS SECRET! Anyone with this string can access your WhatsApp.*\n\n` +
          `Paste this into your \`SESSION_ID\` environment variable on Render, Koyeb, or Heroku:`,
      });
      await sock.sendMessage(targetDm, { text: sessionStr });
      if (m.isGroup) {
        await m.reply('🔐 Session string sent privately to your DM!');
      }
    },
  },
];
