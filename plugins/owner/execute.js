'use strict';

const cp = require('child_process');
const util = require('util');
const exec = util.promisify(cp.exec);

/**
 * EXECUTE SHELL COMMAND
 * Alias: .exec
 */
module.exports = {
  name: 'execute',
  command: ['exec', 'sh', 'term'],
  category: 'owner',
  description: 'Eksekusi perintah shell/terminal (Owner Only)',
  isOwner: true, // STRICTLY OWNER ONLY
  isGroup: false,
  isRegistered: false,

  handler: async (msg, { conn, text }) => {
    if (!text) {
      return conn.sendText(msg.from, '❌ Masukkan perintah shell yang ingin dieksekusi.');
    }

    const sentMsg = await conn.sendText(msg.from, '⚙️ Executing...');
    const msgId = sentMsg?.data?.Id || sentMsg?.Id;

    try {
      const { stdout, stderr } = await exec(text.trim(), { timeout: 60000 });

      let output = '';
      if (stdout.trim()) output += `${stdout.trim()}\n`;
      if (stderr.trim()) output += `\n*STDERR:*\n${stderr.trim()}`;

      if (!output) output = '_(No Output)_';

      // WhatsApp text chunking (limit to 40k chars to prevent crash)
      if (output.length > 40000) {
        output = output.substring(0, 40000) + '\n\n... (Output terpotong karena terlalu panjang!)';
      }

      if (msgId) {
        await new Promise(resolve => setTimeout(resolve, 1500));
        await conn.sendEdit(msg.from, msgId, output.trim()).catch(() => conn.sendText(msg.from, output.trim()));
      } else {
        await conn.sendText(msg.from, output.trim());
      }
    } catch (error) {
      // If error occurs (e.g., command not found or exits with non-zero)
      let errOutput = `❌ *ERROR*\n\n`;
      if (error.stdout?.trim()) errOutput += `*STDOUT:*\n${error.stdout.trim()}\n\n`;
      if (error.stderr?.trim()) errOutput += `*STDERR:*\n${error.stderr.trim()}\n\n`;
      errOutput += `*MESSAGE:*\n${error.message}`;

      if (errOutput.length > 40000) {
        errOutput = errOutput.substring(0, 40000) + '\n\n... (Output terpotong karena terlalu panjang!)';
      }

      if (msgId) {
        await new Promise(resolve => setTimeout(resolve, 1500));
        await conn.sendEdit(msg.from, msgId, errOutput.trim()).catch(() => conn.sendText(msg.from, errOutput.trim()));
      } else {
        await conn.sendText(msg.from, errOutput.trim());
      }
    }
  },
};
