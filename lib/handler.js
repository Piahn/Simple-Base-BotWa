'use strict';

const { Chalk } = require('chalk');
const chalk = new Chalk;
const { decode } = require('./metadata.js')
const config = require('../config.js');

// ─── Per-sender command cooldown (in-memory) ─────
// Key: senderJID → { count, windowStart, lastCmd, lastCmdTime }
const _senderCooldown = new Map();

// Cleanup setiap 30 detik untuk mencegah memory leak
setInterval(() => {
  const now = Date.now();
  for (const [key, val] of _senderCooldown) {
    // Ubah fallback dari 5000 ke 450
    if (now - val.windowStart > (config.antispam.cooldownWindowMs || 450) * 2) {
      _senderCooldown.delete(key);
    }
  }
}, 30000);

/**
 * Message Handler — processes incoming serialized messages
 * and dispatches to the matching plugin WITHOUT switch/case.
 */
class Handler {
  /**
   * @param {object} opts
   * @param {import('./pluginLoader')} opts.pluginLoader
   * @param {import('./connection')} opts.conn - WuzapiClient
   * @param {import('./antiSpam')} opts.antiSpam
   * @param {object} opts.store
   */
  constructor({ pluginLoader, conn, antiSpam, store }) {
    this.pluginLoader = pluginLoader;
    this.conn = conn;
    this.antiSpam = antiSpam;
    this.store = store;
  }

  /**
   * Check per-sender cooldown rate limit.
   * Aturan Baru: 1 Command per 450 ms
   * Returns true jika diizinkan, false jika kena cooldown.
   * @param {string} sender - Sender JID
   * @param {string} command - Command name
   * @returns {{ allowed: boolean, remaining: number }}
   */
  _checkCooldown(sender, command) {
    // 1. Ubah parameter config bawaan ke 450ms dan max 1
    const windowMs = config.antispam.cooldownWindowMs || 450; 
    const maxCmds = config.antispam.cooldownMaxCmds || 1;     

    const now = Date.now();
    let data = _senderCooldown.get(sender);

    // 2. Jika belum ada data ATAU waktu sekarang sudah melewati 450ms dari command terakhir
    if (!data || (now - data.windowStart) > windowMs) {
      // Buat jendela waktu baru
      data = { count: 1, windowStart: now, lastCmd: command, lastCmdTime: now };
      _senderCooldown.set(sender, data);
      return { allowed: true, remaining: 0 };
    }

    // 3. Jika masuk ke blok ini, artinya user ngirim command LAGI 
    // dalam waktu kurang dari 450ms (karena maxCmds = 1). Otomatis Rate-Limited!
    data.count++;
    data.lastCmd = command;
    data.lastCmdTime = now;

    // Hitung sisa waktu cooldown yang harus ditunggu user (dalam milidetik)
    const remaining = windowMs - (now - data.windowStart);
    return { allowed: false, remaining };
  }

  /**
   * Check User isBanned
  */
  async _checkBan(sender) {
    const db = await Mongo_Schema.users.findOne({$or: [{jid: sender}, {lid: sender}]});
    let isBaned = db ? db.banned.time > 0 ? true : false : false;
    return isBaned;
  }

