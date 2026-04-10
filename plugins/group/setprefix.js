'use strict';

module.exports = {
  name: 'setprefix',
  command: ['setprefix', 'prefix'],
  category: 'group',
  description: 'Mengubah prefix bot untuk grup ini',
  isOwner: false,
  isGroup: true,
  isAdmin: true,   // Only admins can change prefix
  isRegistered: false,

  handler: async (msg, { conn, args, prefix, command, groupData }) => {
    if (!args[0]) {
      return conn.sendText(
        msg.from,
        `⚠️ Format salah!\n\nPenggunaan:\n*${prefix}${command} [simbol]* \n(contoh: *${prefix}${command} !*)\n\nAtau ketik:\n*${prefix}${command} reset* \n(untuk kembali menggunakan prefix default)`
      );
    }

    const newPrefix = args[0];

    // Reset logic
    if (newPrefix.toLowerCase() === 'reset') {
      if (global.mongoDB) {
        await global.mongoDB.updateGroup(msg.from, { prefix: null });
        return conn.sendText(msg.from, `✅ Prefix grup berhasil di-reset ke default global.`);
      }
    }

    // Limit prefix to 3 chars max and disallow alphas as prefix unless wanted
    if (newPrefix.length > 3) {
      return conn.sendText(msg.from, `❌ Prefix terlalu panjang! Maksimal 3 karakter.`);
    }

    if (global.mongoDB) {
      await global.mongoDB.updateGroup(msg.from, { prefix: newPrefix });
      return conn.sendText(
        msg.from,
        `✅ Prefix grup berhasil diubah menjadi: *${newPrefix}*\n\nHarap diingat bahwa prefix global tidak akan merespon lagi di grup ini kecuali di-reset.`
      );
    } else {
      return conn.sendText(msg.from, `❌ Database tidak terhubung.`);
    }
  },
};
