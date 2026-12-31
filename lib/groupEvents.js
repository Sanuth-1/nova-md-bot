import db from './database.js';
import config from '../config.js';
import { jidToNumber } from './serialize.js';

const LINK_REGEX = /(?:https?:\/\/|www\.|chat\.whatsapp\.com\/|wa\.me\/|t\.me\/|discord\.gg\/)[a-zA-Z0-9\-._~:/?#[\]@!$&'()*+,;=%]+/i;

export function containsLink(text = '') {
  return LINK_REGEX.test(String(text));
}

/**
 * Enforces per-group Anti-Link protection (delete, warn, or kick).
 * Returns true if the message triggered anti-link action.
 */
export async function handleAntiLink(sock, m) {
  if (!m.isGroup || m.fromMe || !m.body) return false;

  const group = db.getGroup(m.chat);
  if (!group.antilink) return false;
  if (!containsLink(m.body)) return false;

  // Allow admins & owners to send links
  const { isAdmin, isBotAdmin } = await m.getAdminStatus();
  if (isAdmin || m.isSudo) return false;

  const action = group.antilinkAction || 'delete';
  const mentionTag = `@${m.senderNumber}`;

  if (isBotAdmin) {
    try {
      await sock.sendMessage(m.chat, { delete: m.key });
    } catch {
      // ignore if message cannot be deleted
    }
  }

  if (action === 'kick') {
    if (isBotAdmin) {
      await sock.sendMessage(m.chat, {
        text: `🚫 *Anti-Link Triggered*\n${mentionTag} sent a link and has been removed from the group.`,
        mentions: [m.sender],
      });
      await sock.groupParticipantsUpdate(m.chat, [m.sender], 'remove').catch(() => {});
    } else {
      await sock.sendMessage(m.chat, {
        text: `⚠️ *Anti-Link*: ${mentionTag}, links are not allowed here! (Make me admin to auto-remove.)`,
        mentions: [m.sender],
      });
    }
    return true;
  }

  if (action === 'warn') {
    const count = db.addWarning(m.chat, m.senderNumber);
    const max = db.data.settings.maxWarnings || config.maxWarnings;
    if (count >= max && isBotAdmin) {
      db.resetWarnings(m.chat, m.senderNumber);
      await sock.sendMessage(m.chat, {
        text: `🚫 *Anti-Link Warning Limit Reached (${count}/${max})*\n${mentionTag} has been removed.`,
        mentions: [m.sender],
      });
      await sock.groupParticipantsUpdate(m.chat, [m.sender], 'remove').catch(() => {});
    } else {
      await sock.sendMessage(m.chat, {
        text: `⚠️ *Anti-Link Warning (${count}/${max})*\n${mentionTag}, links are not allowed in this group!`,
        mentions: [m.sender],
      });
    }
    return true;
  }

  // Default action: delete + notice
  await sock.sendMessage(m.chat, {
    text: `🚫 *Anti-Link*: ${mentionTag}, links are not allowed in this group!`,
    mentions: [m.sender],
  });
  return true;
}

/**
 * Handles WhatsApp `group-participants.update` events for Welcome and Goodbye greetings.
 */
export async function handleGroupParticipantsUpdate(sock, update) {
  const { id: groupJid, participants, action } = update;
  if (!groupJid || !Array.isArray(participants) || !participants.length) return;

  const group = db.getGroup(groupJid);
  if (action === 'add' && !group.welcome) return;
  if (action === 'remove' && !group.goodbye) return;
  if (action !== 'add' && action !== 'remove') return;

  let metadata;
  try {
    metadata = await sock.groupMetadata(groupJid);
  } catch {
    return;
  }

  const groupName = metadata.subject || 'this group';
  const memberCount = metadata.participants?.length || 0;
  const groupDesc = metadata.desc || 'No description';

  for (const participant of participants) {
    const userJid = typeof participant === 'string' ? participant : participant?.id || participant?.jid || '';
    if (!userJid) continue;
    const num = jidToNumber(userJid);

    const template = action === 'add' ? group.welcomeText : group.goodbyeText;
    const formatted = template
      .replace(/@user/gi, `@${num}`)
      .replace(/@group/gi, groupName)
      .replace(/@count/gi, String(memberCount))
      .replace(/@desc/gi, groupDesc);

    let ppUrl = null;
    try {
      ppUrl = await sock.profilePictureUrl(userJid, 'image');
    } catch {
      // privacy settings may hide profile picture
    }

    try {
      if (ppUrl) {
        await sock.sendMessage(groupJid, {
          image: { url: ppUrl },
          caption: formatted,
          mentions: [userJid],
        });
      } else {
        await sock.sendMessage(groupJid, {
          text: formatted,
          mentions: [userJid],
        });
      }
    } catch (err) {
      console.error('[GROUP_EVENTS] Failed to send greeting:', err.message);
    }
  }
}
