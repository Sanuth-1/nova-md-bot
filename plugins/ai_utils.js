import axios from 'axios';
import config from '../config.js';

/**
 * Safe arithmetic expression parser supporting + - * / % ^ and parentheses (no eval/Function).
 */
export function safeEvaluateMath(expr) {
  const cleaned = String(expr || '')
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/\s+/g, '');

  if (!cleaned || !/^[0-9+\-*/%^().]+$/.test(cleaned)) {
    throw new Error('Only numbers and operators (+, -, *, /, %, ^, parentheses) are allowed.');
  }

  let pos = 0;

  function parseExpression() {
    let val = parseTerm();
    while (pos < cleaned.length && (cleaned[pos] === '+' || cleaned[pos] === '-')) {
      const op = cleaned[pos++];
      const rhs = parseTerm();
      val = op === '+' ? val + rhs : val - rhs;
    }
    return val;
  }

  function parseTerm() {
    let val = parsePower();
    while (pos < cleaned.length && (cleaned[pos] === '*' || cleaned[pos] === '/' || cleaned[pos] === '%')) {
      const op = cleaned[pos++];
      const rhs = parsePower();
      if ((op === '/' || op === '%') && rhs === 0) throw new Error('Division by zero');
      val = op === '*' ? val * rhs : op === '/' ? val / rhs : val % rhs;
    }
    return val;
  }

  function parsePower() {
    let base = parseUnary();
    if (pos < cleaned.length && cleaned[pos] === '^') {
      pos++;
      const exp = parsePower();
      base = Math.pow(base, exp);
    }
    return base;
  }

  function parseUnary() {
    if (cleaned[pos] === '+') {
      pos++;
      return parseUnary();
    }
    if (cleaned[pos] === '-') {
      pos++;
      return -parseUnary();
    }
    return parsePrimary();
  }

  function parsePrimary() {
    if (cleaned[pos] === '(') {
      pos++;
      const val = parseExpression();
      if (cleaned[pos] !== ')') throw new Error('Unmatched parenthesis');
      pos++;
      return val;
    }
    const start = pos;
    while (pos < cleaned.length && /[0-9.]/.test(cleaned[pos])) pos++;
    if (start === pos) throw new Error('Unexpected character in expression');
    const num = Number(cleaned.slice(start, pos));
    if (!Number.isFinite(num)) throw new Error('Invalid number');
    return num;
  }

  const result = parseExpression();
  if (pos !== cleaned.length) throw new Error('Unexpected trailing characters');
  if (!Number.isFinite(result)) throw new Error('Result is out of range');
  return result;
}

async function askAi(prompt) {
  // 1. Google Gemini API if configured
  if (config.geminiApiKey) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${config.geminiApiKey}`;
    const { data } = await axios.post(
      url,
      {
        contents: [{ parts: [{ text: prompt }] }],
      },
      { timeout: 30_000 }
    );
    const reply = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (reply) return reply.trim();
  }

  // 2. OpenAI API if configured
  if (config.openaiApiKey) {
    const { data } = await axios.post(
      'https://api.openai.com/v1/chat/completions',
      {
        model: 'gpt-4o-mini',
        messages: [
          { role: 'system', content: `You are ${config.botName}, a concise, helpful WhatsApp AI assistant.` },
          { role: 'user', content: prompt },
        ],
      },
      {
        headers: { Authorization: `Bearer ${config.openaiApiKey}` },
        timeout: 30_000,
      }
    );
    const reply = data?.choices?.[0]?.message?.content;
    if (reply) return reply.trim();
  }

  // 3. Zero-config free fallback (Pollinations text endpoint)
  const { data } = await axios.get(`https://text.pollinations.ai/${encodeURIComponent(prompt)}`, {
    timeout: 30_000,
    responseType: 'text',
  });
  return String(data || '').trim() || 'I could not generate a response right now. Try again shortly.';
}

