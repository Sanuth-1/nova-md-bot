import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { PluginRegistry } from '../lib/pluginLoader.js';
import { Database } from '../lib/database.js';
import { containsLink } from '../lib/groupEvents.js';
import { buildStickerExif } from '../lib/exif.js';
import { jidToNumber, numberToJid, serializeMessage } from '../lib/serialize.js';
import { createWebApp } from '../lib/webServer.js';
import { safeEvaluateMath } from '../plugins/ai_utils.js';
import { checkWinner, renderBoard } from '../plugins/games.js';
import config from '../config.js';

describe('NOVA-MD Bot Core Verification', () => {
  test('loads all plugins and registers expected commands & aliases', async () => {
    const registry = new PluginRegistry();
    const count = await registry.loadAll(path.resolve(process.cwd(), 'plugins'));

    assert.ok(count >= 50, `Expected at least 50 commands, loaded ${count}`);
    for (const name of [
      'menu', 'ping', 'alive', 'owner',
      'kick', 'add', 'promote', 'demote', 'tagall', 'hidetag', 'mute', 'unmute', 'antilink', 'welcome', 'goodbye', 'warn',
      'sticker', 's', 'take', 'toimg', 'vv',
      'play', 'song', 'video', 'yts', 'tiktok', 'ig', 'fb',
      'ai', 'gpt', 'tts', 'translate', 'tr', 'weather', 'lyrics', 'wiki', 'calc', 'qr',
      'truth', 'dare', 'joke', 'quote', 'meme', 'ship', 'trivia', 'tictactoe', 'ttt',
      'mode', 'sudo', 'ban', 'unban', 'autoreact', 'autostatus', 'broadcast', 'reload', 'session',
    ]) {
      assert.ok(registry.get(name), `Command or alias "${name}" should be registered`);
    }

    assert.ok(registry.listeners.length >= 1, 'Interactive game message listener should be registered');
  });

  test('Database persists group settings and warning counts', () => {
    const tmpFile = path.join(os.tmpdir(), `nova-md-test-db-${Date.now()}.json`);
    try {
      const testDb = new Database(tmpFile);
      const group = testDb.getGroup('12345@g.us');
      assert.equal(group.antilink, false);
      group.antilink = true;
      group.antilinkAction = 'warn';

      assert.equal(testDb.addWarning('12345@g.us', '2348011111111'), 1);
      assert.equal(testDb.addWarning('12345@g.us', '2348011111111'), 2);
      assert.equal(testDb.getWarnings('12345@g.us', '2348011111111'), 2);

      testDb.saveSync();
      const reloaded = new Database(tmpFile);
      assert.equal(reloaded.getGroup('12345@g.us').antilink, true);
      assert.equal(reloaded.getWarnings('12345@g.us', '2348011111111'), 2);

      reloaded.resetWarnings('12345@g.us', '2348011111111');
      assert.equal(reloaded.getWarnings('12345@g.us', '2348011111111'), 0);
    } finally {
      if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
    }
  });

  test('Anti-link regex detects URLs and group invites cleanly', () => {
    assert.equal(containsLink('Join https://chat.whatsapp.com/AbCdEf123456'), true);
    assert.equal(containsLink('Check out www.example.com now'), true);
    assert.equal(containsLink('DM me on t.me/mychannel'), true);
    assert.equal(containsLink('Hello everyone, good morning!'), false);
  });

  test('Sticker EXIF buffer includes packname and author metadata', () => {
    const exif = buildStickerExif({ packname: 'MyPack', author: 'Sanuth' });
    assert.ok(Buffer.isBuffer(exif));
    const asStr = exif.toString('utf8');
    assert.ok(asStr.includes('MyPack'));
    assert.ok(asStr.includes('Sanuth'));
  });

  test('Safe math evaluator computes arithmetic and blocks code injection', () => {
    assert.equal(safeEvaluateMath('(25 * 4) + 12^2'), 244);
    assert.equal(safeEvaluateMath('-5 + 10 / 2'), 0);
    assert.throws(() => safeEvaluateMath('process.exit(1)'));
    assert.throws(() => safeEvaluateMath('10 / 0'));
  });

  test('Tic-Tac-Toe engine detects wins, draws, and renders board', () => {
    assert.equal(checkWinner(['X', 'X', 'X', null, 'O', null, null, null, 'O']), 'X');
    assert.equal(checkWinner(['O', 'X', 'X', 'X', 'O', 'O', 'O', 'X', 'X']), 'DRAW');
    assert.equal(checkWinner(Array(9).fill(null)), null);
    assert.ok(renderBoard(Array(9).fill(null)).includes('1️⃣'));
  });

  test('Message serializer parses command, args, and enforces permission guards', async () => {
    const replies = [];
    const mockSock = {
      user: { id: '2349000000000:1@s.whatsapp.net' },
      sendMessage: async (_jid, content) => {
        replies.push(content.text || content);
        return { key: { id: 'sent-1' } };
      },
      groupMetadata: async () => ({
        id: '999@g.us',
        subject: 'Test Group',
        participants: [
          { id: '2348011111111@s.whatsapp.net', admin: null },
          { id: '2349000000000@s.whatsapp.net', admin: 'admin' },
        ],
      }),
    };

    const rawMsg = {
      key: {
        remoteJid: '999@g.us',
        fromMe: false,
        id: 'msg-1',
        participant: '2348011111111@s.whatsapp.net',
      },
      pushName: 'Tester',
      message: { conversation: 'sanuth kick @2348022222222' },
    };

    const m = await serializeMessage(mockSock, rawMsg);
    assert.equal(m.isGroup, true);
    assert.equal(m.isPrefixCmd, true);
    assert.equal(m.isCmd, true);
    assert.equal(m.command, 'kick');
    assert.deepEqual(m.args, ['@2348022222222']);
    assert.equal(m.prefix, 'Sanuth ');
    assert.equal(jidToNumber(numberToJid('2348012345678')), '2348012345678');

    // Non-command word starting with prefix must NOT misfire
    const normalMsg = await serializeMessage(mockSock, {
      ...rawMsg,
      message: { conversation: 'Sanuths phone is ringing' },
    });
    assert.equal(normalMsg.isCmd, false);

    // Messages sent from the user's own linked phone arrive wrapped in deviceSentMessage
    const ownPhoneMsg = await serializeMessage(mockSock, {
      key: {
        remoteJid: '999@g.us',
        fromMe: true,
        id: 'A51234567890ABCDEF',
      },
      pushName: 'Sanuth',
      message: {
        deviceSentMessage: {
          destinationJid: '999@g.us',
          message: { conversation: 'Sanuth menu' },
        },
      },
    });
    assert.equal(ownPhoneMsg.isPrefixCmd, true);
    assert.equal(ownPhoneMsg.isCmd, true);
    assert.equal(ownPhoneMsg.command, 'menu');

    // Replying directly to a bot message triggers commands without any prefix
    const replyToBotMsg = await serializeMessage(mockSock, {
      ...rawMsg,
      message: {
        extendedTextMessage: {
          text: 'kick @2348022222222',
          contextInfo: {
            stanzaId: 'bot-msg-1',
            participant: '2349000000000@s.whatsapp.net',
            quotedMessage: { conversation: 'Hello from Sanuth!' },
          },
        },
      },
    });
    assert.equal(replyToBotMsg.isReplyToBot, true);
    assert.equal(replyToBotMsg.isPrefixCmd, false);
    assert.equal(replyToBotMsg.isCmd, true);
    assert.equal(replyToBotMsg.command, 'kick');

    // Dispatching admin-only command as non-admin must be blocked with friendly notice
    const registry = new PluginRegistry();
    await registry.loadAll(path.resolve(process.cwd(), 'plugins'));
    await registry.dispatch(mockSock, replyToBotMsg, { startedAt: Date.now() });

    assert.ok(replies.some((r) => typeof r === 'string' && r.includes('Group Admins')));

    // Replying to bot with casual non-command text should be silently ignored
    const prevCount = replies.length;
    const casualReply = await serializeMessage(mockSock, {
      ...rawMsg,
      message: {
        extendedTextMessage: {
          text: 'thanks bro!',
          contextInfo: {
            stanzaId: 'bot-msg-2',
            participant: '2349000000000@s.whatsapp.net',
            quotedMessage: { conversation: 'Hello from Sanuth!' },
          },
        },
      },
    });
    await registry.dispatch(mockSock, casualReply, { startedAt: Date.now() });
    assert.equal(replies.length, prevCount);
  });

  test('Cloud PaaS web server serves dashboard, /health, /api/status, and /api/pair', async () => {
    const state = { startedAt: Date.now(), connected: false, latestQr: 'mock-qr-payload' };
    const app = createWebApp(state, {
      requestPairingCode: async (phone) => {
        assert.equal(phone, '2348012345678');
        return 'ABCD1234';
      },
    });

    const server = await new Promise((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });

    try {
      const { port } = server.address();
      const base = `http://127.0.0.1:${port}`;

      const healthRes = await fetch(`${base}/health`);
      assert.equal(healthRes.status, 200);
      const healthJson = await healthRes.json();
      assert.equal(healthJson.ok, true);

      const htmlRes = await fetch(`${base}/`);
      assert.equal(htmlRes.status, 200);
      const html = await htmlRes.text();
      assert.ok(html.includes('Cloud PaaS Pairing'));

      const statusRes = await fetch(`${base}/api/status`);
      const statusJson = await statusRes.json();
      assert.equal(statusJson.qr, 'mock-qr-payload');

      const pairRes = await fetch(`${base}/api/pair`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: '+234 801 234 5678' }),
      });
      assert.equal(pairRes.status, 200);
      const pairJson = await pairRes.json();
      assert.equal(pairJson.code, 'ABCD-1234');

      // Ensure /api/session is blocked when WEB_PASSWORD is not set
      const prevPwd = config.webPanelPassword;
      config.webPanelPassword = '';
      const sessRes = await fetch(`${base}/api/session`, { method: 'POST' });
      assert.equal(sessRes.status, 403);
      config.webPanelPassword = prevPwd;
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  test('Cloud PaaS, Panel, VPS, and Termux deployment files exist and parse cleanly', () => {
    for (const file of [
      'render.yaml',
      'app.json',
      'Procfile',
      'railway.json',
      'fly.toml',
      'heroku.yml',
      'Dockerfile',
      'panel/egg-sanuth-bot.json',
      'scripts/install-vps.sh',
      'scripts/install-termux.sh',
    ]) {
      assert.ok(fs.existsSync(path.resolve(process.cwd(), file)), `${file} should exist`);
    }
    const appJson = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'app.json'), 'utf8'));
    assert.equal(appJson.stack, 'container');
    const railwayJson = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'railway.json'), 'utf8'));
    assert.equal(railwayJson.build.builder, 'DOCKERFILE');
    const eggJson = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'panel/egg-sanuth-bot.json'), 'utf8'));
    assert.equal(eggJson.meta.version, 'PTDL_v2');
  });
});
