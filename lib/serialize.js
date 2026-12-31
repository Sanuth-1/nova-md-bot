import {
  downloadContentFromMessage,
  getContentType,
  jidNormalizedUser,
  normalizeMessageContent,
} from '@whiskeysockets/baileys';
import db from './database.js';
import config from '../config.js';

/**
 * Extracts clean numeric phone string from a JID (e.g. 2348012345678@s.whatsapp.net -> 2348012345678).
 */
export function jidToNumber(jid = '') {
  if (!jid) return '';
  const normalized = jidNormalizedUser(jid);
  return normalized.split('@')[0].split(':')[0].replace(/[^0-9]/g, '');
}

/**
 * Converts a phone number string to a standard WhatsApp user JID.
 */
export function numberToJid(num = '') {
  const clean = String(num).replace(/[^0-9]/g, '');
  return clean ? `${clean}@s.whatsapp.net` : '';
}

/**
 * Unwraps deviceSentMessage, ephemeral, viewOnce, edited, and documentWithCaption message wrappers.
 */
export function unwrapMessage(msg) {
  if (!msg) return null;
  let content = msg;
  for (let depth = 0; depth < 6 && content; depth++) {
    const normalized = normalizeMessageContent(content) || content;
    if (normalized.deviceSentMessage?.message) {
      content = normalized.deviceSentMessage.message;
      continue;
    }
    if (normalized.ephemeralMessage?.message) {
      content = normalized.ephemeralMessage.message;
      continue;
    }
    if (normalized.viewOnceMessage?.message) {
      content = normalized.viewOnceMessage.message;
      continue;
    }
    if (normalized.viewOnceMessageV2?.message) {
      content = normalized.viewOnceMessageV2.message;
      continue;
    }
    if (normalized.viewOnceMessageV2Extension?.message) {
      content = normalized.viewOnceMessageV2Extension.message;
      continue;
    }
    if (normalized.documentWithCaptionMessage?.message) {
      content = normalized.documentWithCaptionMessage.message;
      continue;
    }
    if (normalized.editedMessage?.message?.protocolMessage?.editedMessage) {
      content = normalized.editedMessage.message.protocolMessage.editedMessage;
      continue;
    }
    content = normalized;
    break;
  }
  return content;
}

/**
 * Checks whether the raw message is wrapped in a view-once envelope.
 */
export function isViewOnceMessage(rawMsg) {
  if (!rawMsg) return false;
  return Boolean(
    rawMsg.viewOnceMessage ||
      rawMsg.viewOnceMessageV2 ||
      rawMsg.viewOnceMessageV2Extension ||
      rawMsg.imageMessage?.viewOnce ||
      rawMsg.videoMessage?.viewOnce ||
      rawMsg.audioMessage?.viewOnce
  );
}

/**
 * Extracts readable text/caption from a normalized message object.
 */
export function extractText(content) {
  if (!content) return '';
  const type = getContentType(content);
  if (!type) return '';

  switch (type) {
    case 'conversation':
      return content.conversation || '';
    case 'extendedTextMessage':
      return content.extendedTextMessage?.text || '';
    case 'imageMessage':
      return content.imageMessage?.caption || '';
    case 'videoMessage':
      return content.videoMessage?.caption || '';
    case 'documentMessage':
      return content.documentMessage?.caption || '';
    case 'buttonsResponseMessage':
      return content.buttonsResponseMessage?.selectedButtonId || '';
    case 'listResponseMessage':
      return content.listResponseMessage?.singleSelectReply?.selectedRowId || '';
    case 'templateButtonReplyMessage':
      return content.templateButtonReplyMessage?.selectedId || '';
    default:
      return '';
  }
}

/**
 * Downloads media bytes from a message content object (imageMessage, videoMessage, stickerMessage, audioMessage, documentMessage).
 */
