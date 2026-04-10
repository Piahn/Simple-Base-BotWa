'use strict';

const { encode } = require('../../lib/metadata');

module.exports = {
  name: 'register',
  command: ['register', 'daftar', 'reg'],
  category: 'bot',
  description: 'Registrasi akun untuk menggunakan bot',
  isOwner: false,
  isGroup: false,
  isRegistered: false,

  handler: async (msg, { conn }) => {
    const user = await mongoDB.getUser(msg.sender, msg.lid);

    // ─── Reply via metadata (user replied 1 or 2) ─
    if (msg.quoted?.body?.includes('metadata') && msg.quoted?.isLeena) {
      const choice = parseInt(msg.body?.trim?.());

      if (user) {
        if (choice === 2 && user.type === 'basic') {
          // Upgrade basic → RPG by unregistering then registering as RPG
          await mongoDB.unregisterUser(msg.sender);
          const newUser = await mongoDB.registerUser(msg.sender, 'rpg', {
            lid: msg.lid || '',
            name: msg.pushName || '',
          });

          return conn.sendText(msg.from,
            `✦ ✅ *𝙐𝙥𝙜𝙧𝙖𝙙𝙚 𝘽𝙚𝙧𝙝𝙖𝙨𝙞𝙡!*\n` +
            `◦ *UID:* ${newUser.uid}\n` +
            `◦ *Tipe:* 🎮 RPG Player\n` +
            `◦ *Stats:* ⚔️ ATK: ${newUser.stats.atk} | 🛡️ DEF: ${newUser.stats.def}\n` +
            `◦ *HP:* ❤️ ${newUser.stats.hp}/${newUser.stats.hp}\n` +
            `◦ *Money:* 💰 ${newUser.economy.money}\n` +
            `◦ *Title:* 🏷️ Petualang\n\n` +
            `✦ 💡 *Info:* _Selamat bermain! Gunakan .menu untuk melihat fitur_`,
            msg
          );
        }

        const typeLabel = user.type === 'rpg' ? '🎮 RPG Player' : '👤 Pengguna Biasa';
        return conn.sendText(msg.from,
          `✦ ⚠️ *𝙎𝙪𝙙𝙖𝙝 𝙏𝙚𝙧𝙙𝙖𝙛𝙩𝙖𝙧*\n` +
          `◦ *UID:* ${user.uid}\n` +
          `◦ *Tipe:* ${typeLabel}\n` +
          `◦ *Terdaftar:* ${new Date(user.registeredAt).toLocaleDateString('id-ID')}\n\n` +
          `${user.type === 'basic' ? `✦ 💡 *Info:* _Reply pesan registrasi dengan *2* untuk upgrade ke RPG_` : ''}`
        );
      }

      // New registration
      if (choice === 1) {
        const newUser = await mongoDB.registerUser(msg.sender, 'basic', {
          lid: msg.lid || '',
          name: msg.pushName || '',
        });

        return conn.sendText(msg.from,
          `✦ ✅ *𝙍𝙚𝙜𝙞𝙨𝙩𝙧𝙖𝙨𝙞 𝘽𝙚𝙧𝙝𝙖𝙨𝙞𝙡!*\n` +
          `◦ *UID:* ${newUser.uid}\n` +
          `◦ *Tipe:* 👤 Pengguna Biasa\n` +
          `◦ *Terdaftar:* ${new Date().toLocaleDateString('id-ID')}\n\n` +
          `✦ 💡 *Info:*\n` +
          `◦ _Gunakan .menu untuk melihat fitur_\n` +
          `◦ _Ingin upgrade ke RPG? Ketik .register lalu pilih 2_`,
          msg);
      }

      if (choice === 2) {
        const newUser = await mongoDB.registerUser(msg.sender, 'rpg', {
          lid: msg.lid || '',
          name: msg.pushName || '',
        });

        return conn.sendText(msg.from,
          `✦ ✅ *𝙍𝙚𝙜𝙞𝙨𝙩𝙧𝙖𝙨𝙞 𝙍𝙋𝙂 𝘽𝙚𝙧𝙝𝙖𝙨𝙞𝙡!*\n` +
          `◦ *UID:* ${newUser.uid}\n` +
          `◦ *Tipe:* 🎮 RPG Player\n` +
          `◦ *Stats:* ⚔️ ATK: ${newUser.stats.atk} | 🛡️ DEF: ${newUser.stats.def}\n` +
          `◦ *HP:* ❤️ ${newUser.stats.hp}/${newUser.stats.hp}\n` +
          `◦ *Money:* 💰 ${newUser.economy.money}\n` +
          `◦ *Title:* 🏷️ ${newUser.profile.title}\n\n` +
          `✦ 💡 *Info:* _Selamat bermain! Gunakan .menu untuk melihat fitur RPG_`,
          msg
        );
      }

      return conn.sendText(msg.from, `✦ ❌ *𝙋𝙞𝙡𝙞𝙝𝙖𝙣 𝙏𝙞𝙙𝙖𝙠 𝙑𝙖𝙡𝙞𝙙*\n◦ Reply pesan sebelumnya dengan angka *1* atau *2*`);
    }

    // ─── Already registered (direct command call) ─
    if (user) {
      const typeLabel = user.type === 'rpg' ? '🎮 RPG Player' : '👤 Pengguna Biasa';
      return conn.sendText(msg.from,
        `✦ ⚠️ *𝙎𝙪𝙙𝙖𝙝 𝙏𝙚𝙧𝙙𝙖𝙛𝙩𝙖𝙧*\n` +
        `◦ *UID:* ${user.uid}\n` +
        `◦ *Tipe:* ${typeLabel}\n` +
        `◦ *Terdaftar:* ${new Date(user.registeredAt).toLocaleDateString('id-ID')}\n\n` +
        `${user.type === 'basic' ? `✦ 💡 *Info:* _Gunakan .upgrade untuk beralih ke mode RPG_` : ''}`
      );
    }

    // ─── Registration prompt via metadata ─────────
    const metadata = await encode('.register|.register');

    const text =
      `✦ *PORTAL REGISTRASI* ✦

Halo *${msg.pushName || 'User'}*! 👋
Selamat datang. Silakan pilih jalurmu:

┌ 𝟏. 👤 *𝙈𝙤𝙙𝙚 𝙍𝙚𝙜𝙪𝙡𝙚𝙧*
│  Akses cepat ke fitur harian:
│  ◦ Downloader (TikTok, YT, IG)
│  ◦ Sticker Maker & Tools
│  ◦ Fitur esensial lainnya
└  Balas *1* untuk Reguler

┌ 𝟐. 🎮 *𝙈𝙤𝙙𝙚 𝙂𝙖𝙢𝙚𝙥𝙡𝙖𝙮*
│  Buka dunia tanpa batas:
│  ◦ Semua fitur Reguler +
│  ◦ Sistem Level, EXP & Money
│  ◦ Dungeon, Quest & Inventory, dll
└  Balas *2* untuk Gameplay

*» Ketik 1 atau 2 untuk memulai!*
_untuk melanjutkan registrasi_

metadata: ${metadata}`;

    await conn.sendText(msg.from, text);
  },
};