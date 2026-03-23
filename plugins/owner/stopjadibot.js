'use strict';

/**
 * STOP JADIBOT — Owner of a jadibot can stop their own bot
 * Alias: .stopjadibot
 */
module.exports = {
  name: 'stopjadibot',
  command: ['stopjadibot', 'stopjadi'],
  category: 'jadibot',
  description: 'Hapus sesi jadibot milikmu',
  isOwner: false,
  isGroup: false,

  handler: async (msg, { conn, args }) => {
    const jadiBotMgr = global.jadiBotManager;
    if (!jadiBotMgr) return conn.sendText(msg.from, '❌ JadiBot Manager tidak tersedia.');

    // Check if caller owns a jadibot
    const ownedBot = jadiBotMgr.getByOwner(msg.sender);

    if (!ownedBot && !args[0]) {
      return conn.sendText(msg.from, '❌ Kamu bukan owner jadibot manapun!');
    }

    const targetPhone = args[0]?.replace(/[^0-9]/g, '') || ownedBot?.phone || '';

    if (!targetPhone) {
      return conn.sendText(msg.from, '⚠️ Masukkan nomor jadibot milikmu!\n\nContoh: `.stopjadibot 6281234567890`');
    }

    // Verify ownership
    const bot = jadiBotMgr.bots.get(targetPhone);
    if (!bot) {
      return conn.sendText(msg.from, '❌ Nomor yang kamu masukkan tidak ada di sesi jadibot!');
    }

    // Check if caller is the owner of this specific bot (or main bot owner)
    const config = require('../../config');
    const isMainOwner = config.bot.owner.includes(msg.sender.replace(/@.+/, ''));

    if (bot.sessionData.owner !== msg.sender && !isMainOwner) {
      return conn.sendText(msg.from, '❌ Kamu bukan owner jadibot dengan nomor tersebut!');
    }

    const result = await jadiBotMgr.stopBot(targetPhone, msg.sender);
    await conn.sendText(msg.from, result.success ? `✅ ${result.message}` : `❌ ${result.message}`);
  },
};