  /**
   * Handle an incoming serialized message.
   * @param {object} msg - Serialized message from serialize.js
   * @param {import('./connection')} [dynamicConn] - Optional specific connection to use
   * @param {string} [botId] - Optional bot ID for anti-spam checking
   */
  async handle(msg, dynamicConn = null, botId = 'bot-main') {
    const conn = dynamicConn || this.conn;

    // Ignore non-message events
    if (!msg.isMessage) return;
    if (msg.isLeena) return;

    // ─── Skip edited messages ────────────────────
    // Edited messages should NOT be re-processed as new commands.
    // This prevents cascading delays when users spam during edit phase.
    if (msg.isEdited) return;

    // Get Prefix Group & Private Chat
    if (msg.body.startsWith('cekprefix')) return conn.sendText(msg.from, `Prefix Chat ini: ${msg.groupData?.prefix || config.bot.prefix}`, msg)

    // Auto-fetch group name if it's empty (newly registered in DB)
    if (msg.groupData && !msg.groupData.name) {
      try {
        const meta = await global.groupCache.get(msg.from, conn);
        if (meta) {
          const name = meta.Name || meta.GroupName || meta.Subject || 'Unknown Group';
          msg.groupData.name = name;
          if (global.Mongo_System?.groups) {
            await global.mongoDB.updateGroup(msg.from, { name });
          }
        }
      } catch (err) {
        console.log(chalk.yellow(`[Handler] Failed to auto-fetch group name for ${msg.from}: ${err.message}`));
      }
    }



    if (msg.quoted) {
      if (msg.quoted.id.startsWith('AI-LEENA')) {
        msg.isCommand = true;
        msg.command = 'ai';
        msg.text = msg.body;
      };
      if (msg.quoted.body.includes('metadata') && msg.quoted.isLeena) {
        if (!isNaN(msg.body.split(' ')[0])) {
          let mtdt = await decode(msg.quoted.body.split('metadata:')[1].split('\n')[0]);
          let cmd = mtdt.split('|');
          let budy = cmd[msg.body.split(' ')[0] - 1];
          msg.isCommand = true;
          const prefix = msg.prefix;
          const withoutPrefix = budy.slice(prefix.length).trim();
          const parts = withoutPrefix.split(' ');
          msg.prefix = prefix;
msg.budi = withoutPrefix;
          msg.command = parts[0].toLowerCase();
          msg.args = withoutPrefix.split(' ').slice(1) || msg.body.split(' ').slice(1);
          msg.text = withoutPrefix.split(' ').slice(1).join(' ') || msg.body.split(' ').slice(1).join(' ');
        }
      }
    }


    // Ignore empty body or non-command messages
    if (!msg.isCommand) return;

    // ─── Anti-Spam Multi-Bot ──────────────────────
    // Only respond if this bot instance claimed the message
    if (!this.antiSpam.claim(msg.id, botId)) {
      console.log(chalk.gray(`[Handler] Skipped msg ${msg.id} (claimed by another bot, we are ${botId})`));
      return;
    }

    // Check Users isBanned??
    let isBan = await this._checkBan(msg.sender);
    if (isBan) return conn.sendText(msg.from, 'Kamu di Banned')

    // ─── Per-Sender Command Cooldown ─────────────
    // Prevents spam like .p .p .p .p from being processed all at once
    // Applies to ALL users including owners to protect system stability
    const cooldown = this._checkCooldown(msg.sender, msg.command);
    if (!cooldown.allowed) {
      console.log(chalk.yellow(`[Handler] Cooldown: ${msg.senderNumber} rate-limited for ${msg.command} (${Math.ceil(cooldown.remaining / 1000)}s left)`));
      return;
    }

    // ─── Find matching plugin ─────────────────────
    const plugin = this.pluginLoader.find(msg.command);

    if (!plugin) {
      // No plugin found for this command — silently ignore
      return;
    }

    // Database fetch has been moved up
    // ─── Permission checks ────────────────────────

    // Register-only check
    if (plugin.isRegistered) {
      if (global.mongoDB) {
        const isRegistered = await global.mongoDB.checkUserStatus(msg.sender);
        if (!isRegistered) {
          await conn.sendText(msg.from, `⛔ Fitur ini hanya untuk pengguna yang sudah terdaftar.\n\nKetik *${msg.prefix}register* untuk mendaftar.`);
          return;
        }
      }
    }

    // Owner-only check
    if (plugin.isOwner && !msg.isOwner) {
      await conn.sendText(msg.from, '⛔ Fitur ini hanya untuk owner bot.');
      return;
    }

    // Group-only check
    if (plugin.isGroup && !msg.isGroup) {
      await conn.sendText(msg.from, '⛔ Fitur ini hanya bisa digunakan di dalam grup.');
      return;
    }

    // Private-only check
    if (plugin.isPrivate && msg.isGroup) {
      await conn.sendText(msg.from, '⛔ Fitur ini hanya bisa digunakan di chat pribadi.');
      return;
    }

    // Admin-only check (group)
    if (plugin.isAdmin && msg.isGroup) {
      const isAdmin = await this._checkAdmin(msg.from, msg.sender, conn);
      if (!isAdmin) {
        await conn.sendText(msg.from, '⛔ Fitur ini hanya untuk admin grup.');
        return;
      }
    }

    // Bot must be admin check
    if (plugin.isBotAdmin && msg.isGroup) {
      const isBotAdmin = await this._checkAdmin(msg.from, conn.phone, conn);
      if (!isBotAdmin) {
        await conn.sendText(msg.from, '⛔ Bot harus menjadi admin untuk menggunakan fitur ini.');
        return;
      }
    }

    /**
    * Delete this
    // ─── Show "processing" indicator ──────────────
    if (plugin.wait) {
      await conn.react(msg.from, msg.id, '⏳').catch(() => { });
    }
    */

    // ─── Execute plugin handler ───────────────────
    try {
      console.log(chalk.blue(`[Handler] Executing: ${plugin.name} [${msg.command}] from ${msg.senderNumber}`));

      await plugin.handler(msg, {
        conn: conn,
        store: this.store,
        plugins: this.pluginLoader,
        args: msg.args,
        text: msg.text,
        prefix: msg.prefix,
        command: msg.command,
        groupData: msg.groupData,
      });

      /**
      * Delete this
      // React with success
      if (plugin.wait) {
        await conn.react(msg.from, msg.id, '✅').catch(() => { });
      }
      */
    } catch (err) {
      console.error(chalk.red(`[Handler] Error in plugin ${plugin.name}:`), err);
      await conn.sendText(
        msg.from,
        `❌ Error pada perintah *${msg.prefix}${msg.command}*:\n\`\`\`${err.message}\`\`\``
      ).catch(() => { });

      /**
      * Delete this
      if (plugin.wait) {
        await conn.react(msg.from, msg.id, '❌').catch(() => { });
      }
      */
    }
  }