export const commands = [
  {
    name: 'ai',
    aliases: ['gpt', 'gemini', 'ask'],
    category: 'AI & Tools',
    description: 'Ask the AI assistant anything (uses Gemini, OpenAI, or free fallback)',
    usage: '<question>',
    async execute(_sock, m) {
      const prompt = m.text || m.quoted?.text;
      if (!prompt) return m.reply(`🤖 Usage: *${m.prefix}ai Explain quantum computing simply*`);

      await m.react('🤖').catch(() => {});
      const answer = await askAi(prompt);
      await m.reply(`🤖 *${config.botName} AI*\n\n${answer}`);
    },
  },
  {
    name: 'tts',
    aliases: ['say', 'speak'],
    category: 'AI & Tools',
    description: 'Convert text into a WhatsApp voice note',
    usage: '[lang] <text>',
    async execute(sock, m) {
      let lang = 'en';
      let phrase = m.text || m.quoted?.text || '';

      if (m.args.length >= 2 && /^[a-z]{2}(-[a-z]{2})?$/i.test(m.args[0])) {
        lang = m.args[0].toLowerCase();
        phrase = m.args.slice(1).join(' ');
      }

      if (!phrase) return m.reply(`🗣️ Usage: *${m.prefix}tts Hello everyone!* or *${m.prefix}tts fr Bonjour*`);
      if (phrase.length > 200) phrase = phrase.slice(0, 200);

      const ttsUrl = `https://translate.google.com/translate_tts?ie=UTF-8&q=${encodeURIComponent(phrase)}&tl=${encodeURIComponent(lang)}&client=tw-ob`;
      const { data } = await axios.get(ttsUrl, {
        responseType: 'arraybuffer',
        headers: { 'User-Agent': 'Mozilla/5.0' },
        timeout: 15_000,
      });

      await sock.sendMessage(
        m.chat,
        { audio: Buffer.from(data), mimetype: 'audio/mpeg', ptt: true },
        { quoted: m.raw }
      );
    },
  },
  {
    name: 'translate',
    aliases: ['tr', 'tl'],
    category: 'AI & Tools',
    description: 'Translate text or a replied message to another language',
    usage: '<lang_code> <text / reply>',
    async execute(_sock, m) {
      const targetLang = (m.args[0] || '').toLowerCase();
      const sourceText = m.args.slice(1).join(' ') || m.quoted?.text || '';

      if (!targetLang || !sourceText) {
        return m.reply(`🌐 Usage: *${m.prefix}tr es Good morning* (or reply to a message with *${m.prefix}tr en*)`);
      }

      const { data } = await axios.get('https://translate.googleapis.com/translate_a/single', {
        params: { client: 'gtx', sl: 'auto', tl: targetLang, dt: 't', q: sourceText },
        timeout: 15_000,
      });

      const translated = (data?.[0] || []).map((seg) => seg[0]).join('');
      const detected = data?.[2] || 'auto';
      await m.reply(`🌐 *Translation (${detected} → ${targetLang})*\n\n${translated}`);
    },
  },
  {
    name: 'weather',
    aliases: ['climate'],
    category: 'AI & Tools',
    description: 'Get live weather for any city',
    usage: '<city>',
    async execute(_sock, m) {
      if (!m.text) return m.reply(`🌤️ Usage: *${m.prefix}weather Lagos*`);

      const geo = await axios.get('https://geocoding-api.open-meteo.com/v1/search', {
        params: { name: m.text, count: 1, language: 'en', format: 'json' },
        timeout: 15_000,
      });
      const place = geo.data?.results?.[0];
      if (!place) return m.reply(`❌ City *${m.text}* not found.`);

      const w = await axios.get('https://api.open-meteo.com/v1/forecast', {
        params: {
          latitude: place.latitude,
          longitude: place.longitude,
          current: 'temperature_2m,relative_humidity_2m,apparent_temperature,wind_speed_10m,weather_code',
          daily: 'temperature_2m_max,temperature_2m_min',
          timezone: 'auto',
          forecast_days: 1,
        },
        timeout: 15_000,
      });

      const cur = w.data.current;
      const daily = w.data.daily;
      await m.reply(
        `🌤️ *Weather in ${place.name}, ${place.country}*\n\n` +
          `• 🌡️ *Temp:* ${cur.temperature_2m}°C (Feels like ${cur.apparent_temperature}°C)\n` +
          `• 📈 *High / Low:* ${daily.temperature_2m_max?.[0]}°C / ${daily.temperature_2m_min?.[0]}°C\n` +
          `• 💧 *Humidity:* ${cur.relative_humidity_2m}%\n` +
          `• 💨 *Wind:* ${cur.wind_speed_10m} km/h`
      );
    },
  },
  {
    name: 'lyrics',
    aliases: ['lyric'],
    category: 'AI & Tools',
    description: 'Find lyrics for a song',
    usage: '<song title>',
    async execute(_sock, m) {
      if (!m.text) return m.reply(`🎤 Usage: *${m.prefix}lyrics Essence Wizkid*`);

      const { data } = await axios.get('https://lrclib.net/api/search', {
        params: { q: m.text },
        timeout: 15_000,
      });

      const track = Array.isArray(data) ? data.find((t) => t.plainLyrics) : null;
      if (!track) return m.reply(`❌ No lyrics found for *${m.text}*.`);

      const lyricsText = track.plainLyrics.slice(0, 3500);
      await m.reply(
        `🎤 *${track.trackName}* — _${track.artistName}_\n\n${lyricsText}${track.plainLyrics.length > 3500 ? '\n\n...(truncated)' : ''}`
      );
    },
  },
  {
    name: 'wiki',
    aliases: ['wikipedia'],
    category: 'AI & Tools',
    description: 'Look up a summary on Wikipedia',
    usage: '<topic>',
    async execute(_sock, m) {
      if (!m.text) return m.reply(`📚 Usage: *${m.prefix}wiki Nigeria*`);

      try {
        const { data } = await axios.get(
          `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(m.text)}`,
          { timeout: 15_000 }
        );
        await m.reply(
          `📚 *${data.title}*\n\n${data.extract || 'No summary available.'}\n\n🔗 ${data.content_urls?.desktop?.page || ''}`
        );
      } catch {
        await m.reply(`❌ No Wikipedia article found for *${m.text}*.`);
      }
    },
  },
  {
    name: 'define',
    aliases: ['dict', 'meaning'],
    category: 'AI & Tools',
    description: 'Look up an English word in the dictionary',
    usage: '<word>',
    async execute(_sock, m) {
      const word = m.args[0];
      if (!word) return m.reply(`📖 Usage: *${m.prefix}define serendipity*`);

      try {
        const { data } = await axios.get(
          `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`,
          { timeout: 15_000 }
        );
        const entry = data?.[0];
        const meaning = entry?.meanings?.[0];
        const def = meaning?.definitions?.[0];

        await m.reply(
          `📖 *${entry.word}* ${entry.phonetic || ''}\n` +
            `_${meaning?.partOfSpeech || ''}_\n\n` +
            `• *Definition:* ${def?.definition || 'N/A'}\n` +
            (def?.example ? `• *Example:* "${def.example}"` : '')
        );
      } catch {
        await m.reply(`❌ Word *${word}* not found in dictionary.`);
      }
    },
  },
  {
    name: 'calc',
    aliases: ['math', 'calculate'],
    category: 'AI & Tools',
    description: 'Safely calculate a mathematical expression',
    usage: '<expression>',
    async execute(_sock, m) {
      if (!m.text) return m.reply(`🧮 Usage: *${m.prefix}calc (25 * 4) + 12^2*`);
      const result = safeEvaluateMath(m.text);
      await m.reply(`🧮 *Calculator*\n• Expression: \`${m.text}\`\n• Result: *${result}*`);
    },
  },
  {
    name: 'shorturl',
    aliases: ['shorten', 'tiny'],
    category: 'AI & Tools',
    description: 'Shorten a long URL with TinyURL',
    usage: '<url>',
    async execute(_sock, m) {
      const url = m.args[0];
      if (!url || !/^https?:\/\//i.test(url)) {
        return m.reply(`🔗 Provide a valid URL starting with http:// or https://`);
      }
      const { data } = await axios.get('https://tinyurl.com/api-create.php', {
        params: { url },
        timeout: 15_000,
      });
      await m.reply(`🔗 *Shortened URL:*\n${data}`);
    },
  },
  {
    name: 'qr',
    aliases: ['qrcode'],
    category: 'AI & Tools',
    description: 'Generate a QR code image from text or a URL',
    usage: '<text or URL>',
    async execute(sock, m) {
      const payload = m.text || m.quoted?.text;
      if (!payload) return m.reply(`📱 Usage: *${m.prefix}qr https://github.com*`);

      const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=512x512&data=${encodeURIComponent(payload)}`;
      await sock.sendMessage(
        m.chat,
        { image: { url: qrUrl }, caption: `📱 *QR Code for:* ${payload.slice(0, 100)}` },
        { quoted: m.raw }
      );
    },
  },
];
