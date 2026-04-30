'use strict';

const config = require('../../config');

/**
 * FREEZE JADIBOT — Temporarily ban a jadibot (Owner/Staff only)
 * Alias: .banjadibot, .banjadi, .bekukan
 */
module.exports = {
  name: 'banjadibot',
  command: ['banjadibot', 'banjadi', 'bekukan'],
  category: 'owner',
  description: 'Bekukan jadibot sementara (default 1 jam)',
  isOwner: true,
  isGroup: false,

  handler: async (msg, { conn, args, prefix }) => {
    const jadiBotMgr = global.jadiBotManager;
    if (!jadiBotMgr) return conn.sendText(msg.from, '✦ ❌ JadiBot Manager tidak tersedia.', msg);

    // Usage: .banjadibot <nomor> [durasi_menit] [alasan]
    // Example: .banjadibot 6281234567890 60 spam
    if (!args[0]) {
      return conn.sendText(msg.from,
        `✦ ⚠️ *𝘽𝙖𝙣𝙣𝙚𝙙 𝙅𝙖𝙙𝙞𝙗𝙤𝙩*\n\n` +
        `◦ Format: *${prefix}banjadibot <nomor> [menit] [alasan]*\n` +
        `◦ Default: 60 menit (1 jam)\n\n` +
        `◦ Contoh:\n` +
        `  ${prefix}banjadibot 6281234567890\n` +
        `  ${prefix}banjadibot 6281234567890 120 spam\n` +
        `  ${prefix}banjadibot 6281234567890 30 pelanggaran`, msg
      );
    }

    const targetPhone = args[0].replace(/[^0-9]/g, '');
    if (!targetPhone) return conn.sendText(msg.from, '✦ ❌ Nomor tidak valid!', msg);

    // Parse duration (default 60 minutes)
    const durationMinutes = parseInt(args[1]) || 60;
    const durationMs = durationMinutes * 60 * 1000;

    // Parse reason
    const reason = args.slice(2).join(' ') || 'Pelanggaran aturan';

    // Check if bot exists
    const bot = jadiBotMgr.bots.get(targetPhone);
    const sessionFile = require('fs').existsSync(
      require('path').join(jadiBotMgr.sessionsDir, `${targetPhone}.json`)
    );

    if (!bot && !sessionFile) {
      return conn.sendText(msg.from, '✦ ❌ Nomor yang kamu masukkan tidak ada di sesi jadibot!', msg);
    }

    const result = await jadiBotMgr.freezeBot(targetPhone, durationMs, reason);
    await conn.sendText(msg.from,
      result.success
        ? `✦ ❄️ *𝘽𝙤𝙩 𝘿𝙞𝘽𝙖𝙣𝙣𝙚𝙙*\n${result.message}`
        : `✦ ❌ *𝙂𝙖𝙜𝙖𝙡*\n◦ ${result.message}`, msg
    );
  },
};
