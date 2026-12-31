import axios from 'axios';
import { jidToNumber } from '../lib/serialize.js';

const TRUTHS = [
  'What is the most embarrassing thing you have ever done in public?',
  'Who in this group would you trust to hide a secret forever?',
  'What is the last lie you told?',
  'What is your biggest guilty pleasure song?',
  'Have you ever pretended to be busy just to ignore a text?',
  'What is one habit you wish you could break?',
  'Who was your first celebrity crush?',
  'What is the funniest rumor you have ever heard about yourself?',
  'If you could read one person’s mind in this group for 5 minutes, who would it be?',
  'What is the weirdest food combination you secretly enjoy?',
];

const DARES = [
  'Send a voice note singing the chorus of your favorite song!',
  'Type your next 3 messages in this group using ONLY emojis.',
  'Change your WhatsApp About/Bio to "I lost a dare 😭" for 30 minutes.',
  'Send the 5th sticker in your recent stickers with zero context.',
  'Compliment the person who messaged right before you in the most dramatic way possible.',
  'Tell a really bad dad joke right now.',
  'Speak in third person for the next 5 minutes in this chat.',
  'Send a selfie of your ceiling or floor right now.',
  'Type a full sentence with your eyes closed and send it without fixing typos!',
  'Mention someone in the group and tell them why they are awesome.',
];

const LOCAL_QUOTES = [
  { q: 'The best time to plant a tree was 20 years ago. The second best time is now.', a: 'Chinese Proverb' },
  { q: 'Simplicity is the soul of efficiency.', a: 'Austin Freeman' },
  { q: 'Do what you can, with what you have, where you are.', a: 'Theodore Roosevelt' },
  { q: 'It always seems impossible until it is done.', a: 'Nelson Mandela' },
  { q: 'Stay hungry, stay foolish.', a: 'Steve Jobs' },
];

const LOCAL_JOKES = [
  'Why do programmers prefer dark mode? Because light attracts bugs.',
  'Why did the developer go broke? Because he used up all his cache.',
  'A SQL query walks into a bar, walks up to two tables and asks: "Can I join you?"',
  'Why do Java developers wear glasses? Because they don’t C#.',
];

const EIGHT_BALL = [
  '🎱 It is certain.',
  '🎱 Without a doubt.',
  '🎱 Yes, definitely!',
  '🎱 Most likely.',
  '🎱 Ask again later.',
  '🎱 Cannot predict now.',
  '🎱 Don’t count on it.',
  '🎱 My sources say no.',
  '🎱 Very doubtful.',
];

// Active interactive games in memory per chat
export const activeTicTacToe = new Map();
export const activeTrivia = new Map();

const WIN_COMBOS = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
  [0, 4, 8], [2, 4, 6],
];

const NUM_EMOJIS = ['1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣', '6️⃣', '7️⃣', '8️⃣', '9️⃣'];

export function renderBoard(board) {
  const cells = board.map((cell, i) => (cell === 'X' ? '❌' : cell === 'O' ? '⭕' : NUM_EMOJIS[i]));
  return (
    `${cells[0]}${cells[1]}${cells[2]}\n` +
    `${cells[3]}${cells[4]}${cells[5]}\n` +
    `${cells[6]}${cells[7]}${cells[8]}`
  );
}

export function checkWinner(board) {
  for (const [a, b, c] of WIN_COMBOS) {
    if (board[a] && board[a] === board[b] && board[a] === board[c]) {
      return board[a];
    }
  }
  if (board.every(Boolean)) return 'DRAW';
  return null;
}

