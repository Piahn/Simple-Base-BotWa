'use strict';

module.exports = {
  name: 'kick',
  command: ['kick', 'remove'],
  category: 'group',
  description: 'Keluarkan member dari grup',
  isOwner: false,
  isGroup: true,
  isAdmin: true,
  isBotAdmin: true,

  handler: async (msg, { conn }) => {
    // Determine target: mentioned user or quoted message sender
    let target = null;

    if (msg.mentionedJids && msg.mentionedJids.length > 0) {
      target = msg.mentionedJids[0];
    } else if (msg.quoted && msg.quoted.sender) {
      target = msg.quoted.sender;
    } else if (msg.args.length > 0) {
      // Try to parse phone number from args
      const num = msg.args[0].replace(/[^0-9]/g, '');
      if (num) target = `${num}@s.whatsapp.net`;
    }

    if (!target) {
      await conn.sendText(msg.from, '⚠️ Tag/reply orang yang ingin di-kick, atau masukkan nomor.\n\nContoh: `.kick @user` atau reply pesan target.');
      return;
    }

    try {
      await conn.groupKick(msg.from, [target]);
      const targetNum = target.split('@')[0];
      await conn.sendText(msg.from, `✅ Berhasil mengeluarkan @${targetNum} dari grup.`);
    } catch (err) {
      await conn.sendText(msg.from, `❌ Gagal kick: ${err.message}`);
    }
  },
};