  /**
   * Check if a JID is admin of a group.
   * @param {string} groupJID
   * @param {string|object} msgOrJid - msg object OR raw JID string
   * @param {import('./connection')} conn
   * @returns {boolean}
   */
  async _checkAdmin(groupJid, sender, conn = this.conn) {
    try {
      sender = sender.split('@')[0]?.split(':')[0] + '@s.whatsapp.net';
      let s = {};
      if (!global.groupCache) {
        let { data } = await conn.getGroupInfo(groupJid);
        s = data;
      }
      s = await groupCache.get(groupJid, conn);
      let role = s.Participants.find(s => s.PhoneNumber == sender);
      return role?.IsAdmin || false;
    } catch {
      return false;
    }

  /**
  * Ini doksli asli
  async _checkAdmin(groupJID, msgOrJid, conn = this.conn) {
    try {
      const userJID = typeof msgOrJid === 'string' ? msgOrJid : msgOrJid.sender;
      const userLID = typeof msgOrJid === 'string' ? null : msgOrJid.lid;

      // Use cached group metadata (MongoDB) to avoid WhatsApp rate limiting
      if (global.groupCache) {
        return global.groupCache.isAdmin(groupJID, userJID, userLID, conn);
      }
      // Fallback: direct API call
      const participants = await conn.getGroupParticipants(groupJID);
      const user = participants.find(p => {
        const jid = p.JID ? `${p.JID.User}@${p.JID.Server}` : '';
        return jid === userJID || (userLID && jid === userLID);
      });
      return user?.IsAdmin || user?.IsSuperAdmin || false;
    } catch {
      return false;
    }
    */
  }
}

module.exports = Handler;
