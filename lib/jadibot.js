
'use strict';

const fs = require('fs');
const path = require('path');
const { Chalk } = require('chalk');
const chalk = new Chalk;
const cron = require('node-cron');
const WuzapiClient = require('./connection');
const config = require('../config');

/**
 * Generate random alphanumeric string
 * @param {number} len
 */
function generateRandom(len = 7) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let result = '';
  for (let i = 0; i < len; i++) result += chars.charAt(Math.floor(Math.random() * chars.length));
  return result;
}

/**
 * JadiBot Manager — manages sub-bot (jadibot) sessions.
 *
 * Features:
 * - Register new sub-bots via wuzapi multi-session
 * - Persistent session storage (survives restarts)
 * - Auto-reconnect every 30 seconds via cron
 * - Restore all sessions on startup
 * - Owner tracking per jadibot
 * - Unique keyid per jadibot
 * - killbot ban list (permanent ban)
 * - maxBot slot limit
 * - Each sub-bot gets its own WuzapiClient instance
 */
class JadiBotManager {
  constructor() {
    this.sessionsDir = path.resolve(config.paths.jadibot);
    this.bots = new Map(); // phone -> { client, status, sessionData }
    this.killbot = []; // Array of banned JIDs (permanent)
    this.frozen = new Map(); // JID -> { expiresAt, reason, phone, ownerJid }
    this._cronJob = null;
    this._reconnecting = false; // Guard against cron overlap
    this._killbotFile = path.join(this.sessionsDir, '_killbot.json');
    this._frozenFile = path.join(this.sessionsDir, '_frozen.json');

    // Ensure sessions directory exists
    if (!fs.existsSync(this.sessionsDir)) {
      fs.mkdirSync(this.sessionsDir, { recursive: true });
    }

    // Load killbot ban list & frozen list
    this._loadKillbot();
    this._loadFrozen();
  }

  // ─── Killbot (Ban List) ──────────────────────────

  _loadKillbot() {
    try {
      if (fs.existsSync(this._killbotFile)) {
        this.killbot = JSON.parse(fs.readFileSync(this._killbotFile, 'utf-8'));
      }
    } catch {
      this.killbot = [];
    }
  }

  _saveKillbot() {
    try {
      fs.writeFileSync(this._killbotFile, JSON.stringify(this.killbot, null, 2), 'utf-8');
    } catch (err) {
      console.error(chalk.red('[JadiBot] Failed to save killbot list:'), err.message);
    }
  }

  /**
   * Check if a JID is banned (permanent).
   * @param {string} jid
   */
  isKilled(jid) {
    return this.killbot.includes(jid);
  }

  // ─── Freeze (Temporary Ban) ───────────────────────

  _loadFrozen() {
    try {
      if (fs.existsSync(this._frozenFile)) {
        const data = JSON.parse(fs.readFileSync(this._frozenFile, 'utf-8'));
        this.frozen = new Map(Object.entries(data));
        // Cleanup expired on load
        this._cleanupFrozen();
      }
    } catch {
      this.frozen = new Map();
    }
  }

  _saveFrozen() {
    try {
      const obj = Object.fromEntries(this.frozen);
      fs.writeFileSync(this._frozenFile, JSON.stringify(obj, null, 2), 'utf-8');
    } catch (err) {
      console.error(chalk.red('[JadiBot] Failed to save frozen list:'), err.message);
    }
  }

  _cleanupFrozen() {
    const now = Date.now();
    for (const [jid, info] of this.frozen) {
      if (info.expiresAt <= now) {
        this.frozen.delete(jid);
      }
    }
    this._saveFrozen();
  }

  /**
   * Check if a JID is frozen (temporarily banned).
   * Returns the freeze info if active, or null if not frozen.
   * @param {string} jid
   * @returns {object|null}
   */
  isFrozen(jid) {
    const info = this.frozen.get(jid);
    if (!info) return null;
    if (info.expiresAt <= Date.now()) {
      this.frozen.delete(jid);
      this._saveFrozen();
      return null;
    }
    return info;
  }

