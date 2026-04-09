'use strict';

const axios = require('axios');

module.exports = {
  name: 'ytmp3',
  command: ['ytmp3', 'yta', 'ytaudio'],
  category: 'downloader',
  description: 'Download audio dari YouTube',
  isOwner: false,
  isGroup: false,
  isRegistered: true,
  wait: true,

  handler: async (msg, { conn, text }) => {
    if (!text) {
      await conn.sendText(msg.from, '⚠️ Masukkan URL YouTube.\n\nContoh: `.ytmp3 https://youtu.be/xxxxx`');
      return;
    }

    const url = text.trim();

    // Basic URL validation
    if (!url.match(/(?:https?:\/\/)?(?:www\.)?(?:youtube\.com|youtu\.be)\//)) {
      await conn.sendText(msg.from, '⚠️ URL YouTube tidak valid.');
      return;
    }

    try {
      await conn.sendText(msg.from, '⏳ Sedang memproses audio...');

      // Use a public API to get download link
      // Note: In production, use your own API or yt-dlp server
      const apiURL = `https://api.siputzx.my.id/api/d/ytmp3?url=${encodeURIComponent(url)}`;

      const response = await axios.get(apiURL, { timeout: 30000 }).catch(() => null);

      if (!response?.data?.data?.dl) {
        // Fallback: send instruction to use another method
        await conn.sendText(
          msg.from,
          `📥 *YouTube Audio Downloader*\n\n` +
          `🔗 URL: ${url}\n\n` +
          `⚠️ API download sedang tidak tersedia.\n` +
          `💡 *Alternatif:*\n` +
          `Gunakan: https://y2mate.com atau https://ssyoutube.com\n\n` +
          `_Silakan coba lagi nanti._`
        );
        return;
      }

      const data = response.data.data;

      await conn.sendText(
        msg.from,
        `🎵 *${data.title || 'YouTube Audio'}*\n\n` +
        `📥 Mengirim audio...`
      );

      await conn.sendAudio(msg.from, data.dl);

    } catch (err) {
      await conn.sendText(msg.from, `❌ Gagal download: ${err.message}`);
    }
  },
};
