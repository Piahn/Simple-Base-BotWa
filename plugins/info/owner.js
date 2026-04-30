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
    let ctc = [];
    let txt = ''
    for (let i = 0; i < ownerNumber.length; i++) {
      let data = await mongoDB.getUser(ownerNumber[i] + '@s.whatsapp.net') ?? await parent._post('/user/info', { phone: [ownerNumber[i] + '@s.whatsapp.net'] }).then(d => d.data.Users);
      let name = data.profile?.name || data[ownerNumber[i] + '@s.whatsapp.net']?.FullName;
      ctc.push({ Vcard: `BEGIN:VCARD\nVERSION:3.0\nN:;${name};;;\nFN:${name}\nitem1.TEL;waid=${ownerNumber[i]}:+${ownerNumber[i]}\nitem1.X-ABLabel:Telepon\nEND:VCARD`, Name: name });
      txt += `\n- wa.me/${ownerNumber[i]} (${name})`;
    }
    const vcard = `BEGIN:VCARD
VERSION:3.0
FN:${botName} Owner
TEL;type=CELL;waid=${ownerNumber}:+${ownerNumber}
END:VCARD`;

    //await conn.sendContact(msg.from, vcard, `${botName} Owner`);
    await conn._post("/chat/send/contact", {
      Phone: msg.from,
      Contacts: ctc
    })

    await conn.sendText(
      msg.from,
      `👑 *Owner Bot*\n\n` +
      `📱 Nomor: ${txt}\n` +
      `🤖 Bot: ${botName}\n\n` +
      `_Hubungi owner jika ada pertanyaan atau masalah._`
    );
  },
};
