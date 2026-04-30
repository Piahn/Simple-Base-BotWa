'use strict';

module.exports = {
  name: 'sticker',
  command: ['sticker', 's', 'stiker'],
  category: 'fun',
  description: 'Konversi gambar/video menjadi stiker',
  isOwner: false,
  isGroup: false,
  wait: true,

  handler: async (msg, { conn }) => {
    // Check if the message has an image or the quoted message has an image
    let mediaMsg = null;

    if (msg.messageType === 'image') {
      mediaMsg = msg;
    } else if (msg.quoted?.message?.ImageMessage) {
      mediaMsg = msg;
    }

    if (!mediaMsg) {
      await conn.sendText(msg.from, '⚠️ Kirim atau reply gambar dengan caption `.sticker`');
      return;
    }

    try {
      // Download media via wuzapi
      const media = await conn.downloadMedia(msg.id, msg.from);

      if (!media?.data?.Data) {
        await conn.sendText(msg.from, '❌ Gagal mengunduh media.');
        return;
      }

      // Send as sticker
      // Wuzapi accepts base64 or URL for sticker
      const base64Data = media.data.Data;
      const dataURI = `data:image/webp;base64,${base64Data}`;

      await conn.sendSticker(msg.from, dataURI);
    } catch (err) {
      await conn.sendText(msg.from, `❌ Gagal membuat stiker: ${err.message}`);
    }
  },
};
