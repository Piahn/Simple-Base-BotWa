'use strict';

const chalk = require('chalk');
const { decode } = require('./metadata.js')
const config = require('../config.js');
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
          const prefix = config.bot.prefix;
          const withoutPrefix = budy.slice(prefix.length).trim();
          const parts = withoutPrefix.split(' ');
          msg.prefix = prefix;
          msg.command = parts[0].toLowerCase();
          msg.args = msg.body.split(' ').slice(1);
          msg.text = msg.body.split(' ').slice(1).join(' ');
        }
      }
    }
    // ─── Database Fetch & Auto-Register ───────────
    let groupData = null;
    if (msg.isGroup && global.mongoDB) {
      groupData = await global.mongoDB.getGroup(msg.from);
      // Auto-fetch group name if it's empty (newly registered in DB)
      if (groupData && !groupData.name) {
        try {
          const meta = await global.groupCache.get(msg.from, conn);
          if (meta) {
            const name = meta.Name || meta.GroupName || meta.Subject || 'Unknown Group';
            groupData.name = name;
            if (global.Mongo_System?.groups) {
              await global.mongoDB.updateGroup(msg.from, { name });
            }
          }
        } catch (err) {
          console.log(chalk.yellow(`[Handler] Failed to auto-fetch group name for ${msg.from}: ${err.message}`));
        }
      }
    }

    // ─── Custom Group Prefix Handler ───────────
    if (groupData && groupData.prefix) {
      const customPrefix = groupData.prefix;
      const bodyStr = (msg.body || '').trim();
      if (bodyStr.startsWith(customPrefix) && bodyStr.length > customPrefix.length && !/\s/.test(bodyStr[customPrefix.length])) {
        msg.isCommand = true;
        msg.prefix = customPrefix;
        const withoutPrefix = bodyStr.slice(customPrefix.length).trim();
        const parts = withoutPrefix.split(/\s+/);
        msg.command = parts[0].toLowerCase();
        msg.args = parts.slice(1);
        msg.text = parts.slice(1).join(' ');
      } else if (msg.isCommand && msg.prefix !== customPrefix) {
        msg.isCommand = false; // Override/Reject global prefix if group has custom prefix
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
      const isAdmin = await this._checkAdmin(msg.from, msg, conn);
      if (!isAdmin) {
        await conn.sendText(msg.from, '⛔ Fitur ini hanya untuk admin grup.');
        return;
      }
    }

    // Bot must be admin check
    if (plugin.isBotAdmin && msg.isGroup) {
      const botInfo = await conn.getMyInfo().catch(() => null);
      const botJID = botInfo?.data?.JID || '';
      if (botJID) {
        const isBotAdmin = await this._checkAdmin(msg.from, botJID, conn);
        if (!isBotAdmin) {
          await conn.sendText(msg.from, '⛔ Bot harus menjadi admin untuk menggunakan fitur ini.');
          return;
        }
      }
    }

    // ─── Show "processing" indicator ──────────────
    if (plugin.wait) {
      await conn.react(msg.from, msg.id, '⏳').catch(() => { });
    }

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
        groupData,
      });

      // React with success
      if (plugin.wait) {
        await conn.react(msg.from, msg.id, '✅').catch(() => { });
      }
    } catch (err) {
      console.error(chalk.red(`[Handler] Error in plugin ${plugin.name}:`), err);
      await conn.sendText(
        msg.from,
        `❌ Error pada perintah *${msg.prefix}${msg.command}*:\n\`\`\`${err.message}\`\`\``
      ).catch(() => { });

      if (plugin.wait) {
        await conn.react(msg.from, msg.id, '❌').catch(() => { });
      }
    }
  }

  /**
   * Check if a JID is admin of a group.
   * @param {string} groupJID
   * @param {string|object} msgOrJid - msg object OR raw JID string
   * @param {import('./connection')} conn
   * @returns {boolean}
   */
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
  }
}

module.exports = Handler;
