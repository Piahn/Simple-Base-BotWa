'use strict';

const config = require('../../config');

module.exports = {
  name: 'menu',
  command: ['menu', 'help', 'h'],
  category: 'info',
  description: 'Tampilkan daftar semua fitur/plugin yang tersedia',
  isOwner: false,
  isGroup: false,
  isRegistered: false,

  handler: async (msg, { conn, plugins }) => {
    const categories = plugins.getByCategory();
    const prefix = msg.prefix || config.bot.prefix;
    const botName = config.bot.name || 'ShiruyikinoBot';

    const hour = parseInt(new Date().toLocaleString('en-US', {
      timeZone: 'Asia/Jakarta',
      hour: 'numeric',
      hour12: false
    }));
    let greeting = 'Selamat malam';
    let timeEmoji = '🌙';
    if (hour >= 4 && hour < 11) { greeting = 'Selamat pagi'; timeEmoji = '☀️'; }
    else if (hour >= 11 && hour < 15) { greeting = 'Selamat siang'; timeEmoji = '🌤️'; }
    else if (hour >= 15 && hour < 18) { greeting = 'Selamat sore'; timeEmoji = '🌇'; }

    let text = `📖 ◈ ━【 𝗝𝘂𝗿𝗻𝗮𝗹 ${botName} 】━ ◈ 🍂\n\n`;
    text += `${greeting}, *${msg.pushName || 'Petani'}*! ${timeEmoji}\n`;
    text += `Buku catatan harianmu sudah siap.\n`;
    text += `[ Asisten: ${botName} | Prefix: ${prefix} ]\n\n`;

    const tailEmojis = {
      info: '🍄',
      jadibot: '🐔',
      downloader: '🎣',
      tools: '🍀',
      group: '🌻',
      owner: '💎',
      fun: '🎈',
      uncategorized: '🍁',
    };

    for (const [category, pluginList] of Object.entries(categories)) {
      if (category === 'owner') continue; // Sembunyikan menu owner

      const tailEmoji = tailEmojis[category] || '🍂';

      text += `╭ 🌾 〈 *${category.toUpperCase()}* 〉 ┈┈┈┈┈\n`;

      for (const plugin of pluginList) {
        const cmds = plugin.command.map(c => `${prefix}${c}`).join(', ');
        text += `┊ ⌑ ${cmds}\n`;

        if (plugin.description) {
          text += `┊   └ _${plugin.description}_\n`;
        }
      }
      text += `╰ ┈┈┈┈┈┈┈┈┈┈┈┈ ${tailEmoji}\n\n`;
    }

    text = text.trim();

    await conn.sendText(msg.from, text);
  },
};