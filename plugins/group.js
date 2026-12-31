import db from '../lib/database.js';
import config from '../config.js';
import { jidToNumber, numberToJid } from '../lib/serialize.js';

/**
 * Resolves target user JIDs from mentions, quoted message, or numeric argument.
 */
function resolveTargets(m) {
  if (m.mentionedJid?.length) return m.mentionedJid;
  if (m.quoted?.sender) return [m.quoted.sender];
  if (m.args[0]) {
    const clean = m.args[0].replace(/[^0-9]/g, '');
    if (clean.length >= 7) return [numberToJid(clean)];
  }
  return [];
}

export const commands = [
  {
    name: 'kick',
    aliases: ['remove'],
    category: 'Group',
    description: 'Remove a member from the group',
    usage: '@user / reply',
    groupOnly: true,
    adminOnly: true,
    botAdminOnly: true,
    async execute(sock, m) {
      const targets = resolveTargets(m);
      if (!targets.length) return m.reply(`⚠️ Tag or reply to the user to kick.\nExample: *${m.prefix}kick @user*`);

      const safeTargets = targets.filter((j) => j !== m.botJid && j !== m.botLid);
      if (!safeTargets.length) return m.reply('😅 I cannot kick myself.');

      await sock.groupParticipantsUpdate(m.chat, safeTargets, 'remove');
      await m.reply(
        `👢 Removed ${safeTargets.map((j) => `@${jidToNumber(j)}`).join(', ')} from the group.`,
        { mentions: safeTargets }
      );
    },
  },
  {
    name: 'add',
    aliases: ['invite'],
    category: 'Group',
    description: 'Add a user to the group by phone number',
    usage: '<number>',
    groupOnly: true,
    adminOnly: true,
    botAdminOnly: true,
    async execute(sock, m) {
      const num = (m.args[0] || '').replace(/[^0-9]/g, '');
      if (num.length < 7) {
        return m.reply(`⚠️ Provide a phone number with country code.\nExample: *${m.prefix}add 2348012345678*`);
      }

      const jid = numberToJid(num);
      const res = await sock.groupParticipantsUpdate(m.chat, [jid], 'add');
      const status = res?.[0]?.status;
      if (status === '403') {
        const code = await sock.groupInviteCode(m.chat);
        return m.reply(
          `🔒 *@${num}* has private group settings. Share this invite link instead:\nhttps://chat.whatsapp.com/${code}`,
          { mentions: [jid] }
        );
      }
      await m.reply(`✅ Added @${num} to the group.`, { mentions: [jid] });
    },
  },
  {
    name: 'promote',
    aliases: ['admin'],
    category: 'Group',
    description: 'Promote a member to group admin',
    usage: '@user / reply',
    groupOnly: true,
    adminOnly: true,
    botAdminOnly: true,
    async execute(sock, m) {
      const targets = resolveTargets(m);
      if (!targets.length) return m.reply(`⚠️ Tag or reply to a user.\nExample: *${m.prefix}promote @user*`);

      await sock.groupParticipantsUpdate(m.chat, targets, 'promote');
      await m.reply(
        `👑 Promoted ${targets.map((j) => `@${jidToNumber(j)}`).join(', ')} to *Group Admin*!`,
        { mentions: targets }
      );
    },
  },
  {
    name: 'demote',
    aliases: ['unadmin'],
    category: 'Group',
    description: 'Demote a group admin to regular member',
    usage: '@user / reply',
    groupOnly: true,
    adminOnly: true,
    botAdminOnly: true,
    async execute(sock, m) {
      const targets = resolveTargets(m);
      if (!targets.length) return m.reply(`⚠️ Tag or reply to an admin.\nExample: *${m.prefix}demote @user*`);

      await sock.groupParticipantsUpdate(m.chat, targets, 'demote');
      await m.reply(
        `⬇️ Demoted ${targets.map((j) => `@${jidToNumber(j)}`).join(', ')} from admin.`,
        { mentions: targets }
      );
    },
  },
  {
    name: 'tagall',
    aliases: ['everyone', 'all'],
    category: 'Group',
    description: 'Mention everyone in the group with an optional announcement',
    usage: '[message]',
    groupOnly: true,
    adminOnly: true,
    async execute(sock, m) {
      const metadata = await m.getGroupMetadata();
      const participants = metadata.participants.map((p) => p.id);
      const header = m.text || 'Attention everyone!';

      const lines = participants.map((id, i) => `${i + 1}. @${jidToNumber(id)}`).join('\n');
      const text =
        `📢 *GROUP ANNOUNCEMENT*\n` +
        `💬 *Message:* ${header}\n` +
        `👥 *Members:* ${participants.length}\n\n` +
        lines;

      await sock.sendMessage(m.chat, { text, mentions: participants }, { quoted: m.raw });
    },
  },
  {
    name: 'hidetag',
    aliases: ['tag', 'htag'],
    category: 'Group',
    description: 'Send a message that silently tags all group members',
    usage: '<message>',
    groupOnly: true,
    adminOnly: true,
    async execute(sock, m) {
      const metadata = await m.getGroupMetadata();
      const participants = metadata.participants.map((p) => p.id);
      const message = m.text || m.quoted?.text || '📢 Attention everyone!';

      await sock.sendMessage(m.chat, { text: message, mentions: participants });
    },
  },
  {
    name: 'mute',
    aliases: ['close', 'lock'],
    category: 'Group',
    description: 'Restrict group chat so only admins can send messages',
    groupOnly: true,
    adminOnly: true,
    botAdminOnly: true,
    async execute(sock, m) {
      await sock.groupSettingUpdate(m.chat, 'announcement');
      await m.reply('🔇 *Group Muted.* Only admins can send messages now.');
    },
  },
  {
    name: 'unmute',
    aliases: ['open', 'unlock'],
    category: 'Group',
    description: 'Allow all members to send messages in the group',
    groupOnly: true,
    adminOnly: true,
    botAdminOnly: true,
    async execute(sock, m) {
      await sock.groupSettingUpdate(m.chat, 'not_announcement');
      await m.reply('🔊 *Group Unmuted.* Everyone can send messages now.');
    },
  },
  {
    name: 'antilink',
    category: 'Group',
    description: 'Configure anti-link protection (on, off, delete, warn, kick)',
    usage: '<on|off|delete|warn|kick>',
    groupOnly: true,
    adminOnly: true,
    async execute(_sock, m) {
      const group = db.getGroup(m.chat);
      const arg = (m.args[0] || '').toLowerCase();

      if (!arg) {
        return m.reply(
          `🛡️ *Anti-Link Status:* ${group.antilink ? 'ON ✅' : 'OFF ❌'}\n` +
            `⚙️ *Action:* ${group.antilinkAction.toUpperCase()}\n\n` +
            `Usage:\n` +
            `• \`${m.prefix}antilink on\` — Enable\n` +
            `• \`${m.prefix}antilink off\` — Disable\n` +
            `• \`${m.prefix}antilink delete\` — Delete link\n` +
            `• \`${m.prefix}antilink warn\` — Delete & warn (auto-kick at limit)\n` +
            `• \`${m.prefix}antilink kick\` — Delete & kick immediately`
        );
      }

      if (arg === 'on') {
        group.antilink = true;
        db.save();
        return m.reply(`✅ *Anti-Link Enabled* (Action: ${group.antilinkAction.toUpperCase()}).`);
      }
      if (arg === 'off') {
        group.antilink = false;
        db.save();
        return m.reply('❌ *Anti-Link Disabled.*');
      }
      if (['delete', 'warn', 'kick'].includes(arg)) {
        group.antilink = true;
        group.antilinkAction = arg;
        db.save();
        return m.reply(`✅ *Anti-Link Enabled* with action: *${arg.toUpperCase()}*.`);
      }

      return m.reply(`⚠️ Invalid option. Use: \`on\`, \`off\`, \`delete\`, \`warn\`, or \`kick\`.`);
    },
  },
  {
    name: 'welcome',
    category: 'Group',
    description: 'Enable/disable or customize group welcome messages',
    usage: '<on|off|set <text>>',
    groupOnly: true,
    adminOnly: true,
    async execute(_sock, m) {
      const group = db.getGroup(m.chat);
      const sub = (m.args[0] || '').toLowerCase();

      if (!sub) {
        return m.reply(
          `👋 *Welcome Messages:* ${group.welcome ? 'ON ✅' : 'OFF ❌'}\n` +
            `📝 *Template:*\n${group.welcomeText}\n\n` +
            `Placeholders: \`@user\`, \`@group\`, \`@count\`, \`@desc\`\n` +
            `Usage: \`${m.prefix}welcome on\`, \`${m.prefix}welcome off\`, \`${m.prefix}welcome set <text>\``
        );
      }

      if (sub === 'on') {
        group.welcome = true;
        db.save();
        return m.reply('✅ *Welcome messages enabled!*');
      }
      if (sub === 'off') {
        group.welcome = false;
        db.save();
        return m.reply('❌ *Welcome messages disabled.*');
      }
      if (sub === 'set') {
        const custom = m.text.slice(3).trim();
        if (!custom) return m.reply(`⚠️ Provide welcome text. Example: \`${m.prefix}welcome set Welcome @user to @group!\``);
        group.welcomeText = custom;
        group.welcome = true;
        db.save();
        return m.reply('✅ *Custom welcome message saved & enabled!*');
      }
      return m.reply(`⚠️ Use \`${m.prefix}welcome on\`, \`off\`, or \`set <message>\`.`);
    },
  },
  {
    name: 'goodbye',
    category: 'Group',
    description: 'Enable/disable or customize group goodbye messages',
    usage: '<on|off|set <text>>',
    groupOnly: true,
    adminOnly: true,
    async execute(_sock, m) {
      const group = db.getGroup(m.chat);
      const sub = (m.args[0] || '').toLowerCase();

      if (!sub) {
        return m.reply(
          `👋 *Goodbye Messages:* ${group.goodbye ? 'ON ✅' : 'OFF ❌'}\n` +
            `📝 *Template:*\n${group.goodbyeText}\n\n` +
            `Usage: \`${m.prefix}goodbye on\`, \`${m.prefix}goodbye off\`, \`${m.prefix}goodbye set <text>\``
        );
      }

      if (sub === 'on') {
        group.goodbye = true;
        db.save();
        return m.reply('✅ *Goodbye messages enabled!*');
      }
      if (sub === 'off') {
        group.goodbye = false;
        db.save();
        return m.reply('❌ *Goodbye messages disabled.*');
      }
      if (sub === 'set') {
        const custom = m.text.slice(3).trim();
        if (!custom) return m.reply(`⚠️ Provide goodbye text. Example: \`${m.prefix}goodbye set Bye @user!\``);
        group.goodbyeText = custom;
        group.goodbye = true;
        db.save();
        return m.reply('✅ *Custom goodbye message saved & enabled!*');
      }
      return m.reply(`⚠️ Use \`${m.prefix}goodbye on\`, \`off\`, or \`set <message>\`.`);
    },
  },
  {
    name: 'warn',
    category: 'Group',
    description: 'Warn a group member (auto-kicks when max warnings reached)',
    usage: '@user [reason]',
    groupOnly: true,
    adminOnly: true,
    async execute(sock, m) {
      const targets = resolveTargets(m);
      if (!targets.length) return m.reply(`⚠️ Tag or reply to a user.\nExample: *${m.prefix}warn @user spamming*`);

      const targetJid = targets[0];
      const targetNum = jidToNumber(targetJid);
      const reason = m.args.filter((a) => !a.startsWith('@')).join(' ') || 'Rule violation';
      const count = db.addWarning(m.chat, targetNum);
      const max = db.data.settings.maxWarnings || config.maxWarnings;

      const { isBotAdmin } = await m.getAdminStatus();
      if (count >= max && isBotAdmin) {
        db.resetWarnings(m.chat, targetNum);
        await m.reply(
          `🚫 *@${targetNum}* reached *${count}/${max}* warnings!\n📝 Reason: ${reason}\n👢 Removing from group...`,
          { mentions: [targetJid] }
        );
        await sock.groupParticipantsUpdate(m.chat, [targetJid], 'remove').catch(() => {});
        return;
      }

      await m.reply(
        `⚠️ *WARNING (${count}/${max})*\n👤 User: @${targetNum}\n📝 Reason: ${reason}`,
        { mentions: [targetJid] }
      );
    },
  },
  {
    name: 'resetwarn',
    aliases: ['delwarn', 'clearwarn'],
    category: 'Group',
    description: 'Reset warnings for a member (or everyone with "all")',
    usage: '@user / all',
    groupOnly: true,
    adminOnly: true,
    async execute(_sock, m) {
      if ((m.args[0] || '').toLowerCase() === 'all') {
        db.resetWarnings(m.chat);
        return m.reply('✅ Cleared all warnings in this group.');
      }
      const targets = resolveTargets(m);
      if (!targets.length) return m.reply(`⚠️ Tag a user or type *${m.prefix}resetwarn all*.`);

      const num = jidToNumber(targets[0]);
      db.resetWarnings(m.chat, num);
      await m.reply(`✅ Warnings reset for @${num}.`, { mentions: [targets[0]] });
    },
  },
  {
    name: 'warnings',
    aliases: ['warns'],
    category: 'Group',
    description: 'View warnings for a user or the whole group',
    usage: '[@user]',
    groupOnly: true,
    async execute(_sock, m) {
      const group = db.getGroup(m.chat);
      const max = db.data.settings.maxWarnings || config.maxWarnings;
      const targets = resolveTargets(m);

      if (targets.length) {
        const num = jidToNumber(targets[0]);
        const count = db.getWarnings(m.chat, num);
        return m.reply(`⚠️ @${num} has *${count}/${max}* warnings.`, { mentions: [targets[0]] });
      }

      const entries = Object.entries(group.warnings || {});
      if (!entries.length) return m.reply('✅ No active warnings in this group.');

      const list = entries.map(([num, c]) => `• @${num}: *${c}/${max}*`).join('\n');
      await m.reply(`⚠️ *Group Warnings*\n\n${list}`, {
        mentions: entries.map(([num]) => numberToJid(num)),
      });
    },
  },
  {
    name: 'groupinfo',
    aliases: ['ginfo', 'gcinfo'],
    category: 'Group',
    description: 'Show group statistics, admins, and active bot protections',
    groupOnly: true,
    async execute(sock, m) {
      const meta = await m.getGroupMetadata();
      const group = db.getGroup(m.chat);
      const admins = meta.participants.filter((p) => p.admin);
      const created = meta.creation ? new Date(meta.creation * 1000).toDateString() : 'Unknown';

      const text =
        `👥 *GROUP INFO*\n\n` +
        `• *Name:* ${meta.subject}\n` +
        `• *ID:* \`${meta.id}\`\n` +
        `• *Created:* ${created}\n` +
        `• *Members:* ${meta.participants.length}\n` +
        `• *Admins:* ${admins.length}\n` +
        `• *Anti-Link:* ${group.antilink ? `ON (${group.antilinkAction})` : 'OFF'}\n` +
        `• *Welcome:* ${group.welcome ? 'ON' : 'OFF'} | *Goodbye:* ${group.goodbye ? 'ON' : 'OFF'}\n\n` +
        `📝 *Description:*\n${meta.desc || '_No description_'}`;

      let ppUrl = null;
      try {
        ppUrl = await sock.profilePictureUrl(m.chat, 'image');
      } catch {
        // no group pp
      }

      if (ppUrl) {
        await sock.sendMessage(m.chat, { image: { url: ppUrl }, caption: text }, { quoted: m.raw });
      } else {
        await m.reply(text);
      }
    },
  },
  {
    name: 'link',
    aliases: ['gclink', 'grouplink'],
    category: 'Group',
    description: 'Get the group invite link',
    groupOnly: true,
    adminOnly: true,
    botAdminOnly: true,
    async execute(sock, m) {
      const code = await sock.groupInviteCode(m.chat);
      await m.reply(`🔗 *Group Invite Link:*\nhttps://chat.whatsapp.com/${code}`);
    },
  },
  {
    name: 'revoke',
    aliases: ['resetlink'],
    category: 'Group',
    description: 'Revoke and regenerate the group invite link',
    groupOnly: true,
    adminOnly: true,
    botAdminOnly: true,
    async execute(sock, m) {
      const code = await sock.groupRevokeInvite(m.chat);
      await m.reply(`🔄 *Group link reset!*\nNew link: https://chat.whatsapp.com/${code}`);
    },
  },
  {
    name: 'setname',
    aliases: ['setsubject'],
    category: 'Group',
    description: 'Change the group subject/name',
    usage: '<new name>',
    groupOnly: true,
    adminOnly: true,
    botAdminOnly: true,
    async execute(sock, m) {
      if (!m.text) return m.reply(`⚠️ Provide a new group name. Example: *${m.prefix}setname Nova Squad*`);
      await sock.groupUpdateSubject(m.chat, m.text);
      await m.reply(`✅ Group name updated to *${m.text}*.`);
    },
  },
  {
    name: 'setdesc',
    category: 'Group',
    description: 'Change the group description',
    usage: '<new description>',
    groupOnly: true,
    adminOnly: true,
    botAdminOnly: true,
    async execute(sock, m) {
      if (!m.text) return m.reply(`⚠️ Provide a new description.`);
      await sock.groupUpdateDescription(m.chat, m.text);
      await m.reply('✅ Group description updated.');
    },
  },
  {
    name: 'listadmins',
    aliases: ['admins', 'tagadmins'],
    category: 'Group',
    description: 'List and mention all group admins',
    groupOnly: true,
    async execute(sock, m) {
      const meta = await m.getGroupMetadata();
      const admins = meta.participants.filter((p) => p.admin).map((p) => p.id);
      const list = admins.map((id, i) => `${i + 1}. @${jidToNumber(id)}`).join('\n');
      await sock.sendMessage(
        m.chat,
        { text: `🛡️ *Group Admins (${admins.length})*\n\n${list}`, mentions: admins },
        { quoted: m.raw }
      );
    },
  },
];
