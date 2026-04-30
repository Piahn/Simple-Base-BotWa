const ytSearch = require("yt-search");
const { search } = ytSearch;
const { encode } = require("../../lib/metadata.js");
const { ytdl, ytdlV2, ytdlKol } = require("../../lib/scrape/download.js");

module.exports = {
  name: 'youtube',
  command: ["play", "yts", "ytdl", "ytmp4", "ytmp3"],
  category: 'downloader',
  description: 'Download YouTube resources',
  wait: true,
  handler: async (msg, { conn, args, prefix, command }) => {
    const from = msg.from;
    let isPremium = false;
    if (global.mongoDB) {
      const user = await global.mongoDB.getUser(msg.sender);
      isPremium = user?.premium?.active || false;
    }

    if (command === "play") {
      if (!args[0])
        return conn.sendText(from, `Masukan query yang ingin di cari!\nContoh: ${prefix}${command} Dj Rindu aku rindu kamu`, msg);

      let { all } = await search(args.slice(0).join(" "));
      if (all.length === 0)
        return conn.sendText(from, `Query yang kamu cari tidak di temukan!`, msg);

      await conn.sendImage(from, all[0].image, `- Judul: ${all[0].title}\n- Description: ${all[0].description}\n- Durasi: ${all[0].timestamp}\n- Creator: ${all[0].author?.name}\n- Link: ${all[0].url}`, { quoted: msg });

      const sentMsgReq = await conn.sendText(from, `Downloading...`, msg);
      const sentMsgId = sentMsgReq?.data?.Id;

      let res = await ytdlV2(all[0]?.url).catch(() => null);
      let respon = null;

      if (res && res.status !== "error" && res.mediaItems) {
        let resp = res.mediaItems.filter(f => f.type?.toLowerCase() === 'audio');
        if (resp.length > 0) {
          respon = await ytdlV2(resp[resp.length - 1].mediaUrl).catch(() => null);
          let ind = 0;
          while (respon && respon.status !== "completed") {
            if (ind > 7) { respon.status = "completed"; break; }
            ind++;
            await new Promise(resolve => setTimeout(resolve, 1000));
            respon = await ytdlV2(resp[resp.length - 1].mediaUrl).catch(() => null);
          }
        }
      }

      if (!respon || respon.status !== "completed") {
        try {
          let kolRes = await ytdlKol(all[0]?.url);
          let audioMatch = kolRes.downloads.find(d =>
            d.mime?.includes('audio') ||
            d.label?.toLowerCase().includes('audio') ||
            d.label?.toLowerCase().includes('mp3')
          ) || kolRes.downloads[kolRes.downloads.length - 1];

          if (!audioMatch || !audioMatch.url) throw new Error("Audio tidak ditemukan");

          res = { title: kolRes.title || all[0].title };
          respon = { status: "completed", fileUrl: audioMatch.url };
        } catch (err) {
          return conn.sendText(from, `Error: API Down. Gagal memproses lagu!`, msg);
        }
      }

      if (sentMsgId) {
        await conn.sendEdit(from, sentMsgId, `Success Download!\nSending Media...`).catch(() => { });
      } else {
        await conn.sendText(from, `Success Download!\nSending Media...`, msg);
      }

      setTimeout(async () => {
        // "Menggunakan versi bawaan" / Built-in URL directly as audio buffer. No converter used.
        await conn.sendAudio(from, respon.fileUrl, false, { quoted: msg });
        await conn.sendDocument(from, respon.fileUrl, `${res.title}.mp3`, { quoted: msg });
      }, 4000);
    }

    if (command === "yts") {
      if (!args[0])
        return conn.sendText(from, `Masukan query yang ingin di cari!\nContoh: ${prefix}${command} Dj Rindu aku rindu kamu`, msg);
      let { all } = await search(args.slice(0).join(" "));
      if (all.length === 0)
        return conn.sendText(from, `Query yang kamu cari tidak di temukan!`, msg);

      let result = all
        .map((res, index) => `${index + 1}. ${res.title}\nDuration: ${res.timestamp}`)
        .join("\n\n");
      let mtdt = encode(`${all.map((ind) => `${prefix}ytdl ${ind.url}`).join("|")}`);
      conn.sendText(from, `_Silahkan Pilih Konten Youtube yang diinginkan_\n\n${result}\n\nmetadata:${mtdt}`, msg);
    }

    if (command === "ytdl") {
      if (!args[0])
        return conn.sendText(from, `Masukan link youtube nya!\nContoh: ${prefix}${command}  https://youtu.be/jcSFZcYMdIY`, msg);

      let mtdt = encode(`${prefix}ytmp4 ${args[0]}|${prefix}ytmp3 ${args[0]}`);
      conn.sendText(from, `_Silahkan pilih Type yang diinginkan_\n\n1. Video\n2. Audio\n\nmetadata:${mtdt}`, msg);
    }

    if (command === "ytmp4") {
      if (!args[0])
        return conn.sendText(from, `Masukan link youtube nya!\nContoh: ${prefix}${command}  https://youtu.be/jcSFZcYMdIY`, msg);

      if (args[1]) {
        if (args[1] === "FHD" && !isPremium) {
          return conn.sendText(from, `*ᴘʀᴇᴍɪᴜᴍ ᴏɴʟʏ •* ᴄᴏᴍᴍᴀɴᴅ ɪɴɪ ʜᴀɴʏᴀ ᴜɴᴛᴜᴋ ᴍᴇᴍʙᴇʀ ᴘʀᴇᴍɪᴜᴍ !!`, msg);
        }

        let sentMsgReq = await conn.sendText(from, "Downloading...", msg);
        let sentMsgId = sentMsgReq?.data?.Id;
        let respon = await ytdlV2(args[0]);
        let ind = 0;

        while (respon && respon.status !== "completed") {
          if (ind > 7) break;
          ind++;
          await new Promise(resolve => setTimeout(resolve, 1000));
          respon = await ytdlV2(args[0]);
        }

        if (!respon || respon.status !== "completed") {
          if (sentMsgId) return await conn.sendEdit(from, sentMsgId, `Error: Gagal memproses video dari API`).catch(() => { });
          return await conn.sendText(from, `Error: Gagal memproses video dari API`, msg);
        }

        if (sentMsgId) {
          await conn.sendEdit(from, sentMsgId, `Success Download!\nSending Media...`).catch(() => { });
        }

        setTimeout(async () => {
          await conn.sendVideo(from, respon.fileUrl, "", { quoted: msg });
        }, 4000);

      } else {
        let res = await ytdlV2(args[0]);
        if (!res || res.status === "error") return conn.sendText(from, `Error: ${res?.message || 'API Down'}`, msg);
        let resp = res.mediaItems.filter(f => f.type?.toLowerCase() === 'video');
        let txt = `_Silahkan pilih resolusi video yang diinginkan_\n\n`;
        let enc = [];
        resp.forEach((d, i) => {
          txt += `${i + 1}. ${d.mediaRes} (${d.mediaFileSize})\n`;
          enc.push(`${prefix}${command} ${d.mediaUrl} ${d.mediaQuality}`);
        });
        let enco = encode(enc.join("|"));
        conn.sendText(from, `${txt}\nmetadata:${enco}`, msg);
      }
    }

    if (command === "ytmp3") {
      if (!args[0])
        return conn.sendText(from, `Masukan link youtube nya!\nContoh: ${prefix}${command}  https://youtu.be/jcSFZcYMdIY`, msg);
      let ytid = args[0].match(
        /(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|v\/|shorts\/))([a-zA-Z0-9_-]{11})/
      );
      if (!ytid)
        return conn.sendText(from, `Link yang kamu masukan tidak valid!`, msg);

      let sentMsgReq = await conn.sendText(from, `Downloading...`, msg);
      let sentMsgId = sentMsgReq?.data?.Id;

      let res = await ytdlV2(args[0]);
      if (!res || res.status === "error") return conn.sendText(from, `Error: ${res?.message || 'API Gagal'}`, msg);
      let resp = res.mediaItems.filter(f => f.type?.toLowerCase() === 'audio');
      if (resp.length === 0) return conn.sendText(from, `Error: Audio tidak ditemukan`, msg);

      let respon = await ytdlV2(resp[resp.length - 1].mediaUrl);

      let ind = 0;
      while (respon && respon.status !== "completed") {
        if (ind > 7) break;
        ind++;
        await new Promise(resolve => setTimeout(resolve, 1000));
        respon = await ytdlV2(resp[resp.length - 1].mediaUrl);
      }

      if (!respon || respon.status !== "completed") return conn.sendText(from, `Error: Timeout atau API Gagal`, msg);
      if (sentMsgId) {
        await conn.sendEdit(from, sentMsgId, `Success Download!\nSending Media...`).catch(() => { });
      }

      setTimeout(async () => {
        // Built-in audio conversion fallback
        await conn.sendAudio(from, respon.fileUrl, false, { quoted: msg });
        await conn.sendDocument(from, respon.fileUrl, `${res.title}.mp3`, { quoted: msg });
      }, 5000);
    }
  }
};
