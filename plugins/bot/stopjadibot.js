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
    if (!jadiBotMgr) return conn.sendText(msg.from, '✦ ❌ 𝙅𝙖𝙙𝙞𝙗𝙤𝙩 𝙈𝙖𝙣𝙖𝙜𝙚𝙧 tidak tersedia.');

    // Check if caller owns a jadibot
    const ownedBot = jadiBotMgr.getByOwner(msg.sender);

    if (!ownedBot && !args[0]) {
      return conn.sendText(msg.from, '✦ ❌ kamu bukan 𝙤𝙬𝙣𝙚𝙧 𝙟𝙖𝙙𝙞𝙗𝙤𝙩 manapun!');
    }

    const targetPhone = args[0]?.replace(/[^0-9]/g, '') || ownedBot?.phone || '';

    if (!targetPhone) {
      return conn.sendText(msg.from, '✦ ⚠️ 𝙈𝙖𝙨𝙪𝙠𝙠𝙖𝙣 𝙣𝙤𝙢𝙤𝙧 𝙟𝙖𝙙𝙞𝙗𝙤𝙩 𝙢𝙞𝙡𝙞𝙠𝙢𝙪!\n\nContoh: `.stopjadibot 6281234567890`');
    }

    // Verify ownership
    const bot = jadiBotMgr.bots.get(targetPhone);
    if (!bot) {
      return conn.sendText(msg.from, '✦ ❌ nomer yang kamu masukan 𝙩𝙞𝙙𝙖𝙠 𝙖𝙙𝙖 𝙙𝙞 𝙨𝙚𝙨𝙞 𝙟𝙖𝙙𝙞𝙗𝙤𝙩!');
    }

    // Check if caller is the owner of this specific bot (or main bot owner)
    const config = require('../../config');
    const isMainOwner = config.bot.owner.includes(msg.sender.replace(/@.+/, ''));

    if (bot.sessionData.owner !== msg.sender && !isMainOwner) {
      return conn.sendText(msg.from, '✦ ❌ Kamu bukan 𝙤𝙬𝙣𝙚𝙧 𝙟𝙖𝙙𝙞𝙗𝙤𝙩 dengan nomor tersebut!');
    }

    const result = await jadiBotMgr.stopBot(targetPhone, msg.sender);
    await conn.sendText(msg.from, result.success ? `✅ ${result.message}` : `❌ ${result.message}`);
  },
};
