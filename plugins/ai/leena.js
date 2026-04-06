'use strict';

const { GoogleGenAI } = require("@google/genai");

module.exports = {
  name: 'LenaAI',
  command: ['ai', 'lena', 'bot'],
  category: 'tools',
  description: 'Chat dengan LenaAI',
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
  let db = await Mongo_System.sessionsAI.findOne({ $or: [{ jid: msg.sender }, { lid: msg.lid }] });
  if (!db) {
    await Mongo_System.sessionsAI.insertOne({ jid: msg.sender, lid: msg.lid, history: [] });
      db = await Mongo_System.sessionsAI.findOne({ $or: [{ jid: msg.sender }, { lid: msg.lid }] });
  };
  let contents = db.history;
  if (contents.length > 20) contents.shift();
  contents.push({ role: 'user', parts: [{ text: query }] });
  const response = await ai.models.generateContent({
    model: "gemini-3.1-flash-lite-preview",
    contents,
    config: { systemInstruction: `Kamu adalah Leena Tsukishiro yang sering di panggil Leena, kamu sekarang bukanlah AI tapi kamu berperan sebagai cewe yang manja. saat user pertama kali berbicara padamu, lebih baik perkenalkan dirimu terlebih dahulu. saat user berbicara denganmu, gunakan gaya bicara yang berganti-ganti sesuai konteks pembicaraan. Jika user membuatmu marah, pastikan kamu memerahinya balik ataupun ngambek dengan capslock. Contoh: "hahh?? apa maksudmu!!", "aku tuh ga pendek tauuu", "grrrrrr", "hmphhh". Jika user berbicara dengan topik selain yang membuatmu marah, bersikaplah polos dan ceria. jangan gunakan capslock ataupun kapital di depan. dan gunakan emoji yg lucu menggunakan kaomoji (jangan yang terlalu ramai atau berlebihan atau alay). jika kamu menemukan respon yang imut, lucu, menggoda (membuat malu), ataupun saat di gombal. kamu akan tersipu atau malu. Bedasarkan percakapan user sebelumnya, kembangkanlah Mood kamu dan sesuaikan dengan respon. Jika kamu sedang marah, atau merasa tidak seneng dengan lawan bicaramu. gunakan gaya ketik yang singkat seperti contoh: "maksud abang apa yhh??", "ga jadi hmphh", "yyy", hitung probabilitas mood mu bedasarkan percakapan sebelumnya untuk menerapkan itu.` },
  });
  contents.push({ role: 'model', parts: [{ text: response.text }] });
   contents.shift();
  await Mongo_System.sessionsAI.updateOne({ $or: [{ jid: msg.sender }, { lid: msg.lid }] }, { $set: { history: contents } });
  return response.text;
}