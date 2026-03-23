'use strict';

module.exports = {
  name: 'userinfo',
  command: ['userinfo', 'userLID', 'jid'],
  category: 'info',
  description: 'Dapatkan JID dan LID untuk nomor WhatsApp',
  isOwner: false,
  isGroup: false,

  handler: async (msg, { conn }) => {
    const args = msg.body.trim().split(/\s+/).slice(1);

    if (args.length === 0) {
      return await conn.sendText(
        msg.from,
        '❌ *Format salah!*\n\n' +
        'Gunakan: `.userinfo <nomor>`\n\n' +
        'Contoh: `.userinfo 6281775169389`\n\n' +
        '_Nomor tanpa tanda + atau spasi_'
      );
    }

    const phone = args[0].replace(/\D/g, '');

    try {
      // ─── Call getUserLID untuk mengambil data ───
      const userData = await conn.getUserLID(phone);

      if (!userData || !userData.data) {
        return await conn.sendText(
          msg.from,
          `❌ *Data tidak ditemukan!*\n\n` +
          `Nomor: ${phone}\n` +
          `_Pastikan nomor sudah terdaftar di WhatsApp_`
        );
      }

      const { JID, LID } = userData.data;

      await conn.sendText(
        msg.from,
        `✅ *User Information*\n\n` +
        `📱 Phone: ${phone}\n` +
        `🆔 JID: ${JID || 'N/A'}\n` +
        `🔗 LID: ${LID || 'N/A'}\n\n` +
        `_JID: WhatsApp ID_\n` +
        `_LID: Linked Device ID_`
      );

    } catch (err) {
      console.error('[userinfo] Error:', err.message);
      await conn.sendText(
        msg.from,
        `❌ *Error!*\n\n` +
        `Pesan: ${err.message}`
      );
    }
  },
};
