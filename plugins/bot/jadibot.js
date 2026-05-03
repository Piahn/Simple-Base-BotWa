'use strict';

const config = require('../../config');
const { encode } = require('../../lib/metadata');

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

  handler: async (msg, { conn, text, args, prefix }) => {
    const jadiBotMgr = global.jadiBotManager;
    if (!jadiBotMgr) return conn.sendText(msg.from, '✦ ❌ *Sistem Offline*\n◦ JadiBot Manager tidak tersedia.', msg);

    // ─── Metadata Reply Handler ──────────────────
    if (msg.quoted?.body?.includes('metadata') && msg.quoted?.isLeena && msg.quoted.body.includes('𝙋𝙄𝙇𝙄𝙃 𝙈𝙀𝙏𝙊𝘿𝙀 𝙋𝙀𝙉𝘿𝘼𝙁𝙏𝘼𝙍𝘼𝙉')) {
      const parts = msg.body.trim().split(/\s+/);
      const choice = parseInt(parts[0]);
      const replyPhone = parts[1] ? parts[1].replace(/[^0-9]/g, '') : msg.senderNumber; // Default to sender if no phone provided

      if (jadiBotMgr.isKilled(msg.sender)) {
        return conn.sendText(msg.from, '✦ 🚫 *Akses Ditolak!*\n◦ Nomor kamu telah di-banned permanen dari layanan JadiBot.', msg);
      }

      const frozenInfo = jadiBotMgr.isFrozen(msg.sender);
      if (frozenInfo) {
        const remaining = frozenInfo.expiresAt - Date.now();
        const remainStr = jadiBotMgr._formatDuration(remaining);
        return conn.sendText(msg.from, `✦ ❄️ *Akun Dibekukan!*\n◦ Sisa waktu: *${remainStr}*\n◦ Berakhir: ${new Date(frozenInfo.expiresAt).toLocaleString('id-ID')}`, msg);
      }

      if (choice === 1) { // 1. QR Code
        await conn.sendText(msg.from, `✦ ⏳ *Memproses...*\n◦ Mendaftarkan sub-bot ${replyPhone}`, msg);
        const result = await jadiBotMgr.addBot(replyPhone, msg.sender);

        if (result.success) {
          let response = `✦ ✅ *${result.message}*\n◦ *ID:* ${result.keyid}\n`;
          if (result.qr) {
            await conn.sendImage(msg.from, result.qr,
              `✦ 📱 *QR Code untuk ${replyPhone}*\n\n` +
              `◦ Scan di: Perangkat Tertaut → Tautkan Perangkat\n` +
              `◦ Jika expired, reply *1 ${replyPhone}* lagi.`, msg
            ).catch(() => conn.sendText(msg.from, response + `◦ 📱 QR Code tersedia untuk di-scan.\n`, msg));
          }
          response += `\n✦ 💡 *Info Tambahan*\n◦ Session permanen & auto-reconnect aktif.`;
          return conn.sendText(msg.from, response, msg);
        } else {
          return conn.sendText(msg.from, `✦ ❌ *Gagal*\n◦ ${result.message}`, msg);
        }
      }

      if (choice === 2) { // 2. Pair Code
        if (!jadiBotMgr.bots.has(replyPhone)) {
          const addResult = await jadiBotMgr.addBot(replyPhone, msg.sender);
          if (!addResult.success) return conn.sendText(msg.from, `✦ ❌ *Gagal*\n◦ ${addResult.message}`, msg);
        }
        const result = await jadiBotMgr.pairBot(replyPhone);
        return conn.sendText(msg.from, result.success ? `✦ ✅ *Sukses*\n◦ ${result.message}` : `✦ ❌ *Gagal*\n◦ ${result.message}`, msg);
      }
      return conn.sendText(msg.from, '✦ ❌ *Pilihan tidak valid!*\n◦ Pastikan kamu membalas dengan angka 1 atau 2.', msg);
    }

    const subCommand = args[0]?.toLowerCase() || '';
    const phone = args[1] || '';

    // ─── Pair sub-bot ────────────────────────
    if (subCommand === 'pair') {
      if (!phone) {
        return conn.sendText(msg.from, '✦ ⚠️ *Data Kosong*\n◦ Masukkan nomor target.\n◦ Contoh: `.jadibot pair 6281234567890`', msg);
      }

      if (jadiBotMgr.isKilled(msg.sender)) {
        return conn.sendText(msg.from, '✦ 🚫 *Akses Ditolak!*\n◦ Nomor kamu telah di-banned dari layanan JadiBot.', msg);
      }

      if (!jadiBotMgr.bots.has(phone.replace(/[^0-9]/g, ''))) {
        const addResult = await jadiBotMgr.addBot(phone, msg.sender);
        if (!addResult.success) return conn.sendText(msg.from, `✦ ❌ *Gagal*\n◦ ${addResult.message}`, msg);
      }

      const result = await jadiBotMgr.pairBot(phone);
      return conn.sendText(msg.from, result.success ? `✦ ✅ *Sukses 𝙋𝙖𝙞𝙧𝙞𝙣𝙜 𝘾𝙤𝙙𝙚*\n◦ ${result.message}` : `✦ ❌ *Gagal*\n◦ ${result.message}`, msg);
    }

    // ─── Default: show rules + register ──────
    const targetPhone = subCommand.replace(/[^0-9]/g, '') || text?.replace(/[^0-9]/g, '') || '';

    if (!targetPhone) {
      const maxBot = config.jadibot?.maxBot || 20;
      const version = config.jadibot?.version || '1.0.0';
      const totalBot = jadiBotMgr.bots.size;
      const servers = config.wuzapi.servers || [];

      // Build per-server slot status
      let serverStatus = '';
      for (const srv of servers) {
        const used = jadiBotMgr._countBotsOnServer(srv.url);
        serverStatus += `│  ◦ ${srv.name}: *${used}/${srv.maxSlots}*\n`;
      }

      const metadata = await encode(`${prefix}jadibot|${prefix}jadibot`);

      const sentRules = await conn.sendText(
        msg.from,
        `✦ 𝗝𝗔𝗗𝗜𝗕𝗢𝗧 𝗦𝗬𝗦𝗧𝗘𝗠 𝘃${version} ✦

┌ 📌 𝙏𝙖𝙩𝙖 𝙏𝙚𝙧𝙩𝙞𝙗 𝙇𝙖𝙮𝙖𝙣𝙖𝙣
│  ◦ Dilarang keras menyewakan bot (Gratis!).
│  ◦ Gunakan fungsi dan layanan dengan bijak.
│  ◦ Tetap rendah hati setelah jadi Pemilik.
│  ◦ Setiap Group Min 10 Orang.
|  ◦ Setiap Hari ada pemeriksaan rutin pelanggaran:
│  ◦ Pelanggaran 1x = *Pemblokiran 1 Jam*
│  ◦ Pelanggaran 3x = *Banned Permanen*.
├ 🖥️ 𝙎𝙩𝙖𝙩𝙪𝙨 𝙎𝙡𝙤𝙩 𝙎𝙚𝙧𝙫𝙚𝙧
${serverStatus}└  Total: *${totalBot} / ${maxBot}*

┌ 🚀 𝘾𝙖𝙧𝙖 𝙈𝙚𝙣𝙙𝙖𝙛𝙩𝙖𝙧
│  ◦ *${prefix}jadibot pair <nomor>* (Via Pairing Code)
│  ◦ *${prefix}jadibot <nomor>* (Via Scan QR Code)
└  Gunakan salah satu perintah atau reply pesan dibawah.

┌ ⚙️ 𝙋𝙚𝙧𝙞𝙣𝙩𝙖𝙝 𝙇𝙖𝙞𝙣𝙣𝙮𝙖
│  ◦ *${prefix}listjadibot* (Lihat daftar semua jadibot)
${config.bot.owner.includes(msg.senderNumber) ? `│  ◦ *${prefix}stopjadibot <nomor>* (Hapus jadibot milikmu)
│  ◦ *${prefix}killjadibot <nomor>* (Ban Permanen - Owner)` : ''}
└  Akses kontrol sesuai kepemilikan.

*» 𝘗𝘢𝘴𝘵𝘪𝘬𝘢𝘯 𝘮𝘦𝘮𝘣𝘢𝘤𝘢 𝘢𝘵𝘶𝘳𝘢𝘯 𝘴𝘦𝘣𝘦𝘭𝘶𝘮 𝘮𝘦𝘯𝘥𝘢𝘧𝘵𝘢𝘳!*`, msg
      );

      return conn.sendText(
        msg.from,
        `✦ 𝙋𝙄𝙇𝙄𝙃 𝙈𝙀𝙏𝙊𝘿𝙀 𝙋𝙀𝙉𝘿𝘼𝙁𝙏𝘼𝙍𝘼𝙉 ✦

┌ 📱 *1.* 𝙌𝙍 𝘾𝙤𝙙𝙚
│  ◦ Scan kode QR menggunakan WhatsApp
│
├ 🔢 *2.* 𝙋𝙖𝙞𝙧𝙞𝙣𝙜 𝘾𝙤𝙙𝙚
│  ◦ Daftar menggunakan kode pairing
└  ◦ (Bisa tambah nomor, contoh: *2 628xxx*)

*» 𝘙𝘦𝘱𝘭𝘺 𝘱𝘦𝘴𝘢𝘯 𝘪𝘯𝘪 𝘥𝘦𝘯𝘨𝘢𝘯 1 𝘢𝘵𝘢𝘶 2 𝘶𝘯𝘵𝘶𝘬 𝘭𝘢𝘯𝘫𝘶𝘵!*

metadata: ${metadata}`, sentRules
      );
    }

    // Check if banned
    if (jadiBotMgr.isKilled(msg.sender)) {
      return conn.sendText(msg.from, '✦ 🚫 *Akses Ditolak!*\n◦ Nomor kamu telah di-banned dari layanan JadiBot.', msg);
    }

    await conn.sendText(msg.from, `✦ ⏳ *Memproses...*\n◦ Mendaftarkan sub-bot ${targetPhone}`, msg);

    const result = await jadiBotMgr.addBot(targetPhone, msg.sender);

    if (result.success) {
      let response = `✦ ✅ *${result.message}*\n`;
      response += `◦ *ID:* ${result.keyid}\n`;

      // Send QR code as image if available
      if (result.qr) {
        await conn.sendImage(msg.from, result.qr,
          `✦ 📱 *𝙌𝙍 𝘾𝙤𝙙𝙚 untuk ${targetPhone}*\n\n` +
          `◦ Scan di: Perangkat Tertaut → Tautkan Perangkat\n` +
          `◦ Jika expired, ketik: *.jadibot ${targetPhone}*`, msg
        ).catch(() => {
          // Fallback to text if image fails
          response += `◦ 📱 𝙌𝙍 𝘾𝙤𝙙𝙚 tersedia untuk di-scan.\n`;
        });
      }

      response += `\n✦ 💡 *Info Tambahan*\n`;
      response += `◦ *Pairing:* \`.jadibot pair ${targetPhone}\`\n`;
      response += `◦ Session permanen & auto-reconnect aktif.`;

      await conn.sendText(msg.from, response, msg);
    } else {
      await conn.sendText(msg.from, `✦ ❌ *Pendaftaran Gagal*\n◦ ${result.message}`, msg);
    }
  },
};
