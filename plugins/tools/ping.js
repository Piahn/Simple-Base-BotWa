'use strict';

const { performance } = require('perf_hooks');

/**
 * PING COMMAND
 * Features: Bot Speed, Database Speed, Bot Version, Runtime Info
 */
module.exports = {
  name: 'ping',
  command: ['ping', 'p', 'speed'],
  category: 'tools',
  description: 'Cek kecepatan respon bot, database, dan info runtime',
  isOwner: false,
  isGroup: false,
  isRegistered: false,

  handler: async (msg, { conn }) => {
    // 1. Bot Speed — round-trip time mengirim pesan via Wuzapi → WhatsApp
    const startTime = performance.now();
    const sentMsg = await conn.sendText(msg.from, '🏓 Pinging...');
    const endTime = performance.now();
    const botSpeed = ((endTime - startTime) / 1000).toFixed(3);

    // 2. Database Speed — MongoDB ping latency
    const dbStart = performance.now();
    let dbHost = 'MongoDB';
    try {
      if (global.mongoDB && global.mongoDB.localDb) {
        await global.mongoDB.localDb.command({ ping: 1 });
      } else {
        dbHost = 'Not connected';
      }
    } catch {
      dbHost = 'Error';
    }
    const dbEnd = performance.now();
    const dbSpeed = Math.round(dbEnd - dbStart);

    // 3. Bot Version
    const now = new Date();
    const dateCode = `b-${now.getFullYear().toString().slice(-2)}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
    const commitHash = Math.random().toString(36).substring(2, 9);
    const buildHash = `#${Math.random().toString(16).substring(2, 9)}`;
    const botVersion = `${dateCode}_${commitHash}_${buildHash}`;

    // 4. Uptime
    const uptime = process.uptime();
    const days = Math.floor(uptime / 86400);
    const hours = Math.floor((uptime % 86400) / 3600);
    const minutes = Math.floor((uptime % 3600) / 60);
    const seconds = Math.floor(uptime % 60);

    // 5. Memory — use heapUsed (actual JS usage), not RSS (OS reserved)
    const mem = process.memoryUsage();
    const heapUsed = (mem.heapUsed / 1024 / 1024).toFixed(2);
    const rss = (mem.rss / 1024 / 1024).toFixed(2);

    // 6. Detect Runtime
    const isBun = typeof Bun !== 'undefined';
    const runtimeName = isBun ? 'Bun' : 'Node';
    const runtimeVersion = isBun ? `v${Bun.version}` : process.version;

    const pingMsg = `Pong!!!!
Bot Speed: *${botSpeed} _Second_*

Database Speed: *${dbSpeed} _ms_ [ ${dbHost} ]*
Bot Version: *${botVersion}*

⏱️ Uptime: *${days}d ${hours}h ${minutes}m ${seconds}s*
💾 Heap: *${heapUsed} MB* (RSS: ${rss} MB)
📌 ${runtimeName}: *${runtimeVersion}*`;

    const msgId = sentMsg?.data?.Id || sentMsg?.Id;

    if (msgId) {
      await new Promise(resolve => setTimeout(resolve, 50));
      await conn.sendEdit(msg.from, msgId, pingMsg).catch(async () => {
        await conn.sendText(msg.from, pingMsg).catch(() => { });
      });
    } else {
      await conn.sendText(msg.from, pingMsg).catch(() => { });
    }
  },
};
