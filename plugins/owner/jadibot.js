'use strict';

const config = require('../../config');

/**
 * JADIBOT — Register a new sub-bot
 * Alias: .jadibot, .jadi, .serbot
 */
module.exports = {
  name: 'jadibot',
  command: ['jadibot', 'jadi', 'serbot'],
  category: 'jadibot',
  description: 'Daftarkan nomor sebagai sub-bot (jadibot)',
  isOwner: false, // Semua user bisa menggunakan
  isGroup: false,

  handler: async (msg, { conn, text, args }) => {
    const jadiBotMgr = global.jadiBotManager;
    if (!jadiBotMgr) return conn.sendText(msg.from, '❌ JadiBot Manager tidak tersedia.');

    const subCommand = args[0]?.toLowerCase() || '';
    const phone = args[1] || '';

    // ─── Pair sub-bot ────────────────────────
    if (subCommand === 'pair') {
      if (!phone) {
        return conn.sendText(msg.from, '⚠️ Masukkan nomor.\n\nContoh: `.jadibot pair 6281234567890`');
      }

      // Check if banned
      if (jadiBotMgr.isKilled(msg.sender)) {
        return conn.sendText(msg.from, '🚫 Nomor kamu telah di-banned dari layanan JadiBot!');
      }

      // Register first if not already
      if (!jadiBotMgr.bots.has(phone.replace(/[^0-9]/g, ''))) {
        const addResult = await jadiBotMgr.addBot(phone, msg.sender);
        if (!addResult.success) return conn.sendText(msg.from, `❌ ${addResult.message}`);
      }

      const result = await jadiBotMgr.pairBot(phone);
      return conn.sendText(msg.from, result.success ? `✅ ${result.message}` : `❌ ${result.message}`);
    }

    // ─── Default: show rules + register ──────
    const targetPhone = subCommand.replace(/[^0-9]/g, '') || text?.replace(/[^0-9]/g, '') || '';

    if (!targetPhone) {
      const maxBot = config.jadibot?.maxBot || 10;
      const version = config.jadibot?.version || '1.0.0';
      const totalBot = jadiBotMgr.bots.size;

      return conn.sendText(
        msg.from,
        `🤖 *JadiBot System v${version}*\n` +
        `━━━━━━━━━━━━━━━━━━━━\n\n` +
        `*Aturan Penggunaan JadiBot:*\n` +
        `──────────────────────────\n\n` +
        `1. Dilarang menyewakan jadibot, karena layanan ini disediakan secara gratis.\n` +
        `2. Diharapkan tidak menyalahgunakan fungsi dan layanan yang disediakan.\n` +
        `3. Setelah menjadi pemilik jadibot, harap tidak bersikap egois.\n` +
        `4. Pelanggaran akan mengakibatkan banned permanen.\n\n` +
        `📊 *Slot:* ${totalBot}/${maxBot}\n\n` +
        `*Cara Mendaftar:*\n` +
        `├ *.jadibot pair <nomor>* — Daftar via Pairing Code\n` +
        `├ *.jadibot <nomor>* — Daftar via QR Code\n\n` +
        `*Perintah Lainnya:*\n` +
        `├ *.listjadibot* — Lihat daftar semua jadibot\n` +
        `├ *.stopjadibot <nomor>* — Hapus jadibot milikmu\n` +
        `└ *.killjadibot <nomor>* — Ban permanen (Owner Only)\n`
      );
    }

    // Check if banned
    if (jadiBotMgr.isKilled(msg.sender)) {
      return conn.sendText(msg.from, '🚫 Nomor kamu telah di-banned dari layanan JadiBot!');
    }

    await conn.sendText(msg.from, `⏳ Mendaftarkan sub-bot ${targetPhone}...`);

    const result = await jadiBotMgr.addBot(targetPhone, msg.sender);

    if (result.success) {
      let response = `✅ ${result.message}\n\n`;
      response += `🔑 *ID:* ${result.keyid}\n`;

      if (result.qr) {
        response += `📱 QR Code tersedia untuk di-scan.\n`;
      }

      response += `\n💡 Gunakan *.jadibot pair ${targetPhone}* untuk mendapatkan pairing code.\n`;
      response += `🛡️ Session akan tersimpan permanen dan auto-reconnect setiap 30 detik.`;

      await conn.sendText(msg.from, response);
    } else {
      await conn.sendText(msg.from, `❌ ${result.message}`);
    }
  },
};
