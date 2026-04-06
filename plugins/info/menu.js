'use strict';

const config = require('../../config');

module.exports = {
  name: 'menu',
  command: ['menu', 'help', 'h'],
  category: 'info',
  description: 'Tampilkan daftar semua fitur/plugin yang tersedia',
  isOwner: false,
  isGroup: false,

  handler: async (msg, { conn, plugins }) => {
    const categories = plugins.getByCategory();
    const prefix = config.bot.prefix;
    const botName = config.bot.name;

    let text = `✦ 𝙈𝙀𝙉𝙐 𝙐𝙏𝘼𝙈𝘼 ✦\n\n`;

    text += `┌ 👤 *𝙄𝙣𝙛𝙤𝙧𝙢𝙖𝙨𝙞 𝙎𝙞𝙨𝙩𝙚𝙢*\n`;
    text += `│  ◦ Halo, *${msg.pushName || 'User'}* 👋\n`;
    text += `│  ◦ Bot: *${botName}*\n`;
    text += `│  ◦ Prefix: [ *${prefix}* ]\n`;
    text += `└  ◦ Total Fitur: *${plugins.plugins.length}* Plugins\n\n`;

    const categoryEmojis = {
      tools: '🔧',
      info: 'ℹ️',
      group: '👥',
      owner: '👑',
      fun: '🎮',
      downloader: '📥',
      jadibot: '🤖',
      uncategorized: '📂',
    };

    // ─── LIST COMMAND (Gaya Original Tree) ───
    for (const [category, pluginList] of Object.entries(categories)) {
      if (category === 'owner') continue; // Sembunyikan menu owner

      const emoji = categoryEmojis[category] || '📂';

      text += `${emoji} *${category.toUpperCase()}*\n`;

      for (const plugin of pluginList) {
        const cmds = plugin.command.map(c => `${prefix}${c}`).join(', ');
        text += `├ ${cmds}\n`;
        if (plugin.description) {
          text += `│  └ _${plugin.description}_\n`;
        }
      }
      text += `│\n`;
    }

    text += `━━━━━━━━━━━━━━━━━━
📊 Total: *${plugins.plugins.length}* plugins
🔖 Prefix: *${prefix}*
`;

    await conn.sendText(msg.from, text);
  },
};
