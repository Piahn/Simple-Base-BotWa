'use strict';

const config = require('../../config');

/**
 * LIST JADIBOT — Show all active sub-bots
 * Alias: .listjadibot
 */
module.exports = {
  name: 'listjadibot',
  command: ['listjadibot', 'listjadi', 'ljb'],
  category: 'jadibot',
  description: 'Tampilkan daftar semua jadibot aktif',
  isOwner: false,
  isGroup: false,

  handler: async (msg, { conn }) => {
    const jadiBotMgr = global.jadiBotManager;
    if (!jadiBotMgr) return conn.sendText(msg.from, '❌ JadiBot Manager tidak tersedia.');

    const version = config.jadibot?.version || '1.0.0';
    const maxBot = config.jadibot?.maxBot || 10;

    // Send "loading" message
    const sentMsg = await conn.sendText(msg.from, '📡 Mengambil Data...');
    const msgId = sentMsg?.data?.Id || sentMsg?.Id;

    const bots = await jadiBotMgr.listBots();

    if (bots.length === 0) {
      const noBot = '📋 Tidak ada JadiBot aktif saat ini.';
      if (msgId) {
        await new Promise(r => setTimeout(r, 1500));
        return conn.sendEdit(msg.from, msgId, noBot).catch(() => conn.sendText(msg.from, noBot));
      }
      return conn.sendText(msg.from, noBot);
    }

    let text = `[{ *List Jadibot v${version}* }]\n\n`;
    text += `*Total JadiBot:* ${bots.length}/${maxBot}\n`;

    for (let i = 0; i < bots.length; i++) {
      const bot = bots[i];
      const statusEmoji = bot.status === 'Online' ? '🟢' : '🔴';
      const ownerNum = bot.owner ? bot.owner.replace(/@.+/, '') : '-';

      text += `\n${i + 1}. UID: ${bot.keyid}`;
      text += `\n   ${statusEmoji} Status: ${bot.status}`;
      text += `\n   📱 Bot: wa.me/${bot.phone}`;
      text += `\n   👤 Owner: wa.me/${ownerNum}`;
      text += `\n   📅 Sejak: ${new Date(bot.createdAt).toLocaleString('id-ID')}`;
    }

    if (msgId) {
      await new Promise(r => setTimeout(r, 1500));
      await conn.sendEdit(msg.from, msgId, text).catch(() => conn.sendText(msg.from, text));
    } else {
      await conn.sendText(msg.from, text);
    }
  },
};
