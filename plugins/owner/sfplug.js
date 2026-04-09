'use strict';
const fs = require('fs');
const path = require('path');

module.exports = {
  name: 'saveplugin',
  command: ['sfplug'],
  category: 'owner',
  description: 'Menyimpan file plugin dari pesan yang di-quote',
  isOwner: true,
  isRegistered: false,
  handler: async (msg, { conn, args, prefix, command }) => {
    if (args.length < 2) return conn.sendText(msg.from, `uhm.. folder dan nama file mana?\n\npenggunaan:\n${prefix + command} <folder> <nama_file>\n\ncontoh:\n${prefix + command} owner test`, { quoted: msg });
    if (!msg.quoted || !msg.quoted.body) return conn.sendText(msg.from, `balas pesan yang berisi kode text!`, { quoted: msg });

    const folder = args[0];
    const filename = args[1].endsWith('.js') ? args[1] : args[1] + '.js';

    const pluginPath = path.join(process.cwd(), 'plugins', folder, filename);
    const folderPath = path.dirname(pluginPath);

    try {
      if (!fs.existsSync(folderPath)) {
        fs.mkdirSync(folderPath, { recursive: true });
      }
      fs.writeFileSync(pluginPath, msg.quoted.body);
      await conn.sendText(msg.from, `✅ Plugin tersimpan di ${pluginPath}`, { quoted: msg });
    } catch (e) {
      await conn.sendText(msg.from, `❌ Gagal menyimpan plugin: ${e.message}`, { quoted: msg });
    }
  }
};
