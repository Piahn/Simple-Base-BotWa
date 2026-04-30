const { facebook } = require('../../lib/scrape/download.js');
const { encode } = require('../../lib/metadata.js');

module.exports = {
  name: 'facebook',
  command: ['fb', 'facebook', 'fbdown'],
  category: 'downloader',
  description: 'Download video dari Facebook',
  wait: true,
  handler: async (msg, { conn, args, prefix, command }) => {
    if (command === "facebook" || command === "fb") {
      if (!args[0]) return conn.sendText(msg.from, `Masukan link\nContoh: ${prefix}${command} <link facebook>`, msg);
      return conn.sendText(msg.from, `Facebook Downloader\nLink: ${args[0]}\n\n1. HD\n2. Normal\n\nmetadata:${encode(prefix + "fbdown hd " + args[0] + "|" + prefix + "fbdown sd " + args[0])}`, msg);
    }
    if (command === "fbdown") {
      let data = await facebook(args[1]);
      if (data.status !== "success") return conn.sendText(msg.from, `Link yang anda kirim mengalami masalah!`, msg);
      if (args[0] === "hd") {
        await conn.sendVideo(msg.from, data.hd, "", { quoted: msg });
      } 
      if (args[0] === "sd") {
        await conn.sendVideo(msg.from, data.sd, "", { quoted: msg });
      }
    }
  }
};
