const { instagram } = require('../../lib/scrape/download.js');
const axios = require('axios');

module.exports = {
  name: 'instagram',
  command: ['instagram', 'ig'],
  category: 'downloader',
  description: 'Download media dari Instagram',
  wait: true,
  handler: async (msg, { conn, args, prefix, command }) => {
    if (!args[0]) return conn.sendText(msg.from, `Masukan link\nContoh: ${prefix}${command} https://www.instagram.com/p/DIASq6IMsGb/?img_index=1&igsh=d3l2ZWVyMHB4ZmFu`, msg);
    let data = await instagram(args[0]);
    if (data.length === 0) return conn.sendText(msg.from, `Error, link tidak dapat di proses ${data.toString()}`, msg);
    for (let i = 0; i < data.length; i++) {
      if (data[i].startsWith("https://")) {
        try {
          const head = await axios.head(data[i]);
          const cType = head.headers['content-type'];
          if (cType && cType.includes('video')) {
            await conn.sendVideo(msg.from, data[i], "video.mp4", "", { quoted: msg });
          } else {
            await conn.sendVideo(msg.from, data[i], "image.png", "", { quoted: msg });
          }
        } catch {
          await conn.sendVideo(msg.from, data[i], "video.mp4", "", { quoted: msg });
        }
      }
    }
  }
};
