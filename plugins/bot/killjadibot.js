'use strict';

/**
 * KILL JADIBOT — Permanently ban a jadibot (Owner/Staff only)
 * Alias: .killjadibot
 */
module.exports = {
  name: 'killjadibot',
  command: ['killjadibot', 'killjadi', 'banjadi'],
  category: 'owner',
  description: 'Ban permanen jadibot + ownernya (Owner Only)',
  isOwner: true, // STRICTLY OWNER ONLY
  isGroup: false,

  handler: async (msg, { conn, args }) => {
    const jadiBotMgr = global.jadiBotManager;
    if (!jadiBotMgr) return conn.sendText(msg.from, '✦ ❌ JadiBot Manager tidak tersedia.');

    if (!args[0]) {
      return conn.sendText(msg.from, '✦ ⚠️ Masukkan nomor jadibot yang ingin di-banned!\n\nContoh: `.killjadibot 6281234567890`');
    }

    const targetPhone = args[0].replace(/[^0-9]/g, '');

    if (!targetPhone) {
      return conn.sendText(msg.from, '✦ ❌ Nomor tidak valid!');
    }

    // Check if it exists
    const bot = jadiBotMgr.bots.get(targetPhone);
    const sessionFile = require('fs').existsSync(
      require('path').join(jadiBotMgr.sessionsDir, `${targetPhone}.json`)
    );

    if (!bot && !sessionFile) {
      return conn.sendText(msg.from, '✦ ❌ Nomor yang kamu masukkan tidak ada di sesi jadibot!');
    }

    const result = await jadiBotMgr.killBot(targetPhone);
    await conn.sendText(msg.from, result.success ? `🔨 ${result.message}` : `❌ ${result.message}`);
  },
};