  /**
   * Freeze (temporarily ban) a jadibot.
   * Disconnects the bot, removes the session, and blocks for `durationMs`.
   * @param {string} phone
   * @param {number} durationMs - Ban duration in milliseconds (default: 1 hour)
   * @param {string} reason - Reason for freeze
   * @returns {object}
   */
  async freezeBot(phone, durationMs = 3600000, reason = 'Pelanggaran aturan') {
    const cleanPhone = phone.replace(/[^0-9]/g, '');
    const jidTarget = cleanPhone + '@s.whatsapp.net';
    const bot = this.bots.get(cleanPhone);
    const botOwner = bot?.sessionData?.owner || '';
    const keyid = bot?.sessionData?.keyid || '-';
    const expiresAt = Date.now() + durationMs;

    // 1. Disconnect and remove from active bots
    if (bot) {
      try {
        await bot.client.disconnect().catch(() => { });
        bot.client.destroy(); // Release socket/axios resources
      } catch { }
      this.bots.delete(cleanPhone);
    }

    // 2. Remove session file
    const sessionFile = path.join(this.sessionsDir, `${cleanPhone}.json`);
    if (fs.existsSync(sessionFile)) fs.unlinkSync(sessionFile);

    // 3. Add both bot JID and owner JID to frozen map
    this.frozen.set(jidTarget, { expiresAt, reason, phone: cleanPhone, ownerJid: botOwner });
    if (botOwner) {
      this.frozen.set(botOwner, { expiresAt, reason, phone: cleanPhone, ownerJid: botOwner });
    }
    this._saveFrozen();

    const durationStr = this._formatDuration(durationMs);
    console.log(chalk.hex('#FFA500')(`[JadiBot] Frozen: ${cleanPhone} for ${durationStr} (reason: ${reason})`));

    return {
      success: true,
      message: `Bot ${cleanPhone} telah dibekukan selama *${durationStr}*!\n\n◦ *ID:* ${keyid}\n◦ *Alasan:* ${reason}\n◦ *Berakhir:* ${new Date(expiresAt).toLocaleString('id-ID')}`,
      keyid,
      expiresAt,
    };
  }

  /**
   * Manually unfreeze a jadibot before the timer expires.
   * @param {string} phone
   */
  unfreezeBot(phone) {
    const cleanPhone = phone.replace(/[^0-9]/g, '');
    const jidTarget = cleanPhone + '@s.whatsapp.net';
    const info = this.frozen.get(jidTarget);

    if (!info) {
      return { success: false, message: `Bot ${cleanPhone} tidak sedang dibekukan.` };
    }

    // Remove both JID and owner from frozen
    this.frozen.delete(jidTarget);
    if (info.ownerJid) this.frozen.delete(info.ownerJid);
    this._saveFrozen();

    console.log(chalk.green(`[JadiBot] Unfrozen: ${cleanPhone}`));
    return { success: true, message: `Bot ${cleanPhone} telah di-unfreeze! Sekarang bisa mendaftar ulang.` };
  }

  /**
   * Format ms to readable duration string.
   */
  _formatDuration(ms) {
    const s = Math.floor(ms / 1000);
    const m = Math.floor(s / 60);
    const h = Math.floor(m / 60);
    if (h > 0) return `${h} jam${m % 60 > 0 ? ` ${m % 60} menit` : ''}`;
    if (m > 0) return `${m} menit`;
    return `${s} detik`;
  }

  // ─── Server Routing ──────────────────────────────

  /**
   * Count how many bots are on a given server URL.
   * @param {string} serverUrl
   */
  _countBotsOnServer(serverUrl) {
    let count = 0;
    for (const [, bot] of this.bots) {
      if (bot.sessionData.serverUrl === serverUrl) count++;
    }
    return count;
  }

  /**
   * Pick the server with the most available slots.
   * @returns {{ id, name, url, token, maxSlots } | null}
   */
  _pickServer() {
    const servers = config.wuzapi.servers || [];
    let best = null;
    let bestAvailable = -1;

    for (const srv of servers) {
      const used = this._countBotsOnServer(srv.url);
      const available = srv.maxSlots - used;
      if (available > bestAvailable) {
        bestAvailable = available;
        best = srv;
      }
    }

    return bestAvailable > 0 ? best : null;
  }

  /**
   * Get server config object by URL (for display/lookup).
   * @param {string} serverUrl
   */
  _getServerByUrl(serverUrl) {
    return (config.wuzapi.servers || []).find(s => s.url === serverUrl) || null;
  }

  // ─── Init ────────────────────────────────────────

