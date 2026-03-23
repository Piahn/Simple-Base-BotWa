'use strict';

module.exports = {
  name: 'promote',
  command: ['promote', 'admin'],
  category: 'group',
  description: 'Jadikan member sebagai admin grup',
  isOwner: false,
  isGroup: true,
  isAdmin: true,
  isBotAdmin: true,

  handler: async (msg, { conn }) => {
    let target = null;

    if (msg.mentionedJids && msg.mentionedJids.length > 0) {
      target = msg.mentionedJids[0];
    } else if (msg.quoted && msg.quoted.sender) {
      target = msg.quoted.sender;
    } else if (msg.args.length > 0) {
      const num = msg.args[0].replace(/[^0-9]/g, '');
      if (num) target = `${num}@s.whatsapp.net`;
    }

    if (!target) {
      await conn.sendText(msg.from, '⚠️ Tag/reply orang yang ingin di-promote.\n\nContoh: `.promote @user`');
      return;
    }

    try {
      await conn.groupPromote(msg.from, [target]);
      const targetNum = target.split('@')[0];
      await conn.sendText(msg.from, `✅ @${targetNum} berhasil dijadikan admin grup.`);
    } catch (err) {
      await conn.sendText(msg.from, `❌ Gagal promote: ${err.message}`);
    }
  },
};
