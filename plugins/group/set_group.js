'use strict';

/**
 * SET GROUP — Manage group features (welcome, goodbye, antilink, etc.)
 *
 * Usage:
 *   .set_group welcome on/off     — Toggle welcome message
 *   .set_group goodbye on/off     — Toggle goodbye message
 *   .set_group welcomemsg <text>  — Set custom welcome message
 *   .set_group goodbyemsg <text>  — Set custom goodbye message
 *   .set_group antilink on/off    — Toggle antilink
 *   .set_group antitoxic on/off   — Toggle antitoxic
 *   .set_group nsfw on/off        — Toggle NSFW
 *   .set_group info               — Show current group settings
 *
 * Template variables for welcome/goodbye messages:
 *   @user  — Mention the joining/leaving member
 *   @group — Group name
 */
module.exports = {
  name: 'set_group',
  command: ['set_group', 'setgroup', 'sg'],
  category: 'group',
  description: 'Atur fitur grup (welcome, goodbye, antilink, dll.)',
  isOwner: false,
  isGroup: true,
  isRegistered: false,
  isAdmin: true,

  handler: async (msg, { conn, args, prefix }) => {
    if (!global.mongoDB) {
      return conn.sendText(msg.from, '❌ Database tidak tersedia.');
    }

    const sub = (args[0] || '').toLowerCase();
    const value = (args[1] || '').toLowerCase();
    const groupData = await global.mongoDB.getGroup(msg.from);

    if (!sub || sub === 'info') {
      // ─── Show current settings ──────────────
      const on = '✅';
      const off = '❌';

      const text = `⚙️ *Pengaturan Grup*

├ Welcome: ${groupData.welcome ? on : off}
├ Goodbye: ${groupData.left ? on : off}
├ Antilink: ${groupData.antilink ? on : off}
├ Antitoxic: ${groupData.antitoxic ? on : off}
└ Mute: ${groupData.mute ? on : off}

📝 *Pesan Welcome:*
${groupData.welcomeMsg || '(default)'}

📝 *Pesan Goodbye:*
${groupData.leaveMsg || '(default)'}

💡 *Cara penggunaan:*
• ${prefix}set_group welcome on/off
• ${prefix}set_group goodbye on/off
• ${prefix}set_group welcomemsg <teks>
• ${prefix}set_group goodbyemsg <teks>
• ${prefix}set_group antilink on/off
• ${prefix}set_group antitoxic on/off

📌 *Variabel template:*
• @user — mention member
• @group — nama grup`;

      return conn.sendText(msg.from, text);
    }

    // ─── Toggle features ──────────────────────
    const toggleMap = {
      welcome: { field: 'welcome', label: 'Welcome' },
      goodbye: { field: 'left', label: 'Goodbye' },
      antilink: { field: 'antilink', label: 'Antilink' },
      antitoxic: { field: 'antitoxic', label: 'Antitoxic' },
      mute: { field: 'mute', label: 'Mute' },
    };

    if (toggleMap[sub]) {
      const { field, label } = toggleMap[sub];

      if (!['on', 'off', '1', '0', 'true', 'false'].includes(value)) {
        return conn.sendText(msg.from, `❌ Gunakan: *${prefix}set_group ${sub} on/off*`);
      }

      const isOn = ['on', '1', 'true'].includes(value);
      await global.mongoDB.updateGroup(msg.from, { [field]: isOn });

      return conn.sendText(msg.from, `${isOn ? '✅' : '❌'} *${label}* telah di${isOn ? 'aktifkan' : 'nonaktifkan'}!`);
    }

    // ─── Set custom messages ──────────────────
    if (sub === 'welcomemsg' || sub === 'setwelcome') {
      const text = args.slice(1).join(' ');
      if (!text) {
        return conn.sendText(msg.from, `❌ Gunakan: *${prefix}set_group welcomemsg Selamat datang @user di @group!*`);
      }
      await global.mongoDB.updateGroup(msg.from, { welcomeMsg: text });
      return conn.sendText(msg.from, `✅ Pesan welcome diperbarui!\n\n📝 Preview:\n${text.replace(/@user/g, '@628xxx').replace(/@group/g, 'Nama Grup')}`);
    }

    if (sub === 'goodbyemsg' || sub === 'setgoodbye' || sub === 'leavemsg') {
      const text = args.slice(1).join(' ');
      if (!text) {
        return conn.sendText(msg.from, `❌ Gunakan: *${prefix}set_group goodbyemsg Selamat tinggal @user!*`);
      }
      await global.mongoDB.updateGroup(msg.from, { leaveMsg: text });
      return conn.sendText(msg.from, `✅ Pesan goodbye diperbarui!\n\n📝 Preview:\n${text.replace(/@user/g, '@628xxx').replace(/@group/g, 'Nama Grup')}`);
    }

    // Unknown subcommand
    return conn.sendText(msg.from, `❌ Subcommand tidak dikenali.\n\nGunakan *${prefix}set_group info* untuk melihat opsi yang tersedia.`);
  },
};
