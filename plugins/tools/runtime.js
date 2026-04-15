'use strict';

module.exports = {
  name: 'runtime',
  command: ['runtime', 'uptime'],
  category: 'tools',
  description: 'Lihat berapa lama bot sudah berjalan',
  isOwner: false,
  isGroup: false,
  isRegistered: false,

  handler: async (msg, { conn }) => {
    const uptime = process.uptime();

    const days = Math.floor(uptime / 86400);
    const hours = Math.floor((uptime % 86400) / 3600);
    const minutes = Math.floor((uptime % 3600) / 60);
    const seconds = Math.floor(uptime % 60);

    const memUsage = process.memoryUsage();
    const rss = (memUsage.rss / 1024 / 1024).toFixed(2);
    const heapUsed = (memUsage.heapUsed / 1024 / 1024).toFixed(2);
    const heapTotal = (memUsage.heapTotal / 1024 / 1024).toFixed(2);

    // Detect Runtime
    const isBun = typeof process.isBun !== 'undefined';
    const runtimeName = isBun ? 'Bun' : 'Node';
    const runtimeVersion = isBun ? `v${process.versions.bun}` : process.version;

    const text = `⏰ *Runtime Bot*

⏱️ Uptime: *${days}d ${hours}h ${minutes}m ${seconds}s*

💾 *Memory Usage:*
├ RSS: ${rss} MB
├ Heap Used: ${heapUsed} MB
└ Heap Total: ${heapTotal} MB

📌 ${runtimeName}: *${runtimeVersion}*
📌 Platform: ${process.platform}
📌 PID: ${process.pid}`;

    await conn.sendText(msg.from, text);
  },
};