  /**
   * Initialize: restore all saved sessions and start auto-reconnect.
   */
  async init() {
    console.log(chalk.cyan('[JadiBot] Initializing JadiBot Manager...'));
    console.log(chalk.cyan(`[JadiBot] Detected ${config.wuzapi.servers.length} Wuzapi server(s):`));
    for (const srv of config.wuzapi.servers) {
      console.log(chalk.cyan(`  → ${srv.name}: ${srv.url} (max ${srv.maxSlots} slots)`));
    }
    await this.restoreAll();

    // Start auto-reconnect cron (every 60 seconds)
    this._cronJob = cron.schedule('*/60 * * * * *', () => {
      // Guard: skip if previous reconnect cycle is still running
      if (this._reconnecting) return;
      this._autoReconnect();
    });

    console.log(chalk.green('[JadiBot] Auto-reconnect cron started (every 60s)'));
  }

  // ─── Add Bot ─────────────────────────────────────

  /**
   * Register a new sub-bot.
   * @param {string} phone - Phone number (e.g. 6281234567890)
   * @param {string} ownerJid - JID of the person who registered this bot
   * @returns {object} - { success, message, qr?, keyid? }
   */
  async addBot(phone, ownerJid = '') {
    const cleanPhone = phone.replace(/[^0-9]/g, '');
    const jid = cleanPhone + '@s.whatsapp.net';

    // Check permanent ban
    if (this.isKilled(jid) || this.isKilled(ownerJid)) {
      return { success: false, message: 'Nomor ini telah di-banned permanen dari layanan JadiBot!' };
    }

    // Check temporary freeze
    const frozenInfo = this.isFrozen(jid) || this.isFrozen(ownerJid);
    if (frozenInfo) {
      const remaining = frozenInfo.expiresAt - Date.now();
      const remainStr = this._formatDuration(remaining);
      return { success: false, message: `Nomor ini sedang dibekukan! ❄️\n◦ Sisa waktu: *${remainStr}*\n◦ Berakhir: ${new Date(frozenInfo.expiresAt).toLocaleString('id-ID')}` };
    }

    // Check global maxBot
    if (this.bots.size >= (config.jadibot?.maxBot || 20)) {
      return { success: false, message: `Slot JadiBot penuh! (${this.bots.size}/${config.jadibot?.maxBot || 20}). Hubungi developer.` };
    }

    // Check duplicate owner
    if (ownerJid) {
      const existingByOwner = this.getByOwner(ownerJid);
      if (existingByOwner) {
        return { success: false, message: `Kamu sudah menjadi owner JadiBot (${existingByOwner.phone})! Hapus dulu sebelum mendaftarkan yang baru.` };
      }
    }

    if (this.bots.has(cleanPhone)) {
      const existing = this.bots.get(cleanPhone);
      if (existing.status === 'connected') {
        return { success: false, message: 'Bot sudah terdaftar dan terhubung.' };
      }
    }

    // ─── Pick the least-loaded server ────────────
    const targetServer = this._pickServer();
    if (!targetServer) {
      return { success: false, message: 'Semua server JadiBot penuh! Tidak ada slot tersedia.' };
    }

    try {
      // 1. Create a NEW user in Wuzapi via Admin API on target server
      const subToken = `jb_${cleanPhone}_${Date.now()}`;
      const webhookUrl = `http://${config.webhook.host === '0.0.0.0' ? 'localhost' : config.webhook.host}:${config.webhook.port}/webhook`;
      const axios = require('axios');

      if (!config.wuzapi.adminToken) {
        return { success: false, message: 'WUZAPI_ADMIN_TOKEN tidak dikonfigurasi di .env' };
      }

      await axios.post(`${targetServer.url.replace(/\/+$/, '')}/admin/users`, {
        name: `jadibot_${cleanPhone}`,
        token: subToken,
        webhook: webhookUrl,
        events: 'All',     //'Message,ReadReceipt,Presence,ChatPresence',
      }, {
        headers: {
          Authorization: config.wuzapi.adminToken,
          'Content-Type': 'application/json',
        },
      }).catch(err => {
        const msg = err.response?.data?.message || err.message;
        throw new Error(`Gagal membuat user di Wuzapi (${targetServer.name}): ${msg}`);
      });

      // 2. Create a new WuzapiClient pointing to the TARGET server
      const client = new WuzapiClient({
        baseURL: targetServer.url,
        token: subToken,
        phone: cleanPhone,
      });

      // Attempt to connect
      await client.connect().catch(() => null);

      // Generate unique keyid
      const keyid = generateRandom(7);

      // Save session data with server routing info
      const sessionData = {
        phone: cleanPhone,
        wuzapiToken: subToken,
        serverUrl: targetServer.url,
        serverName: targetServer.name,
        owner: ownerJid,
        keyid,
        createdAt: Date.now(),
        lastConnected: Date.now(),
        active: true,
      };

      this.bots.set(cleanPhone, {
        client,
        status: 'connecting',
        sessionData,
      });

      // Persist session to disk
      this._saveSession(cleanPhone, sessionData);

      console.log(chalk.green(`[JadiBot] Added sub-bot: ${cleanPhone} → ${targetServer.name} (owner: ${ownerJid}, keyid: ${keyid})`));

      // Try to get QR code for pairing
      const qr = await client.getQR().catch(() => null);

      return {
        success: true,
        message: `Sub-bot ${cleanPhone} berhasil didaftarkan! (${targetServer.name})`,
        qr: qr?.data?.QRCode || null,
        keyid,
        serverName: targetServer.name,
        pairingSupported: true,
      };
    } catch (err) {
      console.error(chalk.red(`[JadiBot] Failed to add bot ${cleanPhone}:`), err.message);
      return { success: false, message: `Gagal mendaftarkan bot: ${err.message}` };
    }
  }

