import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import axios from 'axios';
import yts from 'yt-search';

const execFileAsync = promisify(execFile);
const MAX_MEDIA_BYTES = 55 * 1024 * 1024; // 55 MB safe WhatsApp limit

async function hasYtDlp() {
  try {
    await execFileAsync('yt-dlp', ['--version'], { timeout: 5000 });
    return true;
  } catch {
    return false;
  }
}

function makeTempDir() {
  const dir = path.join(os.tmpdir(), 'nova-md-dl', `${Date.now()}-${crypto.randomBytes(4).toString('hex')}`);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function cleanupDir(dir) {
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch {
    // ignore
  }
}

async function downloadWithYtDlp(url, { audioOnly = false } = {}) {
  const installed = await hasYtDlp();
  if (!installed) {
    throw new Error(
      'yt-dlp is not installed on this server. Install it (`pip install yt-dlp` or use the included Dockerfile) to enable direct media downloads.'
    );
  }

  const dir = makeTempDir();
  const outTemplate = path.join(dir, 'media.%(ext)s');

  const args = audioOnly
    ? [
        '--no-playlist',
        '-f', 'bestaudio[filesize<40M]/bestaudio',
        '-x',
        '--audio-format', 'mp3',
        '--audio-quality', '128K',
        '-o', outTemplate,
        url,
      ]
    : [
        '--no-playlist',
        '-f', 'best[ext=mp4][filesize<50M]/bestvideo[height<=720][ext=mp4]+bestaudio[ext=m4a]/best[ext=mp4]/best',
        '--merge-output-format', 'mp4',
        '-o', outTemplate,
        url,
      ];

  try {
    await execFileAsync('yt-dlp', args, { timeout: 120_000, maxBuffer: 10 * 1024 * 1024 });
    const files = fs.readdirSync(dir).map((f) => path.join(dir, f));
    if (!files.length) throw new Error('Download finished but no output file was created.');

    const filePath = files[0];
    const stat = fs.statSync(filePath);
    if (stat.size > MAX_MEDIA_BYTES) {
      throw new Error(`File too large for WhatsApp (${(stat.size / 1024 / 1024).toFixed(1)} MB > 55 MB).`);
    }

    return {
      buffer: fs.readFileSync(filePath),
      fileName: path.basename(filePath),
    };
  } finally {
    cleanupDir(dir);
  }
}

async function resolveYoutubeTarget(query) {
  if (/^https?:\/\/(www\.|m\.)?(youtube\.com|youtu\.be)\//i.test(query)) {
    const idMatch = query.match(/(?:v=|youtu\.be\/|shorts\/)([0-9A-Za-z_-]{11})/);
    if (idMatch) {
      try {
        const info = await yts({ videoId: idMatch[1] });
        return {
          url: info.url || query,
          title: info.title || 'YouTube Media',
          duration: info.timestamp || '',
          author: info.author?.name || '',
          thumbnail: info.thumbnail || '',
        };
      } catch {
        return { url: query, title: 'YouTube Media', duration: '', author: '', thumbnail: '' };
      }
    }
    return { url: query, title: 'YouTube Media', duration: '', author: '', thumbnail: '' };
  }

  const search = await yts(query);
  const video = search.videos?.[0];
  if (!video) throw new Error(`No YouTube results found for "${query}".`);
  return {
    url: video.url,
    title: video.title,
    duration: video.timestamp,
    author: video.author?.name || '',
    thumbnail: video.thumbnail,
  };
}

export const commands = [
  {
    name: 'yts',
    aliases: ['ytsearch'],
    category: 'Downloader',
    description: 'Search YouTube videos',
    usage: '<query>',
    async execute(_sock, m) {
      if (!m.text) return m.reply(`🔍 Usage: *${m.prefix}yts <search term>*`);
      const res = await yts(m.text);
      const top = (res.videos || []).slice(0, 5);
      if (!top.length) return m.reply('❌ No YouTube results found.');

      const formatted = top
        .map(
          (v, i) =>
            `*${i + 1}. ${v.title}*\n` +
            `⏱️ ${v.timestamp} | 👀 ${v.views.toLocaleString()} | 👤 ${v.author?.name || 'Unknown'}\n` +
            `🔗 ${v.url}`
        )
        .join('\n\n');

      await m.reply(`🎬 *YouTube Search Results for:* _${m.text}_\n\n${formatted}`);
    },
  },
  {
    name: 'play',
    aliases: ['song', 'ytmp3', 'music'],
    category: 'Downloader',
    description: 'Search and download a song from YouTube as MP3 audio',
    usage: '<song name or YouTube URL>',
    async execute(sock, m) {
      if (!m.text) return m.reply(`🎵 Usage: *${m.prefix}play Burna Boy Last Last*`);

      await m.react('⏳').catch(() => {});
      const info = await resolveYoutubeTarget(m.text);
      await m.reply(
        `🎵 *Downloading Audio...*\n• *Title:* ${info.title}\n• *Channel:* ${info.author || 'YouTube'}\n• *Duration:* ${info.duration || 'N/A'}`
      );

      const { buffer } = await downloadWithYtDlp(info.url, { audioOnly: true });
      await sock.sendMessage(
        m.chat,
        {
          audio: buffer,
          mimetype: 'audio/mpeg',
          fileName: `${info.title.replace(/[^\w\s-]/g, '').slice(0, 60)}.mp3`,
        },
        { quoted: m.raw }
      );
      await m.react('✅').catch(() => {});
    },
  },
  {
    name: 'video',
    aliases: ['ytmp4', 'ytv'],
    category: 'Downloader',
    description: 'Search and download a YouTube video as MP4',
    usage: '<query or YouTube URL>',
    async execute(sock, m) {
      if (!m.text) return m.reply(`🎬 Usage: *${m.prefix}video <title or URL>*`);

      await m.react('⏳').catch(() => {});
      const info = await resolveYoutubeTarget(m.text);
      await m.reply(`🎬 *Downloading Video:* ${info.title} (${info.duration || 'N/A'})...`);

      const { buffer } = await downloadWithYtDlp(info.url, { audioOnly: false });
      await sock.sendMessage(
        m.chat,
        {
          video: buffer,
          caption: `🎬 *${info.title}*\n👤 ${info.author || 'YouTube'} | ⏱️ ${info.duration || ''}`,
        },
        { quoted: m.raw }
      );
      await m.react('✅').catch(() => {});
    },
  },
  {
    name: 'tiktok',
    aliases: ['tt', 'ttdl'],
    category: 'Downloader',
    description: 'Download a TikTok video without watermark (add "audio" for MP3 only)',
    usage: '[audio] <tiktok_url>',
    async execute(sock, m) {
      const audioMode = (m.args[0] || '').toLowerCase() === 'audio';
      const url = audioMode ? m.args[1] : m.args[0];

      if (!url || !/tiktok\.com/i.test(url)) {
        return m.reply(`📥 Provide a valid TikTok URL.\nExample: *${m.prefix}tiktok https://vm.tiktok.com/...*`);
      }

      await m.react('⏳').catch(() => {});
      const { data } = await axios.get('https://www.tikwm.com/api/', {
        params: { url, hd: 1 },
        timeout: 20_000,
      });

      if (data?.code !== 0 || !data?.data) {
        throw new Error(data?.msg || 'Failed to fetch TikTok video.');
      }

      const item = data.data;
      if (audioMode && item.music) {
        await sock.sendMessage(
          m.chat,
          { audio: { url: item.music }, mimetype: 'audio/mpeg' },
          { quoted: m.raw }
        );
      } else {
        const videoUrl = item.hdplay || item.play;
        if (!videoUrl) throw new Error('No downloadable video stream found.');
        await sock.sendMessage(
          m.chat,
          {
            video: { url: videoUrl },
            caption: `🎵 *TikTok Download*\n👤 @${item.author?.unique_id || 'unknown'}\n📝 ${(item.title || '').slice(0, 200)}`,
          },
          { quoted: m.raw }
        );
      }
      await m.react('✅').catch(() => {});
    },
  },
  {
    name: 'ig',
    aliases: ['instagram', 'igdl', 'reel'],
    category: 'Downloader',
    description: 'Download an Instagram Reel or video post',
    usage: '<instagram_url>',
    async execute(sock, m) {
      const url = m.args[0];
      if (!url || !/instagram\.com/i.test(url)) {
        return m.reply(`📥 Provide a valid Instagram URL.\nExample: *${m.prefix}ig https://www.instagram.com/reel/...*`);
      }

      await m.react('⏳').catch(() => {});
      const { buffer } = await downloadWithYtDlp(url, { audioOnly: false });
      await sock.sendMessage(
        m.chat,
        { video: buffer, caption: '📥 *Instagram Download*' },
        { quoted: m.raw }
      );
      await m.react('✅').catch(() => {});
    },
  },
  {
    name: 'fb',
    aliases: ['facebook', 'fbdl'],
    category: 'Downloader',
    description: 'Download a public Facebook video or Reel',
    usage: '<facebook_url>',
    async execute(sock, m) {
      const url = m.args[0];
      if (!url || !/(facebook\.com|fb\.watch)/i.test(url)) {
        return m.reply(`📥 Provide a valid Facebook video URL.\nExample: *${m.prefix}fb https://fb.watch/...*`);
      }

      await m.react('⏳').catch(() => {});
      const { buffer } = await downloadWithYtDlp(url, { audioOnly: false });
      await sock.sendMessage(
        m.chat,
        { video: buffer, caption: '📥 *Facebook Download*' },
        { quoted: m.raw }
      );
      await m.react('✅').catch(() => {});
    },
  },
];
