'use strict';

// Bun loads .env automatically — no dotenv needed

const config = {
  // Wuzapi — Multi-Instance Servers
  wuzapi: {
    // Backward-compatible: main bot always uses server[0]
    get url() { return this.servers[0].url; },
    get token() { return this.servers[0].token; },
    adminToken: process.env.WUZAPI_ADMIN_TOKEN || '',
    servers: (process.env.WUZAPI_SERVERS || `${process.env.WUZAPI_URL || 'http://localhost:8080'}|${process.env.WUZAPI_TOKEN || ''}`).split(',').map((entry, i) => {
      const [url, token] = entry.trim().split('|');
      return {
        id: `server-${i + 1}`,
        name: `Server ${i + 1}`,
        url: url.trim(),
        token: token?.trim() || '',
        maxSlots: parseInt(process.env.WUZAPI_SLOTS_PER_SERVER || '10', 10),
      };
    }),
  },

  // Webhook server
  webhook: {
    host: process.env.WEBHOOK_HOST || '0.0.0.0',
    port: parseInt(process.env.WEBHOOK_PORT, 10) || 3000,
  },

  // Bot settings
  bot: {
    name: process.env.BOT_NAME || 'LeenaTsukishiroBot',
    prefix: process.env.BOT_PREFIX || '.',
    owner: (process.env.OWNER_NUMBER || '').split(',').map(n => n.trim().replace(/[^0-9]/g, '')).filter(Boolean),
    botNumber: (process.env.BOT_NUMBER || '').split(',').map(n => n.trim().replace(/[^0-9]/g, '')).filter(Boolean),
  },

  // Anti-spam multi-bot + command cooldown
  antispam: {
    lockDir: process.env.ANTISPAM_LOCK_DIR || './database/antispam',
    ttlMs: parseInt(process.env.ANTISPAM_TTL_MS, 10) || 5000,
    instanceId: process.env.BOT_INSTANCE_ID || `bot-${Date.now()}`,
    // Per-sender command cooldown
    cooldownWindowMs: parseInt(process.env.COOLDOWN_WINDOW_MS, 10) || 450,     // Time window (450ms)
    cooldownMaxCmds: parseInt(process.env.COOLDOWN_MAX_CMDS, 10) || 2,          // Max commands per window
    sameCmdCooldownMs: parseInt(process.env.SAME_CMD_COOLDOWN_MS, 10) || 3000,  // Same command cooldown (3s)
  },

  // JadiBot
  jadibot: {
    maxBot: parseInt(process.env.JADIBOT_MAX || '20', 10), // Total across all servers
    version: process.env.JADIBOT_VERSION || '1.0.0',
  },

  // MongoDB
  mongodb: {
    localUri: process.env.MONGO_LOCAL_URI || '',
    localDbName: process.env.MONGO_LOCAL_DB || 'mywhatsappbot',
    cloudUri: process.env.MONGO_CLOUD_URI || '',
    cloudDbName: process.env.MONGO_CLOUD_DB || 'botwhatsapp',
  },

  // Paths
  paths: {
    plugins: './plugins',
    database: './database',
    jadibot: './database/jadibot',
  },
};

module.exports = config;