  // ─── Pair Bot ────────────────────────────────────

  /**
   * Pair a sub-bot using phone number (pairing code method).
   * @param {string} phone
   */
  async pairBot(phone) {
    const cleanPhone = phone.replace(/[^0-9]/g, '');
    const bot = this.bots.get(cleanPhone);

    if (!bot) {
      return { success: false, message: 'Bot belum terdaftar. Gunakan .jadibot terlebih dahulu.' };
    }

    try {
      const result = await bot.client.pairPhone(cleanPhone);
      const code = result?.data?.LinkingCode || result?.data?.PairCode || 'N/A';
      return {
        success: true,
        message: `Pairing code untuk ${cleanPhone}: *${code}*`,
        pairCode: code,
      };
    } catch (err) {
      return { success: false, message: `Gagal pair: ${err.message}` };
    }
  }

  // ─── Stop Bot (by owner) ─────────────────────────

  /**
   * Stop and remove a sub-bot (called by the jadibot owner).
   * @param {string} phone
   * @param {string} [callerJid] - who is stopping it
   */
  async stopBot(phone, callerJid = '') {
    const cleanPhone = phone.replace(/[^0-9]/g, '');
    const bot = this.bots.get(cleanPhone);

    if (!bot) {
      return { success: false, message: 'Bot tidak ditemukan di daftar JadiBot.' };
    }

    // Check ownership (unless caller is bot owner)
    const isMainOwner = config.bot.owner.includes(callerJid.replace(/@.+/, ''));
    if (callerJid && bot.sessionData.owner && bot.sessionData.owner !== callerJid && !isMainOwner) {
      return { success: false, message: 'Kamu bukan owner JadiBot dengan nomor tersebut!' };
    }

    try {
      await bot.client.disconnect().catch(() => { });
      bot.client.destroy(); // Release socket/axios resources
    } catch { }

    this.bots.delete(cleanPhone);

    // Remove session file
    const sessionFile = path.join(this.sessionsDir, `${cleanPhone}.json`);
    if (fs.existsSync(sessionFile)) fs.unlinkSync(sessionFile);

    console.log(chalk.yellow(`[JadiBot] Stopped sub-bot: ${cleanPhone} (by ${callerJid})`));
    return {
      success: true,
      message: `Sukses menghapus sesi bot!\n\nNomor: ${cleanPhone}\nID: ${bot.sessionData.keyid || '-'}`,
      keyid: bot.sessionData.keyid,
    };
  }

  // ─── Kill Bot (permanent ban) ────────────────────

