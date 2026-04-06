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
    if (!jadiBotMgr) return conn.sendText(msg.from, '✦ ❌ *Sistem Offline*\n◦ JadiBot Manager tidak tersedia.');

    const version = config.jadibot?.version || '1.0.0';
    const maxBot = config.jadibot?.maxBot || 10;

    const sentMsg = await conn.sendText(msg.from, '✦ ⏳ *Memproses...*\n◦ Mengambil data JadiBot aktif');
    const msgId = sentMsg?.data?.Id || sentMsg?.Id;

    const bots = await jadiBotMgr.listBots();

    // Pesan jika list kosong
    if (bots.length === 0) {
      const noBot = '✦ 📋 *Data Kosong*\n◦ Tidak ada JadiBot aktif saat ini.';
      if (msgId) {
        await new Promise(r => setTimeout(r, 1500));
        return conn.sendEdit(msg.from, msgId, noBot).catch(() => conn.sendText(msg.from, noBot));
      }
      return conn.sendText(msg.from, noBot);
    }

    let text = `✦ 𝙇𝙄𝙎𝙏 𝙅𝘼𝘿𝙄𝘽𝙊𝙏 𝙫${version} ✦\n\n`;

    text += `┌ 📊 𝙎𝙩𝙖𝙩𝙪𝙨 𝙎𝙚𝙧𝙫𝙚𝙧\n`;
    text += `│  ◦ Total Aktif: *${bots.length} / ${maxBot}*\n`;
    text += `└  Menampilkan data secara real-time.\n`;

    for (let i = 0; i < bots.length; i++) {
      const bot = bots[i];
      const statusEmoji = bot.status === 'Online' ? '🟢' : '🔴';
      const ownerNum = bot.owner ? bot.owner.replace(/@.+/, '') : '-';

      text += `\n┌ 📱 *${i + 1}.* 𝙐𝙄𝘿: ${bot.keyid}\n`;
      text += `│  ◦ Status: ${statusEmoji} *${bot.status}*\n`;
      text += `│  ◦ Bot: wa.me/${bot.phone}\n`;
      text += `│  ◦ Owner: wa.me/${ownerNum}\n`;
      text += `└  ◦ Sejak: ${new Date(bot.createdAt).toLocaleString('id-ID')}\n`;
    }

    if (msgId) {
      await new Promise(r => setTimeout(r, 1500));
      await conn.sendEdit(msg.from, msgId, text).catch(() => conn.sendText(msg.from, text));
    } else {
      await conn.sendText(msg.from, text);
    }
  },
};