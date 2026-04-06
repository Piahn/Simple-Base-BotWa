'use strict';

const { encode } = require('../../lib/metadata');

module.exports = {
  name: 'unreg',
  command: ['unreg', 'unregister'],
  category: 'bot',
  description: 'Hapus akun dan data dari database',
  isOwner: false,
  isGroup: false,

  handler: async (msg, { conn }) => {
    const user = await mongoDB.getUser(msg.sender, msg.lid);

    // ─── Metadata Reply (konfirmasi) ─────────────
    if (msg.quoted?.body?.includes('metadata') && msg.quoted?.isLeena && msg.quoted.body.includes('𝙃𝘼𝙋𝙐𝙎 𝘼𝙆𝙐𝙉')) {
      const choice = parseInt(msg.body?.trim?.());

      if (!user) {
        return conn.sendText(msg.from, '✦ ❌ *𝘽𝙚𝙡𝙪𝙢 𝙏𝙚𝙧𝙙𝙖𝙛𝙩𝙖𝙧*\n◦ Tidak ada data untuk dihapus.');
      }

      if (choice === 1) {
        const typeLabel = user.type === 'rpg' ? '🎮 RPG Player' : '👤 Pengguna Biasa';
        const deleted = await mongoDB.unregisterUser(msg.sender);

        if (!deleted) {
          return conn.sendText(msg.from, '✦ ❌ *𝙂𝙖𝙜𝙖𝙡*\n◦ Terjadi kesalahan saat menghapus data.');
        }

        return conn.sendText(msg.from,
          `✦ ✅ *𝘼𝙠𝙪𝙣 𝘿𝙞𝙝𝙖𝙥𝙪𝙨!*\n` +
          `◦ *UID:* ${deleted.uid}\n` +
          `◦ *Tipe:* ${typeLabel}\n` +
          `◦ Semua data telah dihapus permanen.\n\n` +
          `✦ 💡 *Info:* _Gunakan .register untuk mendaftar ulang_`
        );
      }

      if (choice === 2) {
        return conn.sendText(msg.from, '✦ ✅ *𝘿𝙞𝙗𝙖𝙩𝙖𝙡𝙠𝙖𝙣*\n◦ Akunmu tetap aman, tidak ada data yang dihapus.');
      }

      return conn.sendText(msg.from, '✦ ❌ *𝙋𝙞𝙡𝙞𝙝𝙖𝙣 𝙏𝙞𝙙𝙖𝙠 𝙑𝙖𝙡𝙞𝙙*\n◦ Reply dengan *1* untuk hapus atau *2* untuk batal.');
    }

    // ─── Belum terdaftar ─────────────────────────
    if (!user) {
      return conn.sendText(msg.from, '✦ ❌ *𝘽𝙚𝙡𝙪𝙢 𝙏𝙚𝙧𝙙𝙖𝙛𝙩𝙖𝙧*\n◦ Kamu belum terdaftar. Gunakan *.register* terlebih dahulu.');
    }

    // ─── Prompt konfirmasi via metadata ──────────
    const typeLabel = user.type === 'rpg' ? '🎮 RPG Player' : '👤 Pengguna Biasa';
    const metadata = await encode('.unreg|.unreg');

    await conn.sendText(msg.from,
      `✦ ⚠️ *𝙆𝙊𝙉𝙁𝙄𝙍𝙈𝘼𝙎𝙄 𝙃𝘼𝙋𝙐𝙎 𝘼𝙆𝙐𝙉* ✦\n\n` +
      `┌ 📋 *𝘿𝙖𝙩𝙖 𝘼𝙠𝙪𝙣𝙢𝙪*\n` +
      `│  ◦ UID: *${user.uid}*\n` +
      `│  ◦ Tipe: ${typeLabel}\n` +
      `│  ◦ Terdaftar: ${new Date(user.registeredAt).toLocaleDateString('id-ID')}\n` +
      `└  ◦ Semua data akan *hilang permanen*!\n\n` +
      `*1.* 🗑️ *Ya, hapus akun saya*\n` +
      `*2.* ❌ *Tidak, batalkan*\n\n` +
      `*» 𝘙𝘦𝘱𝘭𝘺 𝘱𝘦𝘴𝘢𝘯 𝘪𝘯𝘪 𝘥𝘦𝘯𝘨𝘢𝘯 1 𝘢𝘵𝘢𝘶 2*\n\n` +
      `metadata: ${metadata}`
    );
  },
};
