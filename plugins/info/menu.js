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

    let text = `╔══════════════════╗
║   *${botName}*
╚══════════════════╝

👋 Halo *${msg.pushName || 'User'}*!
📅 ${new Date().toLocaleString('id-ID')}

━━━━━━━━━━━━━━━━━━\n`;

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

    for (const [category, pluginList] of Object.entries(categories)) {
      if (category === 'owner') continue;

      const emoji = categoryEmojis[category] || '📂';
      text += `\n${emoji} *${category.toUpperCase()}*\n`;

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
