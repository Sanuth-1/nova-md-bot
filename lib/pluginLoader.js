import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import db from './database.js';

const PLUGINS_DIR = path.resolve(process.cwd(), 'plugins');

export class PluginRegistry {
  constructor() {
    this.commands = new Map(); // commandName/alias -> plugin object
    this.plugins = []; // unique plugin list
    this.listeners = []; // non-command message hooks (e.g., interactive games)
  }

  clear() {
    this.commands.clear();
    this.plugins = [];
    this.listeners = [];
  }

  register(plugin) {
    if (!plugin || !plugin.name || typeof plugin.execute !== 'function') {
      throw new Error(`Invalid plugin definition: ${JSON.stringify(plugin)}`);
    }

    const normalized = {
      name: plugin.name.toLowerCase(),
      aliases: (plugin.aliases || []).map((a) => a.toLowerCase()),
      category: plugin.category || 'General',
      description: plugin.description || 'No description provided.',
      usage: plugin.usage || '',
      ownerOnly: Boolean(plugin.ownerOnly),
      sudoOnly: Boolean(plugin.sudoOnly),
      groupOnly: Boolean(plugin.groupOnly),
      adminOnly: Boolean(plugin.adminOnly),
      botAdminOnly: Boolean(plugin.botAdminOnly),
      execute: plugin.execute,
    };

    this.plugins.push(normalized);
    this.commands.set(normalized.name, normalized);
    for (const alias of normalized.aliases) {
      this.commands.set(alias, normalized);
    }
  }

  registerListener(fn) {
    if (typeof fn === 'function') {
      this.listeners.push(fn);
    }
  }

  async loadAll(dir = PLUGINS_DIR) {
    this.clear();
    if (!fs.existsSync(dir)) return 0;

    const files = fs
      .readdirSync(dir)
      .filter((f) => f.endsWith('.js'))
      .sort();

    let loaded = 0;
    const cacheBust = `?v=${Date.now()}`;

    for (const file of files) {
      const fullPath = path.join(dir, file);
      const url = `${pathToFileURL(fullPath).href}${cacheBust}`;
      try {
        const mod = await import(url);
        const list = mod.commands || mod.default || [];
        if (Array.isArray(list)) {
          for (const item of list) {
            this.register(item);
            loaded++;
          }
        } else if (list && typeof list === 'object' && list.name) {
          this.register(list);
          loaded++;
        }

        if (typeof mod.onMessage === 'function') {
          this.registerListener(mod.onMessage);
        }
      } catch (err) {
        console.error(`[PLUGINS] Failed to load ${file}:`, err.message);
      }
    }

    return loaded;
  }

  get(commandName) {
    return this.commands.get(String(commandName || '').toLowerCase()) || null;
  }

  getByCategory() {
    const grouped = new Map();
    for (const plugin of this.plugins) {
      if (!grouped.has(plugin.category)) grouped.set(plugin.category, []);
      grouped.get(plugin.category).push(plugin);
    }
    return grouped;
  }

  async dispatch(sock, m, context = {}) {
    // Run non-command listeners first (e.g. Tic-Tac-Toe moves / trivia answers)
    for (const listener of this.listeners) {
      try {
        const handled = await listener(sock, m, { registry: this, ...context });
        if (handled) return true;
      } catch (err) {
        console.error('[LISTENER] Error:', err.message);
      }
    }

    if (!m.isCmd || !m.command) return false;

    const plugin = this.get(m.command);
    if (!plugin) return false;

    // Mode check: private mode only allows owner/sudo
    if (db.data.settings.mode === 'private' && !m.isSudo) {
      return false;
    }

    // Banned check (never blocks owner)
    if (!m.isOwner && db.isBanned(m.senderNumber)) {
      await m.reply('🚫 You are banned from using this bot.');
      return true;
    }

    // Permission checks
    if (plugin.ownerOnly && !m.isOwner) {
      await m.reply('🔒 This command is restricted to the *Bot Owner*.');
      return true;
    }

    if (plugin.sudoOnly && !m.isSudo) {
      await m.reply('🔒 This command is restricted to *Owner / Sudo* users.');
      return true;
    }

    if (plugin.groupOnly && !m.isGroup) {
      await m.reply('👥 This command can only be used inside a *Group*.');
      return true;
    }

    if (m.isGroup && (plugin.adminOnly || plugin.botAdminOnly)) {
      const { isAdmin, isBotAdmin } = await m.getAdminStatus();
      if (plugin.adminOnly && !isAdmin) {
        await m.reply('🛡️ Only *Group Admins* can use this command.');
        return true;
      }
      if (plugin.botAdminOnly && !isBotAdmin) {
        await m.reply('⚠️ Please make me a *Group Admin* first so I can run this command.');
        return true;
      }
    }

    try {
      db.data.stats.commandsRun += 1;
      db.save();
      await plugin.execute(sock, m, { registry: this, ...context });
    } catch (err) {
      console.error(`[CMD:${plugin.name}] Error:`, err);
      await m.reply(`❌ Command *${m.prefix}${plugin.name}* failed:\n${err.message || 'Unknown error'}`);
    }

    return true;
  }
}

export const registry = new PluginRegistry();
export default registry;
