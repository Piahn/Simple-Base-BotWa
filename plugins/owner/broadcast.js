'use strict';

module.exports = {
  name: 'broadcast',
  command: ['broadcast', 'bc'],
  category: 'owner',
  description: 'Broadcast pesan ke semua chat',
  isOwner: true,
  isGroup: false,
  wait: true,

  handler: async (msg, { conn, text }) => {
    if (!text) {
      await conn.sendText(msg.from, '⚠️ Masukkan pesan broadcast.\n\nContoh: `.broadcast Halo semua!`');
      return;
    }

    try {
      const contacts = await conn.getContacts();
      const chatList = contacts?.data || [];

      let sent = 0;
      let failed = 0;

      const broadcastText = `📢 *BROADCAST*\n\n${text}\n\n_— ${msg.pushName || 'Bot Owner'}_`;

      for (const contact of chatList) {
        const jid = contact.JID || contact.Jid;
        if (!jid) continue;

        // Skip status broadcast and newsletter
        if (jid.includes('broadcast') || jid.includes('newsletter')) continue;

        try {
          await conn.sendText(jid, broadcastText);
          sent++;
          // Small delay to avoid rate limiting
          await new Promise(r => setTimeout(r, 1000));
        } catch {
          failed++;
        }
      }

      await conn.sendText(
        msg.from,
        `✅ *Broadcast Selesai*\n\n` +
        `📤 Terkirim: ${sent}\n` +
        `❌ Gagal: ${failed}\n` +
        `📊 Total: ${sent + failed}`
      );
    } catch (err) {
      await conn.sendText(msg.from, `❌ Broadcast gagal: ${err.message}`);
    }
  },
};
