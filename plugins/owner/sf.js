'use strict';
const fs = require('fs');

module.exports = {
  name: 'savefile',
  command: ['sf'],
  category: 'owner',
  description: 'Menyimpan file dari pesan yang di-quote',
  isOwner: true,
  isRegistered: false,
  handler: async (msg, { conn, text, prefix, command }) => {
    if (!text) return conn.sendText(msg.from, `uhm.. teksnya mana?\n\npenggunaan:\n${prefix + command} <nama_file>\n\ncontoh:\n${prefix + command} package.json`, { quoted: msg });
    if (!msg.quoted || !msg.quoted.body) return conn.sendText(msg.from, `balas pesan yang berisi kode text!`, { quoted: msg });

    let pathName = text;
    try {
      fs.writeFileSync(pathName, msg.quoted.body);
      await conn.sendText(msg.from, `✅ Tersimpan di ${pathName}`, { quoted: msg });
    } catch (e) {
      await conn.sendText(msg.from, `❌ Gagal menyimpan file: ${e.message}`, { quoted: msg });
    }
  }
};