function decodeHtml(str = '') {
  return str
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

/**
 * Non-command message listener for live Tic-Tac-Toe moves (1-9) and Trivia answers (A-D).
 */
export async function onMessage(sock, m) {
  if (!m.body || m.isPrefixCmd) return false;

  // 1. Check active Trivia in this chat
  const trivia = activeTrivia.get(m.chat);
  if (trivia && /^[abcd]$/i.test(m.body.trim())) {
    const pickIdx = m.body.trim().toUpperCase().charCodeAt(0) - 65;
    if (pickIdx === trivia.correctIndex) {
      activeTrivia.delete(m.chat);
      await m.reply(
        `🎉 *CORRECT!* @${m.senderNumber} got it right!\n✅ Answer: *${trivia.options[trivia.correctIndex]}*`,
        { mentions: [m.sender] }
      );
      return true;
    } else {
      await m.react('❌').catch(() => {});
      return true;
    }
  }

  // 2. Check active Tic-Tac-Toe game in this chat
  const game = activeTicTacToe.get(m.chat);
  if (game && game.status === 'playing' && /^[1-9]$/.test(m.body.trim())) {
    const currentJid = game.turn === 'X' ? game.playerX : game.playerO;
    if (m.sender !== currentJid) return false;

    const idx = parseInt(m.body.trim(), 10) - 1;
    if (game.board[idx]) {
      await m.reply('⚠️ That square is already taken! Pick another number (1–9).');
      return true;
    }

    game.board[idx] = game.turn;
    const result = checkWinner(game.board);

    if (result === 'X' || result === 'O') {
      const winnerJid = result === 'X' ? game.playerX : game.playerO;
      activeTicTacToe.delete(m.chat);
      await sock.sendMessage(m.chat, {
        text:
          `🎮 *TIC-TAC-TOE — WINNER!*\n\n` +
          `${renderBoard(game.board)}\n\n` +
          `🏆 Congratulations @${jidToNumber(winnerJid)} (${result === 'X' ? '❌' : '⭕'})!`,
        mentions: [game.playerX, game.playerO],
      });
      return true;
    }

    if (result === 'DRAW') {
      activeTicTacToe.delete(m.chat);
      await sock.sendMessage(m.chat, {
        text: `🎮 *TIC-TAC-TOE — DRAW!*\n\n${renderBoard(game.board)}\n\n🤝 Well played!`,
        mentions: [game.playerX, game.playerO],
      });
      return true;
    }

    game.turn = game.turn === 'X' ? 'O' : 'X';
    const nextJid = game.turn === 'X' ? game.playerX : game.playerO;
    await sock.sendMessage(m.chat, {
      text:
        `🎮 *TIC-TAC-TOE*\n\n` +
        `${renderBoard(game.board)}\n\n` +
        `👉 Turn: @${jidToNumber(nextJid)} (${game.turn === 'X' ? '❌' : '⭕'})\n` +
        `_Reply with a number 1–9._`,
      mentions: [nextJid],
    });
    return true;
  }

  return false;
}

export const commands = [
  {
    name: 'truth',
    category: 'Fun & Games',
    description: 'Get a random Truth question',
    async execute(_sock, m) {
      const q = TRUTHS[Math.floor(Math.random() * TRUTHS.length)];
      await m.reply(`🫣 *TRUTH*\n\n${q}`);
    },
  },
  {
    name: 'dare',
    category: 'Fun & Games',
    description: 'Get a random Dare challenge',
    async execute(_sock, m) {
      const d = DARES[Math.floor(Math.random() * DARES.length)];
      await m.reply(`🔥 *DARE*\n\n${d}`);
    },
  },
  {
    name: 'td',
    aliases: ['truthordare'],
    category: 'Fun & Games',
    description: 'Randomly pick either a Truth or a Dare',
    async execute(_sock, m) {
      const isTruth = Math.random() < 0.5;
      const list = isTruth ? TRUTHS : DARES;
      const item = list[Math.floor(Math.random() * list.length)];
      await m.reply(`${isTruth ? '🫣 *TRUTH*' : '🔥 *DARE*'}\n\n${item}`);
    },
  },
  {
    name: 'joke',
    category: 'Fun & Games',
    description: 'Tell a random joke',
    async execute(_sock, m) {
      try {
        const { data } = await axios.get('https://official-joke-api.appspot.com/random_joke', { timeout: 8000 });
        if (data?.setup && data?.punchline) {
          return m.reply(`😂 *Joke*\n\n${data.setup}\n\n_${data.punchline}_`);
        }
      } catch {
        // fallback below
      }
      const fallback = LOCAL_JOKES[Math.floor(Math.random() * LOCAL_JOKES.length)];
      await m.reply(`😂 *Joke*\n\n${fallback}`);
    },
  },
  {
    name: 'quote',
    category: 'Fun & Games',
    description: 'Get an inspirational quote',
    async execute(_sock, m) {
      try {
        const { data } = await axios.get('https://zenquotes.io/api/random', { timeout: 8000 });
        const item = data?.[0];
        if (item?.q) {
          return m.reply(`💭 _"${item.q}"_\n\n— *${item.a || 'Unknown'}*`);
        }
      } catch {
        // fallback below
      }
      const item = LOCAL_QUOTES[Math.floor(Math.random() * LOCAL_QUOTES.length)];
      await m.reply(`💭 _"${item.q}"_\n\n— *${item.a}*`);
    },
  },
  {
    name: 'fact',
    category: 'Fun & Games',
    description: 'Get a random interesting fact',
    async execute(_sock, m) {
      try {
        const { data } = await axios.get('https://uselessfacts.jsph.pl/api/v2/facts/random?language=en', {
          timeout: 8000,
        });
        if (data?.text) return m.reply(`🧠 *Did You Know?*\n\n${data.text}`);
      } catch {
        // fallback
      }
      await m.reply('🧠 *Did You Know?*\n\nHoney never spoils—archaeologists found 3,000-year-old edible honey in Egyptian tombs.');
    },
  },
  {
    name: 'meme',
    category: 'Fun & Games',
    description: 'Fetch a random meme image',
    async execute(sock, m) {
      const { data } = await axios.get('https://meme-api.com/gimme', { timeout: 12_000 });
      if (!data?.url) return m.reply('❌ Could not fetch a meme right now.');
      await sock.sendMessage(
        m.chat,
        { image: { url: data.url }, caption: `🤣 *${data.title || 'Meme'}*\n📌 r/${data.subreddit || 'memes'}` },
        { quoted: m.raw }
      );
    },
  },
  {
    name: 'ship',
    aliases: ['love', 'match'],
    category: 'Fun & Games',
    description: 'Check love/friendship compatibility between two group members',
    usage: '@user1 [@user2]',
    groupOnly: true,
    async execute(sock, m) {
      const meta = await m.getGroupMetadata();
      const ids = meta.participants.map((p) => p.id);
      let p1 = m.mentionedJid[0] || m.sender;
      let p2 = m.mentionedJid[1] || m.quoted?.sender;

      if (!p2 || p2 === p1) {
        const others = ids.filter((id) => id !== p1);
        p2 = others[Math.floor(Math.random() * others.length)] || p1;
      }

      const pct = Math.floor(Math.random() * 101);
      const filled = Math.round(pct / 10);
      const bar = '❤️'.repeat(Math.min(filled, 10)) + '🤍'.repeat(Math.max(0, 10 - filled));
      const verdict =
        pct >= 85 ? 'Soulmates! 💍' : pct >= 60 ? 'Great chemistry! 🔥' : pct >= 35 ? 'Cute potential 👀' : 'Better as friends 😅';

      await sock.sendMessage(
        m.chat,
        {
          text:
            `💘 *SHIP METER*\n\n` +
            `@${jidToNumber(p1)} ❤️ @${jidToNumber(p2)}\n\n` +
            `${bar} *${pct}%*\n` +
            `💬 _${verdict}_`,
          mentions: [p1, p2],
        },
        { quoted: m.raw }
      );
    },
  },
  {
    name: '8ball',
    category: 'Fun & Games',
    description: 'Ask the Magic 8-Ball a yes/no question',
    usage: '<question>',
    async execute(_sock, m) {
      if (!m.text) return m.reply(`🎱 Ask a yes/no question! Example: *${m.prefix}8ball Will I win today?*`);
      const reply = EIGHT_BALL[Math.floor(Math.random() * EIGHT_BALL.length)];
      await m.reply(`❓ *Question:* ${m.text}\n${reply}`);
    },
  },
  {
    name: 'flip',
    aliases: ['coin'],
    category: 'Fun & Games',
    description: 'Flip a coin (Heads or Tails)',
    async execute(_sock, m) {
      const side = Math.random() < 0.5 ? '🪙 *HEADS!*' : '🪙 *TAILS!*';
      await m.reply(side);
    },
  },
  {
    name: 'roll',
    aliases: ['dice'],
    category: 'Fun & Games',
    description: 'Roll a 6-sided dice (or custom sides e.g. .roll 20)',
    usage: '[sides]',
    async execute(_sock, m) {
      const sides = Math.min(1000, Math.max(2, parseInt(m.args[0] || '6', 10) || 6));
      const val = Math.floor(Math.random() * sides) + 1;
      await m.reply(`🎲 You rolled a *${val}* (1–${sides})!`);
    },
  },
  {
    name: 'trivia',
    aliases: ['quiz'],
    category: 'Fun & Games',
    description: 'Start an interactive multiple-choice trivia question in chat',
    async execute(_sock, m) {
      const { data } = await axios.get('https://opentdb.com/api.php?amount=1&type=multiple', { timeout: 10_000 });
      const item = data?.results?.[0];
      if (!item) return m.reply('❌ Could not load a trivia question right now.');

      const question = decodeHtml(item.question);
      const correct = decodeHtml(item.correct_answer);
      const options = [...item.incorrect_answers.map(decodeHtml), correct].sort(() => Math.random() - 0.5);
      const correctIndex = options.indexOf(correct);

      activeTrivia.set(m.chat, { question, options, correctIndex, startedAt: Date.now() });

      const labels = ['A', 'B', 'C', 'D'];
      const choices = options.map((opt, i) => `*${labels[i]}.* ${opt}`).join('\n');

      await m.reply(
        `🧠 *TRIVIA QUIZ* (${decodeHtml(item.category)} • ${item.difficulty})\n\n` +
          `${question}\n\n` +
          `${choices}\n\n` +
          `_Reply with A, B, C, or D to answer!_`
      );
    },
  },
  {
    name: 'tictactoe',
    aliases: ['ttt'],
    category: 'Fun & Games',
    description: 'Play 2-player Tic-Tac-Toe right inside the chat',
    usage: '[join | quit | @opponent]',
    async execute(sock, m) {
      const sub = (m.args[0] || '').toLowerCase();
      const existing = activeTicTacToe.get(m.chat);

      if (sub === 'quit' || sub === 'end' || sub === 'stop') {
        if (!existing) return m.reply('ℹ️ No Tic-Tac-Toe game is active in this chat.');
        activeTicTacToe.delete(m.chat);
        return m.reply('🛑 Tic-Tac-Toe game ended.');
      }

      if (sub === 'join') {
        if (!existing || existing.status !== 'waiting') {
          return m.reply(`ℹ️ No open game to join. Start one with *${m.prefix}ttt*!`);
        }
        if (existing.playerX === m.sender) {
          return m.reply('😅 You cannot join your own game! Wait for someone else.');
        }
        existing.playerO = m.sender;
        existing.status = 'playing';

        return sock.sendMessage(m.chat, {
          text:
            `🎮 *TIC-TAC-TOE STARTED!*\n\n` +
            `❌ @${jidToNumber(existing.playerX)}\n` +
            `⭕ @${jidToNumber(existing.playerO)}\n\n` +
            `${renderBoard(existing.board)}\n\n` +
            `👉 First turn: @${jidToNumber(existing.playerX)} (reply with 1–9)`,
          mentions: [existing.playerX, existing.playerO],
        });
      }

      if (existing) {
        return m.reply(
          `⚠️ A Tic-Tac-Toe game is already active in this chat! Type *${m.prefix}ttt join* or *${m.prefix}ttt quit*.`
        );
      }

      const opponent = m.mentionedJid[0] || m.quoted?.sender || null;
      if (opponent && opponent !== m.sender) {
        const game = {
          playerX: m.sender,
          playerO: opponent,
          board: Array(9).fill(null),
          turn: 'X',
          status: 'playing',
        };
        activeTicTacToe.set(m.chat, game);
        return sock.sendMessage(m.chat, {
          text:
            `🎮 *TIC-TAC-TOE MATCH!*\n\n` +
            `❌ @${jidToNumber(game.playerX)}\n` +
            `⭕ @${jidToNumber(game.playerO)}\n\n` +
            `${renderBoard(game.board)}\n\n` +
            `👉 First turn: @${jidToNumber(game.playerX)} (reply with 1–9)`,
          mentions: [game.playerX, game.playerO],
        });
      }

      activeTicTacToe.set(m.chat, {
        playerX: m.sender,
        playerO: null,
        board: Array(9).fill(null),
        turn: 'X',
        status: 'waiting',
      });

      await sock.sendMessage(m.chat, {
        text:
          `🎮 *TIC-TAC-TOE LOBBY OPEN!*\n\n` +
          `❌ Player 1: @${jidToNumber(m.sender)}\n` +
          `⏳ Waiting for Player 2...\n\n` +
          `Type *${m.prefix}ttt join* to accept the challenge!`,
        mentions: [m.sender],
      });
    },
  },
];