  /**
   * Kill and permanently ban a sub-bot.
   * @param {string} phone
   */
  async killBot(phone) {
    const cleanPhone = phone.replace(/[^0-9]/g, '');
    const jidTarget = cleanPhone + '@s.whatsapp.net';
    const bot = this.bots.get(cleanPhone);
    const botOwner = bot?.sessionData?.owner || '';
    const keyid = bot?.sessionData?.keyid || '-';

    // Disconnect and delete
    if (bot) {
      try {
        await bot.client.disconnect().catch(() => { });
        bot.client.destroy(); // Release socket/axios resources
      } catch { }
      this.bots.delete(cleanPhone);
    }

    // Remove session file
    const sessionFile = path.join(this.sessionsDir, `${cleanPhone}.json`);
    if (fs.existsSync(sessionFile)) fs.unlinkSync(sessionFile);

    // Add to killbot ban list
    if (!this.killbot.includes(jidTarget)) this.killbot.push(jidTarget);
    if (botOwner && !this.killbot.includes(botOwner)) this.killbot.push(botOwner);
    this._saveKillbot();

    console.log(chalk.red(`[JadiBot] Killed & banned: ${cleanPhone}`));
    return {
      success: true,
      message: `Sukses menghapus sesi bot dan membanned user!\n\nNomor: ${cleanPhone}\nID: ${keyid}`,
      keyid,
    };
  }

  // ─── Query Helpers ───────────────────────────────

  /**
   * Find a jadibot by its owner JID.
   * @param {string} ownerJid
   */
  getByOwner(ownerJid) {
    for (const [phone, bot] of this.bots) {
      if (bot.sessionData.owner === ownerJid) {
        return { phone, ...bot.sessionData };
      }
    }
    return null;
  }

  /**
   * Get a sub-bot's WuzapiClient.
   * @param {string} phone
   */
  getClient(phone) {
    const cleanPhone = phone.replace(/[^0-9]/g, '');
    const bot = this.bots.get(cleanPhone);
    return bot?.client || null;
  }

  // ─── List & Status ───────────────────────────────

  /**
   * List all registered sub-bots with detailed info.
   */
  async listBots() {
    const list = [];
    for (const [phone, bot] of this.bots) {
      let status = bot.status;
      let listgc = 'failed';

      // Quick status check
      try {
        const res = await bot.client.getStatus().catch(() => null);
        status = (res?.data?.connected && res?.data?.loggedIn) ? 'Online' : 'Offline';
        const ras = await bot.client.getGroupsList().catch(() => null);
        listgc = ras?.data?.Groups?.length;
      } catch {
        status = 'Offline';
      }

      list.push({
        phone,
        status,
        listgc,
        keyid: bot.sessionData.keyid || '-',
        owner: bot.sessionData.owner || '-',
        serverName: bot.sessionData.serverName || 'Server 1',
        serverUrl: bot.sessionData.serverUrl || config.wuzapi.url,
        createdAt: bot.sessionData.createdAt,
        lastConnected: bot.sessionData.lastConnected,
      });
    }
    return list;
  }

  /**
   * List all sub-bots with JID + LID (fetched from Wuzapi /user/info).
   * @returns {Array<{phone, status, jid, lid, keyid, owner}>}
   */
  async listBotsWithJid() {
    const list = [];
    const cleanId = id => id ? id.replace(/:\d+@/, '@') : null;

    for (const [phone, bot] of this.bots) {
      const entry = {
        phone,
        status: bot.status || 'unknown',
        jid: null,
        lid: null,
        name: null,
        keyid: bot.sessionData?.keyid || '-',
        owner: bot.sessionData?.owner || '-',
      };

      try {
        const data = (await bot.client.getStatus()).data || {};
        const rawJid = data.jid || data.JID || null;
        
        entry.jid = cleanId(rawJid);
        entry.name = data.name || data.Name || null;
        entry.status = data.connected ? 'Online' : 'Offline';

        if (rawJid) {
          const lidData = (await bot.client.getUserLID(rawJid).catch(() => null))?.data || {};
          entry.lid = cleanId(lidData.lid || lidData.LID) || null;
        }
      } catch (err) {
        entry.status = 'Error';
      }

      list.push(entry);
    }
    return list;
  }

