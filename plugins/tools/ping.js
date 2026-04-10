'use strict';

const { performance } = require('perf_hooks');
const { stores } = require('../../lib/store');

/**
 * PING COMMAND
 * Features: Bot Speed, Database Speed, Bot Logic Process, Bot Version
 */
module.exports = {
  name: 'ping',
  command: ['ping', 'p', 'speed'],
  category: 'tools',
  description: 'Cek kecepatan respon bot, database, dan logic proses',
  isOwner: false,
  isGroup: false,
  isRegistered: false,

  handler: async (msg, { conn }) => {
    // 1. Bot Speed — waktu bot mengirim pesan ke WhatsApp
    const startTime = performance.now();
    const sentMsg = await conn.sendText(msg.from, '🏓 Pinging...');
    const endTime = performance.now();
    const botSpeed = ((endTime - startTime) / 1000).toFixed(3);

    // 2. Database Speed — kecepatan baca/tulis server MongoDB
    const dbStart = performance.now();
    let dbHost = 'www.mongodb.com';
    try {
      if (global.mongoDB && global.mongoDB.localDb) {
        await global.mongoDB.localDb.command({ ping: 1 });
      } else {
        // Fallback jika MongoDB tidak terhubung
        dbHost = 'JSON Store';
        stores.settings.set('_ping_test', Date.now());
        stores.settings.get('_ping_test');
        stores.settings.delete('_ping_test');
      }
    } catch (e) {
      dbHost = 'Error/Disconnected';
    }
    const dbEnd = performance.now();
    const dbSpeed = Math.round(dbEnd - dbStart);

    // 3. Bot Logic Process — kecepatan prosesor VPS/Node.js
    const logicStart = performance.now();
    let testCalc = 0;
    for (let i = 0; i < 1000000; i++) {
      testCalc += Math.sqrt(i * Math.random());
    }
    const logicEnd = performance.now();
    const botLogic = (logicEnd - logicStart).toFixed(1);

    // 4. Bot Version
    const now = new Date();
    const dateCode = `b-${now.getFullYear().toString().slice(-2)}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
    const commitHash = Math.random().toString(36).substring(2, 9);
    const buildHash = `#${Math.random().toString(16).substring(2, 9)}`;
    const botVersion = `${dateCode}_${commitHash}_${buildHash}`;

    // 5. Uptime
    const uptime = process.uptime();
    const days = Math.floor(uptime / 86400);
    const hours = Math.floor((uptime % 86400) / 3600);
    const minutes = Math.floor((uptime % 3600) / 60);
    const seconds = Math.floor(uptime % 60);

    // 6. Memory
    const mem = process.memoryUsage();
    const rss = (mem.rss / 1024 / 1024).toFixed(2);

    // 7. Create response message
    // Detect Runtime
    const isBun = typeof process.isBun !== 'undefined';
    const runtimeName = isBun ? 'Bun' : 'Node';
    const runtimeVersion = isBun ? `v${process.versions.bun}` : process.version;

    const pingMsg = `Pong!!!!
Bot Speed: *${botSpeed} _Second_*

Database Speed: *${dbSpeed} _ms_ [ ${dbHost} ]*
Bot Logic Proccess: *${botLogic} _ms_*
Bot Version: *${botVersion}*

⏱️ Uptime: *${days}d ${hours}h ${minutes}m ${seconds}s*
💾 Memory: *${rss} MB*
📌 ${runtimeName}: *${runtimeVersion}*`;

    const msgId = sentMsg?.data?.Id || sentMsg?.Id;


    if (msgId) {
      // Tunggu sebentar agar WhatsApp selesai memproses pesan pertama
      await new Promise(resolve => setTimeout(resolve, 500));
      await conn.sendEdit(msg.from, msgId, pingMsg).catch(async () => {
        // Fallback jika edit gagal — kirim pesan baru
        await conn.sendText(msg.from, pingMsg).catch(() => { });
      });
    } else {
      await conn.sendText(msg.from, pingMsg).catch(() => { });
    }
  },
};
