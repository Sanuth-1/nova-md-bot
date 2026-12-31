import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import webp from 'node-webpmux';
import config from '../config.js';

const execFileAsync = promisify(execFile);

let cachedFfmpegPath = null;

/**
 * Resolves a working ffmpeg binary: prefers system `ffmpeg`, falls back to `ffmpeg-static`.
 */
export async function getFfmpegPath() {
  if (cachedFfmpegPath) return cachedFfmpegPath;

  try {
    await execFileAsync('ffmpeg', ['-version'], { timeout: 5000 });
    cachedFfmpegPath = 'ffmpeg';
    return cachedFfmpegPath;
  } catch {
    // Try ffmpeg-static if its binary was downloaded
    try {
      const mod = await import('ffmpeg-static');
      const binPath = mod.default;
      if (binPath && fs.existsSync(binPath)) {
        cachedFfmpegPath = binPath;
        return cachedFfmpegPath;
      }
    } catch {
      // ignored
    }
  }
  throw new Error('ffmpeg is not installed. Install ffmpeg (apt install ffmpeg / pkg install ffmpeg) to convert media.');
}

function makeTempPath(ext) {
  const dir = path.join(os.tmpdir(), 'nova-md-media');
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, `${Date.now()}-${crypto.randomBytes(5).toString('hex')}.${ext}`);
}

function safeUnlink(filePath) {
  try {
    if (filePath && fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch {
    // ignore cleanup errors
  }
}

/**
 * Builds a WhatsApp-compatible EXIF buffer containing sticker pack name, author, and emojis.
 */
export function buildStickerExif({
  packname = config.stickerPack,
  author = config.stickerAuthor,
  categories = ['🤖'],
} = {}) {
  const json = {
    'sticker-pack-id': `com.novamd.${crypto.randomBytes(6).toString('hex')}`,
    'sticker-pack-name': String(packname),
    'sticker-pack-publisher': String(author),
    emojis: Array.isArray(categories) ? categories : ['🤖'],
  };

  const exifAttr = Buffer.from([
    0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00,
    0x01, 0x00, 0x41, 0x57, 0x07, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x16, 0x00, 0x00, 0x00,
  ]);
  const jsonBuff = Buffer.from(JSON.stringify(json), 'utf8');
  const exif = Buffer.concat([exifAttr, jsonBuff]);
  exif.writeUIntLE(jsonBuff.length, 14, 4);
  return exif;
}

/**
 * Attaches WhatsApp EXIF metadata (packname/author) to a WebP buffer.
 */
export async function writeExifToWebp(webpBuffer, metadata = {}) {
  const img = new webp.Image();
  await img.load(webpBuffer);
  img.exif = buildStickerExif(metadata);
  return await img.save(null);
}

/**
 * Converts an image buffer (jpg/png/webp) into a 512x512 WhatsApp WebP sticker with EXIF metadata.
 */
export async function imageToSticker(inputBuffer, metadata = {}) {
  const ffmpeg = await getFfmpegPath();
  const inFile = makeTempPath('img');
  const outFile = makeTempPath('webp');

  try {
    fs.writeFileSync(inFile, inputBuffer);
    await execFileAsync(
      ffmpeg,
      [
        '-y',
        '-i', inFile,
        '-vcodec', 'libwebp',
        '-vf', "scale='min(512,iw)':min'(512,ih)':force_original_aspect_ratio=decrease,fps=15,pad=512:512:-1:-1:color=white@0.0,split[a][b];[a]palettegen=reserve_transparent=on:transparency_color=ffffff[p];[b][p]paletteuse",
        '-loop', '0',
        '-preset', 'default',
        '-an',
        '-vsync', '0',
        outFile,
      ],
      { timeout: 30000 }
    );
    const webpBuf = fs.readFileSync(outFile);
    return await writeExifToWebp(webpBuf, metadata);
  } finally {
    safeUnlink(inFile);
    safeUnlink(outFile);
  }
}

/**
 * Converts a short video/gif buffer into an animated WhatsApp WebP sticker (max 8 seconds) with EXIF metadata.
 */
export async function videoToSticker(inputBuffer, metadata = {}) {
  const ffmpeg = await getFfmpegPath();
  const inFile = makeTempPath('mp4');
  const outFile = makeTempPath('webp');

  try {
    fs.writeFileSync(inFile, inputBuffer);
    await execFileAsync(
      ffmpeg,
      [
        '-y',
        '-i', inFile,
        '-t', '8',
        '-vcodec', 'libwebp',
        '-vf', "scale='min(320,iw)':min'(320,ih)':force_original_aspect_ratio=decrease,fps=12,pad=320:320:-1:-1:color=white@0.0",
        '-loop', '0',
        '-preset', 'default',
        '-an',
        '-vsync', '0',
        '-q:v', '55',
        outFile,
      ],
      { timeout: 45000 }
    );
    const webpBuf = fs.readFileSync(outFile);
    return await writeExifToWebp(webpBuf, metadata);
  } finally {
    safeUnlink(inFile);
    safeUnlink(outFile);
  }
}

/**
 * Converts a WebP sticker buffer into a PNG image buffer.
 */
export async function webpToPng(webpBuffer) {
  const ffmpeg = await getFfmpegPath();
  const inFile = makeTempPath('webp');
  const outFile = makeTempPath('png');

  try {
    fs.writeFileSync(inFile, webpBuffer);
    await execFileAsync(ffmpeg, ['-y', '-i', inFile, outFile], { timeout: 20000 });
    return fs.readFileSync(outFile);
  } finally {
    safeUnlink(inFile);
    safeUnlink(outFile);
  }
}

/**
 * Converts an audio buffer (mp3/m4a/webm) into WhatsApp PTT opus ogg buffer.
 */
export async function audioToPtt(audioBuffer) {
  const ffmpeg = await getFfmpegPath();
  const inFile = makeTempPath('audio');
  const outFile = makeTempPath('ogg');

  try {
    fs.writeFileSync(inFile, audioBuffer);
    await execFileAsync(
      ffmpeg,
      ['-y', '-i', inFile, '-c:a', 'libopus', '-b:a', '64k', '-vbr', 'on', outFile],
      { timeout: 30000 }
    );
    return fs.readFileSync(outFile);
  } finally {
    safeUnlink(inFile);
    safeUnlink(outFile);
  }
}
