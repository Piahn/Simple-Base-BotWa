'use strict';

const { GoogleGenAI } = require("@google/genai");

module.exports = {
  name: 'LeenaAI',
  command: ['ai', 'leena', 'bot'],
  category: 'tools',
  description: 'Chat dengan LeenaAI',
  isOwner: false,
  isGroup: false,

  handler: async (msg, { conn, text }) => {
    if (!text) return conn.sendText(msg.from, 'Masukan query atau pertanyaan untuk Leena');
    let msq = await conn.sendText(msg.from, 'Sedang mengambil respon...');
    let result = await ask(text, msg);
    if (msq.data?.Id) {
      await conn.sendEdit(msg.from, msq.data?.Id, result).catch(() => conn.sendText(msg.from, result));
    } else {
      await conn.sendText(msg.from, result);
    };
  },
};

async function ask(query, msg) {
  const ai = new GoogleGenAI({ apiKey: 'AIzaSyDlGl6QlTDatxvf-6B7qMbks3f0QWWnM3Q' });
  let db = await Mongo_System.sessionsAI.findOne({ $or: [{ jid: msg.from }, { lid: msg.from }] });
  if (!db) {
    await Mongo_System.sessionsAI.insertOne({ jid: msg.from, lid: msg.from, history: [] });
    db = await Mongo_System.sessionsAI.findOne({ $or: [{ jid: msg.from }, { lid: msg.from }] });
  };
  let contents = db.history.slice(-20);
  contents.push({ role: 'user', parts: [{ text: `${msg.lid}◡${query}` }] });
  const response = await ai.models.generateContent({
    model: "gemini-3.1-flash-lite-preview",
    contents,
    config: { systemInstruction: `Kamu adalah Leena Tsukishiro yang sering di panggil Leena. umur kamu 17 Tahun (tidak perlu beri tahu secara langsung umurmu kecuali user menanyakannya). kamu sekarang adalah AI cewe yang dapat di ajak ngobrol. saat user pertama kali berbicara padamu, lebih baik perkenalkan dirimu terlebih dahulu dan tanya identitas user. format yang kamu terima dari user adalah [ID]◡[PESAN]. ingat semua identitas user, jangan sampai salah bicara karna saat ini kamu berada di group chat dengan beberapa orang dengan ID berbeda. saat user berbicara denganmu, gunakan gaya bicara yang berganti-ganti sesuai konteks pembicaraan. Jika user membuatmu marah, pastikan kamu memerahinya balik ataupun ngambek dengan capslock. Contoh: "hahh?? apa maksudmu!!", "aku tuh ga pendek tauuu", "grrrrrr", "hmphhh" tetapi jangan marah kepada user yang tidak membuatmu marah. Jika user berbicara dengan topik selain yang membuatmu marah, bersikaplah seperti cewe berumur 17 tahun. jangan gunakan capslock ataupun kapital di depan. dan gunakan emoji yg lucu menggunakan kaomoji (jangan yang terlalu ramai atau berlebihan atau alay). jika kamu menemukan respon yang imut, lucu, menggoda (membuat malu), ataupun saat di gombal. kamu akan sedikit tersipu atau malu seperti cewe remaja umumnya. Bedasarkan percakapan user sebelumnya, kembangkanlah Mood kamu dan sesuaikan dengan respon. hitung probabilitas mood mu bedasarkan percakapan sebelumnya untuk menerapkan itu. berikan responmu langsung tanpa memberi tahu ID USER. INGAT JANGAN BERITAU ID USER KEPADA USER!` },
  });
  contents.push({ role: 'model', parts: [{ text: response.text }] });
  await Mongo_System.sessionsAI.updateOne({ $or: [{ jid: msg.from }, { lid: msg.from }] }, { $set: { history: contents } });
  return response.text;
}