const { tiktok } = require('../../lib/scrape/download.js');
const { encode } = require('../../lib/metadata.js');

module.exports = {
  name: 'tiktok',
  command: ['tiktok', 'tt', 'ttdown'],
  category: 'downloader',
  description: 'Download video/slide dari Tiktok',
  wait: true,
  handler: async (msg, { conn, args, prefix, command }) => {
    if (command === "tiktok" || command === "tt") {
      if (!args[0]) return conn.sendText(msg.from, `Masukan link\nContoh: ${prefix}${command} <link tiktok>`, msg);
      return conn.sendText(msg.from, `Tiktok Downloader\nLink: ${args[0]}\n\n1. HD\n2. Normal\n3. Slide\n\nmetadata:${encode(prefix + "ttdown hd " + args[0] + "|" + prefix + "ttdown play " + args[0] + "|" + prefix + "ttdown slide " + args[0])}`, msg);
    }
    if (command === "ttdown") {
      let data = await tiktok(args[1]);
      if (data.status !== 200) return conn.sendText(msg.from, `Link yang anda kirim mengalami masalah!`, msg);
      if (args[0] === "hd") {
        if (!(data.data.data.hd)) return conn.sendText(msg.from, `Maaf link yang anda kirim bukan link tiktok video!`, msg);
        await conn.sendVideo(msg.from, data.data.data.play, data.data.desc, { quoted: msg });
        if (data.data.data.music) await conn.sendAudio(msg.from, data.data.data.music, false, { quoted: msg });
      }
      if (args[0] === "play") {
        if (!(data.data.data.hd)) return conn.sendText(msg.from, `Maaf link yang anda kirim bukan link tiktok video!`, msg);
        await conn.sendVideo(msg.from, data.data.data.play, data.data.desc, { quoted: msg });
        if (data.data.data.music) await conn.sendAudio(msg.from, data.data.data.music, false, { quoted: msg });
      }
      if (args[0] === "slide") {
        if (!(data.data.data.slide)) return conn.sendText(msg.from, `Maaf link yang anda kirim bukan link tiktok Slide!`, msg);
        for (let i = 0; i < data.data.data.slide.length; i++) {
          if (i === data.data.data.slide.length - 1) {
            await conn.sendImage(msg.from, data.data.data.slide[i], data.data.desc, { quoted: msg });
          } else {
            await conn.sendImage(msg.from, data.data.data.slide[i], "", { quoted: msg });
          }
        }
        if (data.data.data.music) await conn.sendAudio(msg.from, data.data.data.music, false, { quoted: msg });
      }
    }
  }
};
