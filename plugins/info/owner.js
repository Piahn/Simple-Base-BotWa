'use strict';

const config = require('../../config');

module.exports = {
  name: 'owner',
  command: ['owner', 'creator'],
  category: 'info',
  description: 'Lihat info pemilik bot',
  isOwner: false,
  isGroup: false,

  handler: async (msg, { conn }) => {
    const ownerNumber = config.bot.owner;
    const botName = config.bot.name;

    const vcard = `BEGIN:VCARD
VERSION:3.0
FN:${botName} Owner
TEL;type=CELL;waid=${ownerNumber}:+${ownerNumber}
END:VCARD`;

    await conn.sendContact(msg.from, vcard, `${botName} Owner`);

    await conn.sendText(
      msg.from,
      `👑 *Owner Bot*\n\n` +
      `📱 Nomor: wa.me/${ownerNumber}\n` +
      `🤖 Bot: ${botName}\n\n` +
      `_Hubungi owner jika ada pertanyaan atau masalah._`
    );
  },
};
