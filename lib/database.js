import fs from 'node:fs';
import path from 'node:path';
import config from '../config.js';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = path.join(DATA_DIR, 'db.json');

const defaultData = () => ({
  settings: {
    prefix: config.prefix,
    mode: config.mode,
    autoViewStatus: config.autoViewStatus,
    autoLikeStatus: config.autoLikeStatus,
    autoLikeEmoji: config.autoLikeEmoji,
    autoReact: config.autoReact,
    autoRead: config.autoRead,
    maxWarnings: config.maxWarnings,
  },
  sudo: [],
  banned: [],
  groups: {},
  stats: {
    commandsRun: 0,
    messagesHandled: 0,
  },
});

class Database {
  constructor(filePath = DB_PATH) {
    this.filePath = filePath;
    this.data = defaultData();
    this._saveTimer = null;
    this.load();
  }

  load() {
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      if (fs.existsSync(this.filePath)) {
        const raw = fs.readFileSync(this.filePath, 'utf8');
        const parsed = JSON.parse(raw);
        this.data = {
          ...defaultData(),
          ...parsed,
          settings: { ...defaultData().settings, ...(parsed.settings || {}) },
          stats: { ...defaultData().stats, ...(parsed.stats || {}) },
          sudo: Array.isArray(parsed.sudo) ? parsed.sudo : [],
          banned: Array.isArray(parsed.banned) ? parsed.banned : [],
          groups: parsed.groups && typeof parsed.groups === 'object' ? parsed.groups : {},
        };
        if (
          typeof this.data.settings.prefix === 'string' &&
          (this.data.settings.prefix.includes('/com.termux/') || this.data.settings.prefix.startsWith('/usr'))
        ) {
          this.data.settings.prefix = config.prefix;
          this.saveSync();
        }
      } else {
        this.saveSync();
      }
    } catch (err) {
      console.error('[DB] Failed to load database, resetting to defaults:', err.message);
      this.data = defaultData();
    }
  }

  save() {
    if (this._saveTimer) clearTimeout(this._saveTimer);
    this._saveTimer = setTimeout(() => this.saveSync(), 150);
    if (this._saveTimer.unref) this._saveTimer.unref();
  }

  saveSync() {
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      const tmp = `${this.filePath}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2), 'utf8');
      fs.renameSync(tmp, this.filePath);
    } catch (err) {
      console.error('[DB] Failed to persist database:', err.message);
    }
  }

  getGroup(jid) {
    if (!this.data.groups[jid]) {
      this.data.groups[jid] = {
        antilink: false,
        antilinkAction: 'delete', // 'delete' | 'warn' | 'kick'
        welcome: false,
        welcomeText: '👋 Welcome @user to *@group*!\n\nPlease read the group description and enjoy your stay.\nMembers: @count',
        goodbye: false,
        goodbyeText: '👋 Goodbye @user! We will miss you in *@group*.',
        warnings: {},
      };
      this.save();
    }
    return this.data.groups[jid];
  }

  addWarning(groupJid, userNum) {
    const group = this.getGroup(groupJid);
    group.warnings[userNum] = (group.warnings[userNum] || 0) + 1;
    this.save();
    return group.warnings[userNum];
  }

  resetWarnings(groupJid, userNum) {
    const group = this.getGroup(groupJid);
    if (userNum) {
      delete group.warnings[userNum];
    } else {
      group.warnings = {};
    }
    this.save();
  }

  getWarnings(groupJid, userNum) {
    const group = this.getGroup(groupJid);
    return group.warnings[userNum] || 0;
  }

  isSudo(num) {
    const clean = String(num || '').replace(/[^0-9]/g, '');
    return config.ownerNumbers.includes(clean) || this.data.sudo.includes(clean);
  }

  isOwner(num) {
    const clean = String(num || '').replace(/[^0-9]/g, '');
    return config.ownerNumbers.includes(clean);
  }

  isBanned(num) {
    const clean = String(num || '').replace(/[^0-9]/g, '');
    return this.data.banned.includes(clean);
  }
}

export const db = new Database();
export { Database };
export default db;