export async function downloadMedia(content) {
  const unwrapped = unwrapMessage(content);
  if (!unwrapped) throw new Error('No media content found');

  const type = getContentType(unwrapped);
  const mediaMap = {
    imageMessage: 'image',
    videoMessage: 'video',
    stickerMessage: 'sticker',
    audioMessage: 'audio',
    documentMessage: 'document',
  };

  const mediaType = mediaMap[type];
  if (!mediaType) throw new Error(`Unsupported media type: ${type || 'unknown'}`);

  const stream = await downloadContentFromMessage(unwrapped[type], mediaType);
  const chunks = [];
  for await (const chunk of stream) {
    chunks.push(chunk);
  }
  return {
    buffer: Buffer.concat(chunks),
    mediaType,
    contentType: type,
    mimetype: unwrapped[type]?.mimetype || '',
    fileName: unwrapped[type]?.fileName || '',
    caption: unwrapped[type]?.caption || '',
    isAnimated: Boolean(unwrapped[type]?.isAnimated),
  };
}

/**
 * Resolves a participant match across both @s.whatsapp.net and Baileys v7 @lid identifiers.
 */
export function matchParticipant(participants = [], targetJid = '', targetAltJid = '') {
  const targets = new Set(
    [targetJid, targetAltJid]
      .filter(Boolean)
      .flatMap((j) => [j, jidNormalizedUser(j), jidToNumber(j)])
      .filter(Boolean)
  );

  return participants.find((p) => {
    const candidates = [p.id, p.jid, p.lid, p.phoneNumber]
      .filter(Boolean)
      .flatMap((c) => [c, jidNormalizedUser(c), jidToNumber(c)]);
    return candidates.some((c) => targets.has(c));
  });
}

/**
 * Checks whether an unwrapped media message contains a downloadable url or directPath.
 */
function hasDownloadableMedia(rawMsg) {
  const unwrapped = unwrapMessage(rawMsg);
  if (!unwrapped) return false;
  const type = getContentType(unwrapped);
  const mediaObj = unwrapped?.[type];
  return Boolean(mediaObj && (mediaObj.url || mediaObj.directPath));
}

/**
 * Serializes an incoming Baileys WAMessage into a clean, Levanter/Queen-Anita-style context object `m`.
 */
