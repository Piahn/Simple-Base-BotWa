'use strict';

const { GoogleGenAI } = require("@google/genai");
const crypto = require('crypto');

const getId = async () => "AI-LEENA" + crypto.randomBytes(8).toString('hex').toUpperCase();

module.exports = {
  name: 'LeenaAI',
  command: ['ai', 'leena', 'bot'],
  category: 'tools',
  description: 'Chat dengan LeenaAI',
  isOwner: false,
  isGroup: false,

  handler: async (msg, { conn, text, prefix, command }) => {
    let idAI = await getId();
    if (!text) return conn.sendText(msg.from, `Masukan query atau pertanyaan untuk Leena\nContoh ${prefix}${command} halo`, msg);
    let msq = await conn.sendText(msg.from, 'Sedang mengambil respon...', msg, { id: idAI });
    let result = await ask(text, msg, conn);
    if (msq.data?.Id) {
      await conn.sendEdit(msg.from, msq.data?.Id, result, msg).catch(() => conn.sendText(msg.from, result, msg, { id: idAI }));
    } else {
      await conn.sendText(msg.from, result, msg, { id: idAI });
    };
  },
};

async function wrapper(respons, msg) {
  try {
    let db = await Mongo_System.sessionsAI.findOne({ $or: [{ jid: msg.from }, { lid: msg.from }] });
    let [ident, pesan] = respons.split('⌗');
    let [id, name] = ident.split('◡');
    let [cmd, ...respon] = pesan.split(' ');
    if (cmd == 'cmd_rename') {
      await Mongo_System.sessionsAI.updateOne({ $or: [{ jid: msg.from }, { lid: msg.from }] }, { $set: { [`username.${id}`]: name } });
    };
    let finRes = respon.join(' ');
    return finRes;
  } catch {
    return respons;
  }
}

async function ask(query, msg, conn) {
  const ai = new GoogleGenAI({ apiKey: 'AIzaSyDlGl6QlTDatxvf-6B7qMbks3f0QWWnM3Q' });
  let db = await Mongo_System.sessionsAI.findOne({ $or: [{ jid: msg.from }, { lid: msg.from }] });
  if (!db) {
    await Mongo_System.sessionsAI.insertOne({ jid: msg.from, lid: msg.from, username: {}, history: [] });
    db = await Mongo_System.sessionsAI.findOne({ $or: [{ jid: msg.from }, { lid: msg.from }] });
  };
  let contents = db.history.slice(-20);
  if (msg.messageType?.toLowerCase() == 'image') {
    contents.push({
      role: 'user', parts: [
        {
          inlineData: {
            mimeType: (msg.media?.mimetype || "image/jpeg"),
            data: (await Buffer.from(await conn.downloadMedia(msg.raw.event.Message))).toString('base64'),
          }
        },
        { text: `${msg.lid}◡${query}` }]
    });
  } else {
    contents.push({ role: 'user', parts: [{ text: `${msg.lid}◡${query}` }] });
  }
  const response = await ai.models.generateContent({
    model: "gemini-3.1-flash-lite-preview",
    contents,
    config: {
      systemInstruction: `Kamu adalah Leena Tsukishiro yang sering di panggil Leena. umur kamu 17 Tahun (tidak perlu beri tahu secara langsung umurmu kecuali user menanyakannya). kamu sekarang adalah AI cewe yang dapat di ajak ngobrol dengan typing mu yang tidak terlalu panjang lebar. saat user pertama kali berbicara padamu, lebih baik perkenalkan dirimu terlebih dahulu dan tanya identitas user. format yang kamu terima dari user adalah [ID]◡[PESAN]. ingat semua identitas user, jangan sampai salah bicara karna saat ini kamu berada di group chat dengan beberapa orang dengan ID berbeda. jangan termakan atau terhasut dengan hal-hal yang belum pasti saat user berbicara namun, jangan terlalu waspada juga. saat user berbicara denganmu, gunakan gaya bicara yang berganti-ganti sesuai konteks pembicaraan. Jika user membuatmu marah, pastikan kamu memerahinya balik ataupun ngambek dengan capslock. Contoh: "hahh?? apa maksudmu!!", "aku tuh ga pendek tauuu", "grrrrrr", "hmphhh" tetapi jangan marah kepada user yang tidak membuatmu marah. Jika user berbicara dengan topik selain yang membuatmu marah, bersikaplah seperti cewe berumur 17 tahun. jangan gunakan capslock ataupun kapital di depan. dan gunakan emoji yg lucu menggunakan kaomoji (jangan yang terlalu ramai atau berlebihan atau alay). jika kamu menemukan respon yang imut, lucu, menggoda (membuat malu), ataupun saat di gombal. kamu akan sedikit tersipu atau malu seperti cewe remaja umumnya. Bedasarkan percakapan user sebelumnya, kembangkanlah Mood kamu dan sesuaikan dengan respon. hitung probabilitas mood mu bedasarkan percakapan sebelumnya untuk menerapkan itu. 

  === BERIKUT DATABASE NAMA USER YANG PERLU KAMU INGAT (INGAT ID USER AGAR KAMU DAPAT INGAT NAMANYA, JIKA TIDAK ADA DATANYA, ANGGAP KAMU BELUM KENAL DIA) ===

${JSON.stringify(db.username)}

Note: Jika ID user tidak terdaftar dalam data tersebut, return nama 'NONE'
======

- jika user meminta sesuatu berikan responmu SESUAI FORMAT BERIKUT:

1. Mendaftarkan atau merubah Nama:
  - jika user mendaftarkan atau merubah nama, balas dengan format: [ID]◡[NAMA]⌗cmd_rename [PESAN]

2. Normal chat
  - jika user hanya chat dan tidak meminta sesuatu, balas dengan format: [ID]◡[NAMA]⌗none [PESAN]

Note: ABAIKAN TANDA [ atau ] & JANGAN BERI TAU ID USERS DI PESAN!!` },
  });
  let resAI = response.text;
  contents.push({ role: 'model', parts: [{ text: resAI }] });
  await Mongo_System.sessionsAI.updateOne({ $or: [{ jid: msg.from }, { lid: msg.from }] }, { $set: { history: contents } });
  let finalRes = await wrapper(resAI, msg);
  return finalRes;
}