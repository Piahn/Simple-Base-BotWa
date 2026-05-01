'use strict';

// Bun reads .env automatically — no dotenv needed
const { Elysia } = require('elysia');
const { staticPlugin } = require('@elysiajs/static');
const { Chalk } = require('chalk');
const chalk = new Chalk;
const config = require('./config');
const WuzapiClient = require('./lib/connection');
const PluginLoader = require('./lib/pluginLoader');
const Handler = require('./lib/handler');
const AntiSpam = require('./lib/antiSpam');
const JadiBotManager = require('./lib/jadibot');
const MongoDatabase = require('./lib/database');
const GroupCache = require('./lib/groupCache');
const { serialize } = require('./lib/serialize');
const { stores, getStore } = require('./lib/store');

// ═══════════════════════════════════════════════════
//  SHIRUYIKINO WABOT — Main Entry Point (Elysia/Bun)
// ═══════════════════════════════════════════════════

// ─── Logging ──────────────────────────────────────

function log(tag, msg, color = 'white') {
  const ts = new Date().toLocaleString('id-ID');
  console.log(chalk[color](`[${ts}] [${tag}] ${msg}`));
}

// ─── Initialize Components ───────────────────────

async function initialize() {
  log('INIT', '═══════════════════════════════════════', 'cyan');
  log('INIT', `  ${config.bot.name} — WhatsApp Bot`, 'cyan');
  log('INIT', `  Prefix: ${config.bot.prefix}`, 'cyan');
  log('INIT', `  Runtime: Bun ${typeof Bun !== 'undefined' ? Bun.version : 'N/A'} + Elysia`, 'cyan');
  log('INIT', `  Instance: ${config.antispam.instanceId}`, 'cyan');
  log('INIT', '═══════════════════════════════════════', 'cyan');

  // 1. Wuzapi Client (main bot)
  const conn = new WuzapiClient({
    baseURL: config.wuzapi.url,
    token: config.wuzapi.token,
  });

  log('CONN', `Connecting to Wuzapi at ${config.wuzapi.url}...`, 'yellow');

  try {
    let status = await conn.getStatus();
    log('CONN', `Wuzapi status: ${JSON.stringify(status?.data || {})}`, 'green');

    // Auto-connect if needed
    if (status?.data && !status.data.connected) {
      log('CONN', 'Wuzapi is disconnected! Attempting to connect...', 'yellow');
      await conn.connect().catch(err => log('CONN', `Failed to connect: ${err.message}`, 'red'));

      status = await conn.getStatus().catch(() => null);
    }

    // Set bot's own phone/JID to enable reply Participant
    if (status?.data?.jid) {
      conn.phone = status.data.jid.split('@')[0];
    }

    // Auto-pair if not logged in
    if (status?.data && !status.data.loggedIn) {
      const owner = config.bot.botNumber[0]; // the first owner number
      if (owner) {
        log('CONN', `Bot is not logged into WhatsApp. Requesting pairing code for ${owner}...`, 'yellow');
        const pairRes = await conn.pairPhone(owner).catch(err => null);
        const code = pairRes?.data?.LinkingCode || pairRes?.data?.PairCode;
        if (code) {
          log('CONN', `==========================================`, 'magenta');
          log('CONN', `🔑 PAIRING CODE: ${code}`, 'magenta');
          log('CONN', `==========================================`, 'magenta');
        } else {
          log('CONN', `Failed to get pairing code, check Wuzapi logs.`, 'red');
        }
      } else {
        log('CONN', `Bot is not logged in! Please set BOT_NUMBER in .env to get a pairing code.`, 'red');
      }
    }
  } catch (err) {
    log('CONN', `Wuzapi not reachable: ${err.message}`, 'red');
    log('CONN', 'Bot will start anyway and retry when wuzapi is available.', 'yellow');
  }

  // 2. Plugin Loader
  const pluginLoader = new PluginLoader(config.paths.plugins);
  pluginLoader.loadPlugins();
  pluginLoader.watch(); // Hot-reload

  // 3. Anti-Spam
  const antiSpam = new AntiSpam({ ttlMs: config.antispam.ttlMs });
  log('ANTISPAM', `Multi-bot anti-spam enabled (Instance: ${config.antispam.instanceId})`, 'blue');

  // 4. Handler
  const handler = new Handler({
    pluginLoader,
    conn,
    antiSpam,
    store: stores,
  });

  // 5. MongoDB
  const mongoDB = new MongoDatabase({
    localUri: config.mongodb.localUri,
    cloudUri: config.mongodb.cloudUri,
    localDbName: config.mongodb.localDbName,
    cloudDbName: config.mongodb.cloudDbName,
  });
  await mongoDB.connect();
  global.mongoDB = mongoDB; // Helper methods (getGroup, getUser)

  // 5b. Group Metadata Cache (MongoDB-backed, zero RAM)
  let groupCache = null;
  if (mongoDB.localDb) {
    groupCache = new GroupCache(mongoDB.localDb, { ttlMs: 60 * 60 * 1000 }); // 1 hour TTL
    global.groupCache = groupCache;
  }

  // 6. JadiBot Manager
  const jadiBotMgr = new JadiBotManager();
  global.jadiBotManager = jadiBotMgr; // Make accessible to plugins
  await jadiBotMgr.init();

  // Add Parent (Bot Utama)
  global.parent = conn;

  // ═══════════════════════════════════════════════════
  //  ELYSIA HTTP SERVER (Bun-native)
  // ═══════════════════════════════════════════════════

  const app = new Elysia({
    serve: {
      maxRequestBodySize: 50 * 1024 * 1024, // 50 MB
    },
  });

  // Serve the public_tmp directory at /download
  app.use(staticPlugin({
    assets: './database/public_tmp',
    prefix: '/download'
  }));

  // ─── Webhook Endpoint ────────────────────────────

  /**
   * POST /webhook
   * Receives events from wuzapi.
   * Responds IMMEDIATELY with 200, processes in background.
   */

  app.post('/webhook', ({ body }) => {
    const raw = body;

    // Process in background (fire-and-forget)
    setImmediate(async () => {
      try {
        const events = Array.isArray(raw) ? raw : [raw];

        for (const event of events) {
          const msg = await serialize(event);

          if (msg.isMessage) {
            // Determine which connection (WuzapiClient) to use
            let dynamicConn = conn;
            let botId = config.antispam.instanceId || 'bot-main';

            if (msg.instanceName && msg.instanceName.startsWith('jadibot_')) {
              const phone = msg.instanceName.split('_')[1];
              botId = `jadibot_${phone}`;
              if (global.jadiBotManager) {
                const subClient = global.jadiBotManager.getClient(phone);
                if (subClient) {
                  dynamicConn = subClient;
                }
              }
            }

            // Auto-read: mark every incoming message as read (blue ticks)
            dynamicConn.markRead(msg).catch(() => { });

            // Handle through plugin system
            await handler.handle(msg, dynamicConn, botId).catch(err => {
              log('HANDLER', `Error: ${err.message}`, 'red');
            });
          } else if (msg.type === 'GroupInfo') {
            // ─── Group Join/Leave Events ──────────────
            const evt = msg.raw?.event || msg.raw || {};
            const groupJid = evt.JID || '';
            const action = msg.raw?.action || '';
            const joinList = evt.Join || [];
            const leaveList = evt.Leave || [];

            // Update group cache
            if (groupCache) {
              groupCache.onGroupInfoEvent(evt).catch(() => { });
            }

            // Process welcome/goodbye if MongoDB is available
            if (global.mongoDB && groupJid && (joinList.length > 0 || leaveList.length > 0)) {
              try {
                const groupData = await global.mongoDB.getGroup(groupJid);
                if (!groupData) continue;

                // Resolve group name for message templates
                let groupName = groupData.name || 'Grup';
                try {
                  const info = await conn.getGroupInfo(groupJid).catch(() => null);
                  if (info?.data?.Name) {
                    groupName = info.data.Name;
                    // Update stored group name
                    if (groupData.name !== groupName) {
                      global.mongoDB.updateGroup(groupJid, { name: groupName }).catch(() => { });
                    }
                  }
                } catch { }

                // ─── WELCOME (Join) ────────────────
                if (joinList.length > 0 && groupData.welcome) {
                  for (const memberLid of joinList) {
                    // memberLid = LID of the person who joined (e.g. "230713...@lid")
                    // NOT evt.SenderPN — that's the INVITER's phone, not the new member!
                    // WhatsApp supports mentioning by LID natively
                    const mention = memberLid;

                    const welcomeText = (groupData.welcomeMsg || 'Selamat datang @user di grup @group!')
                      .replace(/@user/g, `@${mention.split('@')[0]}`)
                      .replace(/@group/g, groupName);

                    await conn.sendText(groupJid, welcomeText, null, {
                      ContextInfo: { MentionedJid: [mention] },
                    }).catch(err => {
                      log('WELCOME', `Failed to send: ${err.message}`, 'red');
                    });
                  }
                }

                // ─── GOODBYE (Leave) ───────────────
                if (leaveList.length > 0 && groupData.left) {
                  for (const memberLid of leaveList) {
                    // For leave: evt.SenderPN IS the leaving person's phone
                    // But use the LID from leaveList for consistency (works for multi-leave)
                    const mention = memberLid;

                    const leaveText = (groupData.leaveMsg || 'Selamat tinggal @user, semoga tenang di sana!')
                      .replace(/@user/g, `@${mention.split('@')[0]}`)
                      .replace(/@group/g, groupName);

                    await conn.sendText(groupJid, leaveText, null, {
                      ContextInfo: { MentionedJid: [mention] },
                    }).catch(err => {
                      log('GOODBYE', `Failed to send: ${err.message}`, 'red');
                    });
                  }
                }
              } catch (err) {
                log('GROUP', `Welcome/Goodbye error: ${err.message}`, 'red');
              }
            }
          }
        }
      } catch (err) {
        log('WEBHOOK', `Error processing webhook: ${err.message}`, 'red');
      }
    });

    // Return immediately (Elysia auto-serializes to JSON + 200)
    return { status: 'ok' };
  });

  // ─── Health Check Endpoint ───────────────────────

  app.get('/health', () => {
    return {
      status: 'running',
      bot: config.bot.name,
      runtime: `Bun ${typeof Bun !== 'undefined' ? Bun.version : 'N/A'}`,
      instance: config.antispam.instanceId,
      uptime: process.uptime(),
      plugins: pluginLoader.plugins.length,
      jadibots: jadiBotMgr.bots.size,
    };
  });

  // ─── Reload Plugins Endpoint ─────────────────────

  app.post('/reload', () => {
    pluginLoader.reload();
    return {
      status: 'ok',
      plugins: pluginLoader.plugins.length,
    };
  });

  // ─── Info Endpoint ───────────────────────────────

  app.get('/', () => {
    return {
      name: config.bot.name,
      version: require('./package.json').version,
      status: 'online',
      runtime: 'Bun + Elysia',
      endpoints: {
        webhook: 'POST /webhook',
        health: 'GET /health',
        reload: 'POST /reload',
      },
    };
  });

  // ─── Start Server ───────────────────────────────

  app.listen({
    port: config.webhook.port,
    hostname: config.webhook.host,
  }, () => {
    log('SERVER', `Webhook server running on http://${config.webhook.host}:${config.webhook.port}`, 'green');
    log('SERVER', `Webhook URL: http://localhost:${config.webhook.port}/webhook`, 'green');
    log('SERVER', `Runtime: Bun ${typeof Bun !== 'undefined' ? Bun.version : 'N/A'} + Elysia`, 'green');
    log('SERVER', '', 'green');
    log('SERVER', 'Pastikan wuzapi dikonfigurasi untuk mengirim webhook ke URL di atas.', 'yellow');
  });

  // ─── Graceful Shutdown ──────────────────────────

  const shutdown = async (signal) => {
    log('SHUTDOWN', `${signal} received. Shutting down gracefully...`, 'yellow');

    antiSpam.destroy();
    await mongoDB.destroy();
    await jadiBotMgr.destroy();

    log('SHUTDOWN', 'Goodbye!', 'yellow');
    process.exit(0);
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));

  // Prevent crash on unhandled errors
  process.on('uncaughtException', (err) => {
    log('ERROR', `Uncaught Exception: ${err.message}`, 'red');
    console.error(err);
  });

  process.on('unhandledRejection', (reason) => {
    log('ERROR', `Unhandled Rejection: ${reason}`, 'red');
  });

  // Force garbage collection periodically if using Bun
  if (typeof Bun !== 'undefined') {
    setInterval(() => {
      Bun.gc(true);
    }, 10 * 60 * 1000); // Trigger GC every 10 minutes
    log('MEMORY', 'Bun Garbage Collection scheduled every 10 minutes', 'blue');
  }
} // <== End of initialize()

// ─── Start ────────────────────────────────────────

initialize().catch((err) => {
  console.error(chalk.red('[FATAL] Failed to initialize:'), err);
  process.exit(1);
});