export async function serializeMessage(sock, rawMsg, { getStoredMessage } = {}) {
  if (!rawMsg || !rawMsg.message) return null;

  const key = rawMsg.key;
  const chat = key.remoteJid || '';
  const isGroup = chat.endsWith('@g.us');
  const fromMe = Boolean(key.fromMe);

  const botJid = jidNormalizedUser(sock.user?.id || '');
  const botLid = sock.user?.lid ? jidNormalizedUser(sock.user.lid) : '';

  const rawSender = fromMe
    ? botJid
    : isGroup
      ? key.participantAlt || key.participant || ''
      : key.remoteJidAlt || chat;

  const sender = jidNormalizedUser(rawSender);
  const senderAlt = isGroup ? (key.participant || '') : (chat || '');
  const senderNumber = jidToNumber(sender);

  const content = unwrapMessage(rawMsg.message);
  const type = getContentType(content) || '';
  const body = extractText(content).trim();
  const contextInfo = content?.[type]?.contextInfo || {};
  const mentionedJid = contextInfo.mentionedJid || [];

  // Parse quoted message if present
  const botNumber = jidToNumber(botJid);
  let quoted = null;
  if (contextInfo.quotedMessage) {
    const qId = contextInfo.stanzaId || '';
    const cachedRaw = typeof getStoredMessage === 'function' && qId ? getStoredMessage(qId) : null;
    const qRaw = hasDownloadableMedia(contextInfo.quotedMessage)
      ? contextInfo.quotedMessage
      : cachedRaw || contextInfo.quotedMessage;
    const qContent = unwrapMessage(qRaw);
    const qType = getContentType(qContent) || '';
    const qSender = jidNormalizedUser(contextInfo.participant || '');
    const qSenderNum = jidToNumber(qSender);
    const quotedFromBot = Boolean(
      (botJid && qSender === botJid) ||
        (botLid && qSender === botLid) ||
        (botNumber && qSenderNum && qSenderNum === botNumber)
    );

    quoted = {
      raw: qRaw,
      content: qContent,
      type: qType,
      isViewOnce: isViewOnceMessage(qRaw),
      text: extractText(qContent).trim(),
      sender: qSender,
      senderNumber: qSenderNum,
      id: qId,
      fromMe: quotedFromBot,
      key: {
        remoteJid: chat,
        fromMe: quotedFromBot,
        id: qId,
        participant: contextInfo.participant,
      },
      download: () => downloadMedia(qRaw),
    };
  }

  // Command parsing: supports both word prefixes ("Sanuth menu", case-insensitive),
  // symbol prefixes (".menu"), AND replying directly to a bot message without any prefix!
  const rawPrefix = db.data.settings.prefix || config.prefix;
  const isWordPrefix = /[a-zA-Z0-9]$/.test(rawPrefix);
  const cmdPrefix = isWordPrefix ? `${rawPrefix} ` : rawPrefix;

  let isPrefixCmd = false;
  let withoutPrefix = '';

  if (isWordPrefix) {
    const escaped = rawPrefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const wordMatch = body.match(new RegExp(`^${escaped}(?:\\s+|[,:!./-]\\s*)(.+)$`, 'is'));
    if (wordMatch) {
      isPrefixCmd = true;
      withoutPrefix = wordMatch[1].trim();
    }
  } else if (body.toLowerCase().startsWith(rawPrefix.toLowerCase())) {
    isPrefixCmd = true;
    withoutPrefix = body.slice(rawPrefix.length).trim();
  }

  const isBaileysSelfMsg = Boolean(fromMe && /^(BAE5|3EB0)/i.test(key.id || ''));
  const isReplyToBot = Boolean(quoted?.fromMe && !isBaileysSelfMsg);
  const isCmd = isPrefixCmd || (isReplyToBot && Boolean(body));
  const cmdSource = isPrefixCmd ? withoutPrefix : isReplyToBot ? body : '';
  const parts = cmdSource ? cmdSource.split(/\s+/) : [];
  const command = isCmd && parts.length ? parts[0].toLowerCase() : '';
  const args = isCmd ? parts.slice(1) : [];
  const text = isCmd ? cmdSource.slice(command.length).trim() : body;

  const isOwner = fromMe || db.isOwner(senderNumber);
  const isSudo = isOwner || db.isSudo(senderNumber);

  // Lazy group metadata cache per message
  let _groupMeta = null;
  const getGroupMetadata = async () => {
    if (!isGroup) return null;
    if (!_groupMeta) {
      _groupMeta = await sock.groupMetadata(chat);
    }
    return _groupMeta;
  };

  const getAdminStatus = async () => {
    if (!isGroup) return { isAdmin: false, isBotAdmin: false, metadata: null };
    const metadata = await getGroupMetadata();
    const participants = metadata?.participants || [];
    const senderPart = matchParticipant(participants, sender, senderAlt);
    const botPart = matchParticipant(participants, botJid, botLid);

    const isAdmin = isOwner || ['admin', 'superadmin'].includes(senderPart?.admin);
    const isBotAdmin = ['admin', 'superadmin'].includes(botPart?.admin);
    return { isAdmin, isBotAdmin, metadata, participants };
  };

  return {
    raw: rawMsg,
    key,
    id: key.id,
    chat,
    sender,
    senderAlt,
    senderNumber,
    pushName: rawMsg.pushName || senderNumber || 'User',
    isGroup,
    fromMe,
    isOwner,
    isSudo,
    isViewOnce: isViewOnceMessage(rawMsg.message),
    content,
    type,
    body,
    rawPrefix,
    prefix: cmdPrefix,
    isPrefixCmd,
    isReplyToBot,
    isCmd,
    command,
    args,
    text,
    mentionedJid,
    quoted,
    botJid,
    botLid,
    getGroupMetadata,
    getAdminStatus,

    /**
     * Replies directly to this message.
     */
    reply: (replyText, extra = {}) =>
      sock.sendMessage(
        chat,
        typeof replyText === 'string' ? { text: replyText, ...extra } : replyText,
        { quoted: rawMsg }
      ),

    /**
     * Reacts with an emoji to this message.
     */
    react: (emoji) =>
      sock.sendMessage(chat, {
        react: { text: emoji, key },
      }),

    /**
     * Downloads media attached to this message.
     */
    download: () => downloadMedia(rawMsg.message),
  };
}