  /**
   * Get the status of a specific sub-bot.
   * @param {string} phone
   */
  async getStatus(phone) {
    const cleanPhone = phone.replace(/[^0-9]/g, '');
    const bot = this.bots.get(cleanPhone);

    if (!bot) return { registered: false, status: 'not_found' };

    try {
      const status = await bot.client.getStatus();
      const connected = status?.data?.connected || false;
      bot.status = connected ? 'connected' : 'disconnected';

      return {
        registered: true,
        status: bot.status,
        phone: cleanPhone,
        keyid: bot.sessionData.keyid,
        owner: bot.sessionData.owner,
        createdAt: bot.sessionData.createdAt,
        lastConnected: bot.sessionData.lastConnected,
      };
    } catch {
      bot.status = 'error';
      return { registered: true, status: 'error', phone: cleanPhone };
    }
  }

  // ─── Session Persistence ─────────────────────────

  /**
   * Restore all saved sessions from disk.
   */
  async restoreAll() {
    try {
      const files = fs.readdirSync(this.sessionsDir);
      const sessionFiles = files.filter(f => f.endsWith('.json') && !f.startsWith('_'));

      console.log(chalk.cyan(`[JadiBot] Restoring ${sessionFiles.length} saved sessions...`));

      for (const file of sessionFiles) {
        try {
          const filePath = path.join(this.sessionsDir, file);
          const sessionData = JSON.parse(fs.readFileSync(filePath, 'utf-8'));

          if (!sessionData.active || !sessionData.phone) continue;

          // Check if the bot was killed after being saved
          if (this.isKilled(sessionData.phone + '@s.whatsapp.net')) {
            console.log(chalk.yellow(`[JadiBot] Skipping killed bot: ${sessionData.phone}`));
            continue;
          }

          // Use saved serverUrl or fallback to server[0]
          const restoreUrl = sessionData.serverUrl || config.wuzapi.url;
          const client = new WuzapiClient({
            baseURL: restoreUrl,
            token: sessionData.wuzapiToken || config.wuzapi.token,
            phone: sessionData.phone,
          });

          this.bots.set(sessionData.phone, {
            client,
            status: 'restoring',
            sessionData,
          });

          // Attempt to reconnect
          await client.connect().catch(() => { });

          console.log(chalk.green(`[JadiBot] Restored session: ${sessionData.phone} (keyid: ${sessionData.keyid})`));
        } catch (err) {
          console.error(chalk.red(`[JadiBot] Failed to restore ${file}:`), err.message);
        }
      }
    } catch (err) {
      console.error(chalk.red('[JadiBot] Error restoring sessions:'), err.message);
    }
  }

  /**
   * Reconnect all disconnected bots. Called by cron job.
   */
  async _autoReconnect() {
    this._reconnecting = true;
    try {
      // Cleanup expired freezes periodically
      this._cleanupFrozen();

      for (const [phone, bot] of this.bots) {
        // Skip frozen bots
        if (this.isFrozen(phone + '@s.whatsapp.net')) continue;

        try {
          const status = await bot.client.getStatus().catch(() => null);
          const connected = status?.data?.connected || false;

          if (!connected) {
            console.log(chalk.yellow(`[JadiBot] Auto-reconnecting: ${phone}...`));
            await bot.client.connect().catch(() => { });
            bot.status = 'reconnecting';
          } else {
            if (bot.status !== 'connected') {
              console.log(chalk.green(`[JadiBot] Connected: ${phone}`));
            }
            bot.status = 'connected';
            bot.sessionData.lastConnected = Date.now();
            this._saveSession(phone, bot.sessionData);
          }
        } catch {
          bot.status = 'error';
        }
      }
    } finally {
      this._reconnecting = false;
    }
  }

  /**
   * Save session data to disk.
   */
  _saveSession(phone, data) {
    try {
      const filePath = path.join(this.sessionsDir, `${phone}.json`);
      fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf-8');
    } catch (err) {
      console.error(chalk.red(`[JadiBot] Failed to save session ${phone}:`), err.message);
    }
  }

  /**
   * Graceful shutdown.
   */
  async destroy() {
    if (this._cronJob) {
      this._cronJob.stop();
      this._cronJob = null;
    }

    for (const [phone, bot] of this.bots) {
      try {
        await bot.client.disconnect().catch(() => { });
        bot.client.destroy(); // Release socket/axios resources
      } catch { }
    }
    this.bots.clear();

    console.log(chalk.yellow('[JadiBot] Manager shut down.'));
  }
}

module.exports = JadiBotManager;
