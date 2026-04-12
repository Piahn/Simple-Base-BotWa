'use strict';

const util = require('util');
const { performance } = require('perf_hooks');

/**
 * EVALUATE JAVASCRIPT COMMAND
 * Alias: .ec
 */
module.exports = {
  name: 'evaluate',
  command: ['ec', 'eval'],
  category: 'owner',
  description: 'Eksekusi kode JavaScript (Owner Only)',
  isOwner: true, // STRICTLY OWNER ONLY
  isGroup: false,
  isRegistered: false,

  handler: async (msg, { conn, text, args, handler, pluginLoader, antiSpam, config, stores, plugins, prefix }) => {
    if (!text) {
      return conn.sendText(msg.from, '❌ Masukkan kode JavaScript yang ingin dieksekusi.');
    }

    try {
      const start = performance.now();

      // Inject useful variables into the eval context
      const _msg = msg;
      const _conn = conn;

      // Try to evaluate as an expression first (like a REPL)
      let result;
      try {
        result = await eval(`(async () => { return ${text} })()`);
      } catch (e) {
        // Fallback to evaluating as a statement
        result = await eval(`(async () => { ${text} })()`);
      }

      const end = performance.now();
      const executionTime = (end - start).toFixed(2);

      // Deep format the output
      if (typeof result !== 'string') {
        result = util.inspect(result, { depth: 2 });
      }

      const finalOutput = `${result}\n\n*Executed in:* ${executionTime} ms`;
      await conn.sendText(msg.from, finalOutput);

    } catch (error) {
      // Catch and format any errors
      let errStr = String(error);
      if (error instanceof Error) {
        errStr = error.stack || errStr;
      }
      await conn.sendText(msg.from, `❌ *ERROR*\n\n${errStr}`);
    }
  },
};