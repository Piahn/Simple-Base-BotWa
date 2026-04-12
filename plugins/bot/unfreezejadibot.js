'use strict';

/**
 * UNFREEZE JADIBOT — Remove temporary ban from a jadibot (Owner/Staff only)
 * Alias: .unbanjadibot, .unbanjadi, .cairkan
 */
module.exports = {
  name: 'unbanjadibot',
  command: ['unbanjadibot', 'unbanjadi', 'cairkan'],
  category: 'owner',
  description: 'Cairkan jadibot yang sedang dibekukan',
  isOwner: true,
  isGroup: false,

  handler: async (msg, { conn, args }) => {
    const jadiBotMgr = global.jadiBotManager;
    if (!jadiBotMgr) return conn.sendText(msg.from, '✦ ❌ JadiBot Manager tidak tersedia.');

    if (!args[0]) {
      return conn.sendText(msg.from,
        `✦ ⚠️ *𝙐𝙣𝙗𝙖𝙣 𝙟𝙖𝙙𝙞𝙗𝙤𝙩*\n\n` +
        `◦ Format: *.unbanjadibot <nomor>*\n` +
        `◦ Contoh: .unbanjadibot 6281234567890`
      );
    }

    const targetPhone = args[0].replace(/[^0-9]/g, '');
    if (!targetPhone) return conn.sendText(msg.from, '✦ ❌ Nomor tidak valid!');

    const result = jadiBotMgr.unfreezeBot(targetPhone);
    await conn.sendText(msg.from,
      result.success
        ? `✦ 🔓 *${result.message}*`
        : `✦ ❌ ${result.message}`
    );
  },
};
