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
    if (!jadiBotMgr) return conn.sendText(msg.from, '✦ ❌ *Sistem Offline*\n◦ JadiBot Manager tidak tersedia.', msg);

    const version = config.jadibot?.version || '1.0.0';
    const maxBot = config.jadibot?.maxBot || 20;
    const servers = config.wuzapi.servers || [];

    const sentMsg = await conn.sendText(msg.from, '✦ ⏳ *Memproses...*\n◦ Mengambil data JadiBot aktif', msg);
    const msgId = sentMsg?.data?.Id || sentMsg?.Id;

    const bots = await jadiBotMgr.listBots();

    // Pesan jika list kosong
    if (bots.length === 0) {
      const noBot = '✦ 📋 *Data Kosong*\n◦ Tidak ada JadiBot aktif saat ini.';
      if (msgId) {
        await new Promise(r => setTimeout(r, 1500));
        return conn.sendEdit(msg.from, msgId, noBot).catch(() => conn.sendText(msg.from, noBot, msg));
      }
      return conn.sendText(msg.from, noBot, msg);
    }

    let text = `✦ 𝙇𝙄𝙎𝙏 𝙅𝘼𝘿𝙄𝘽𝙊𝙏 𝙫${version} ✦\n\n`;

    text += `┌ 📊 𝙎𝙩𝙖𝙩𝙪𝙨 𝙂𝙡𝙤𝙗𝙖𝙡\n`;
    text += `│  ◦ Total Aktif: *${bots.length} / ${maxBot}*\n`;
    text += `│  ◦ Server Tersedia: *${servers.length}*\n`;
    text += `└  Menampilkan data secara real-time.\n`;

    // Group bots by server
    const grouped = {};
    for (const srv of servers) {
      grouped[srv.name] = { maxSlots: srv.maxSlots, bots: [] };
    }
    for (const bot of bots) {
      const srvName = bot.serverName || 'Server 1';
      if (!grouped[srvName]) grouped[srvName] = { maxSlots: 10, bots: [] };
      grouped[srvName].bots.push(bot);
    }

    let globalIndex = 1;
    for (const [serverName, data] of Object.entries(grouped)) {
      text += `\n╭ 🖥️ *${serverName}* — ${data.bots.length}/${data.maxSlots} Slot\n`;

      if (data.bots.length === 0) {
        text += `╰  ◦ _Tidak ada bot aktif_\n`;
        continue;
      }

      for (let i = 0; i < data.bots.length; i++) {
        const bot = data.bots[i];
        const statusEmoji = bot.status === 'Online' ? '🟢' : '🔴';
        const ownerNum = bot.owner ? bot.owner.replace(/@.+/, '') : '-';
        const isLast = i === data.bots.length - 1;
        const prefix = isLast ? '╰' : '├';

        text += `${prefix} 📱 *${globalIndex}.* UID: ${bot.keyid}\n`;
        text += `│  ◦ Status: ${statusEmoji} *${bot.status}*\n`;
        text += `│  ◦ Bot: wa.me/${bot.phone}\n`;
        text += `│  ◦ Owner: wa.me/${ownerNum}\n`;
        text += `│  ◦ Total Group: ${bot.listgc}\n`;
        text += `│  ◦ Sejak: ${new Date(bot.createdAt).toLocaleString('id-ID')}\n`;
        globalIndex++;
      }
    }

    if (msgId) {
      await new Promise(r => setTimeout(r, 1500));
      await conn.sendEdit(msg.from, msgId, text).catch(() => conn.sendText(msg.from, text, msg));
    } else {
      await conn.sendText(msg.from, text, msg);
    }
  },
};