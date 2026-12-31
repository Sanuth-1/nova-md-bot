import config from '../config.js';
import { imageToSticker, videoToSticker, webpToPng, writeExifToWebp } from '../lib/exif.js';

function parsePackAuthor(text) {
  if (!text) return { packname: config.stickerPack, author: config.stickerAuthor };
  const [pack, author] = text.split('|').map((s) => s.trim());
  return {
    packname: pack || config.stickerPack,
    author: author || config.stickerAuthor,
  };
}

export const commands = [
  {
    name: 'sticker',
    aliases: ['s', 'stiker'],
    category: 'Media',
    description: 'Convert an image, GIF, or short video into a WhatsApp sticker',
    usage: '[packname|author] (reply to image/video)',
    async execute(sock, m) {
      const target = ['imageMessage', 'videoMessage'].includes(m.type)
        ? m
        : ['imageMessage', 'videoMessage'].includes(m.quoted?.type)
          ? m.quoted
          : null;

      if (!target) {
        return m.reply(`🎨 Send or reply to an *image* or *short video (max 8s)* with *${m.prefix}sticker*`);
      }

      await m.react('⏳').catch(() => {});
      const media = await target.download();
      const meta = parsePackAuthor(m.text);

      const stickerBuf =
        media.mediaType === 'video'
          ? await videoToSticker(media.buffer, meta)
          : await imageToSticker(media.buffer, meta);

      await sock.sendMessage(m.chat, { sticker: stickerBuf }, { quoted: m.raw });
      await m.react('✅').catch(() => {});
    },
  },
  {
    name: 'take',
    aliases: ['steal', 'wm'],
    category: 'Media',
    description: 'Rename a sticker with your own pack name and author',
    usage: '<packname|author> (reply to sticker)',
    async execute(sock, m) {
      if (m.quoted?.type !== 'stickerMessage') {
        return m.reply(`🎨 Reply to a *sticker* with *${m.prefix}take PackName | Author*`);
      }
      const media = await m.quoted.download();
      const meta = parsePackAuthor(m.text || `${m.pushName}|${config.botName}`);
      const updated = await writeExifToWebp(media.buffer, meta);
      await sock.sendMessage(m.chat, { sticker: updated }, { quoted: m.raw });
    },
  },
  {
    name: 'toimg',
    aliases: ['toimage', 'topng'],
    category: 'Media',
    description: 'Convert a static sticker back into a PNG image',
    usage: '(reply to sticker)',
    async execute(sock, m) {
      if (m.quoted?.type !== 'stickerMessage') {
        return m.reply(`🖼️ Reply to a *sticker* with *${m.prefix}toimg*`);
      }
      await m.react('⏳').catch(() => {});
      const media = await m.quoted.download();
      const pngBuffer = await webpToPng(media.buffer);
      await sock.sendMessage(
        m.chat,
        { image: pngBuffer, caption: `🖼️ Converted by *${config.botName}*` },
        { quoted: m.raw }
      );
      await m.react('✅').catch(() => {});
    },
  },
  {
    name: 'vv',
    aliases: ['rvo', 'viewonce', 'readvo'],
    category: 'Media',
    description: 'Reveal a View-Once image, video, or audio (add "dm" to send privately)',
    usage: '[dm] (reply to view-once)',
    async execute(sock, m) {
      if (!m.quoted) {
        return m.reply(`👁️ Reply to a *View-Once* photo, video, or voice note with *${m.prefix}vv*`);
      }

      const allowed = ['imageMessage', 'videoMessage', 'audioMessage'];
      if (!allowed.includes(m.quoted.type)) {
        return m.reply('⚠️ The replied message does not contain an image, video, or audio.');
      }

      const sendToDm = (m.args[0] || '').toLowerCase() === 'dm';
      const targetChat = sendToDm ? m.sender : m.chat;

      await m.react('👁️').catch(() => {});
      let media;
      try {
        media = await m.quoted.download();
      } catch (err) {
        if (/directPath|media URL|mediaKey/i.test(err?.message || '')) {
          return m.reply(
            '⚠️ *Cannot open this View-Once:* It was either already viewed/expired, or sent before Sanuth came online.\n\n💡 _Reply to a fresh, unopened View-Once sent while the bot is running!_'
          );
        }
        throw err;
      }
      const caption = media.caption
        ? `👁️ *View-Once Revealed*\n\n${media.caption}`
        : `👁️ *View-Once Revealed by ${config.botName}*`;

      if (media.mediaType === 'image') {
        await sock.sendMessage(targetChat, { image: media.buffer, caption }, { quoted: sendToDm ? undefined : m.raw });
      } else if (media.mediaType === 'video') {
        await sock.sendMessage(targetChat, { video: media.buffer, caption }, { quoted: sendToDm ? undefined : m.raw });
      } else if (media.mediaType === 'audio') {
        await sock.sendMessage(
          targetChat,
          { audio: media.buffer, mimetype: media.mimetype || 'audio/mp4', ptt: true },
          { quoted: sendToDm ? undefined : m.raw }
        );
      }

      if (sendToDm && m.isGroup) {
        await m.reply('✅ View-Once media sent to your DM!');
      }
    },
  },
  {
    name: 'getpp',
    aliases: ['pp', 'avatar'],
    category: 'Media',
    description: 'Fetch the profile picture of a user or the current group',
    usage: '[@user / reply / group]',
    async execute(sock, m) {
      let target = m.sender;
      if ((m.args[0] || '').toLowerCase() === 'group' && m.isGroup) {
        target = m.chat;
      } else if (m.mentionedJid?.length) {
        target = m.mentionedJid[0];
      } else if (m.quoted?.sender) {
        target = m.quoted.sender;
      }

      try {
        const url = await sock.profilePictureUrl(target, 'image');
        await sock.sendMessage(
          m.chat,
          { image: { url }, caption: `🖼️ Profile picture` },
          { quoted: m.raw }
        );
      } catch {
        await m.reply('🔒 Could not fetch profile picture (it may be hidden by privacy settings).');
      }
    },
  },
];
