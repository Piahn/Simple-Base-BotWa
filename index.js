'use strict';

require('dotenv').config();
const express = require('express');
const chalk = require('chalk');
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
//  SHIRUYIKINO WABOT — Main Entry Point
// ═══════════════════════════════════════════════════

const app = express();
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ limit: '50mb', extended: true }));
app.use(express.text({ limit: '50mb', type: '*/*' })); // Catch-all for raw text just in case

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
    // if (status?.data && !status.data.loggedIn) {
    //   const owner = config.bot.owner[0]; // the first owner number
    //   if (owner) {
    //     log('CONN', `Bot is not logged into WhatsApp. Requesting pairing code for ${owner}...`, 'yellow');
    //     const pairRes = await conn.pairPhone(owner).catch(err => null);
    //     const code = pairRes?.data?.LinkingCode || pairRes?.data?.PairCode;
    //     if (code) {
    //       log('CONN', `==========================================`, 'magenta');
    //       log('CONN', `🔑 PAIRING CODE: ${code}`, 'magenta');
    //       log('CONN', `==========================================`, 'magenta');
    //     } else {
    //       log('CONN', `Failed to get pairing code, check Wuzapi logs.`, 'red');
    //     }
    //   } else {
    //     log('CONN', `Bot is not logged in! Please set OWNER_NUMBER in .env to get a pairing code.`, 'red');
    //   }
    // }
  } catch (err) {
    log('CONN', `Wuzapi not reachable: ${err.message}`, 'red');
    log('CONN', 'Bot will start anyway and retry when wuzapi is available.', 'yellow');
  }

  // 2. Plugin Loader
  const pluginLoader = new PluginLoader(config.paths.plugins);
  pluginLoader.loadPlugins();
  pluginLoader.watch(); // Hot-reload

  // 3. Anti-Spam
  const antiSpam = new AntiSpam();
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

  // ─── Webhook Endpoint ────────────────────────────

  /**
   * POST /webhook
   * Receives events from wuzapi.
   * Wuzapi sends: { jsonData: STRING, userID: STRING, instanceName: STRING }
   * where jsonData is a stringified JSON: { type: "Message", event: { ... } }
   */
  app.post('/webhook', async (req, res) => {
    try {
      const raw = req.body;

      // Debug: log raw webhook payload (disable in production)
      log('WEBHOOK', `Raw payload keys: ${Object.keys(raw).join(', ')}`, 'gray');

      // // Deep debug: dump jsonData structure
      // if (raw.jsonData) {
      //   try {
      //     const parsed = JSON.parse(raw.jsonData);
      //     log('DEBUG', `jsonData type: ${parsed.type}`, 'yellow');
      //     if (parsed.event) {
      //       const eventKeys = Object.keys(parsed.event);
      //       log('DEBUG', `event keys: ${eventKeys.join(', ')}`, 'yellow');
      //       if (parsed.event.Info) {
      //         log('DEBUG', `Info: ${JSON.stringify(parsed.event.Info).slice(0, 500)}`, 'yellow');
      //       }
      //       if (parsed.event.Message) {
      //         log('DEBUG', `Message keys: ${Object.keys(parsed.event.Message).join(', ')}`, 'yellow');
      //       }
      //     }
      //   } catch { }
      // }


      const events = Array.isArray(raw) ? raw : [raw];

      for (const event of events) {
        // Serialize the raw event
        const msg = serialize(event);

        // Debug: log parse result
        if (msg.isMessage) {
          log(
            'MSG',
            `${msg.isGroup ? '[GROUP]' : '[PRIVATE]'} ${msg.senderNumber} (reply→${msg.from}): ${msg.body?.slice(0, 80) || '<media>'}`,
            msg.isCommand ? 'magenta' : 'gray'
          );

          // Determine which connection (WuzapiClient) to use
          let dynamicConn = conn; // Default to main bot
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
          dynamicConn.markRead(msg).catch(() => {});

          // Handle through plugin system
          await handler.handle(msg, dynamicConn, botId).catch(err => {
            log('HANDLER', `Error: ${err.message}`, 'red');
          });
        } else {
          // Auto-update group cache when GroupInfo event arrives
          if (msg.type === 'GroupInfo' && groupCache) {
            groupCache.onGroupInfoEvent(msg.raw?.event || msg.raw).catch(() => {});
          }
          log('WEBHOOK', `Non-message event: type=${msg.type || 'unknown'}`, 'gray');
        }
      }

      res.status(200).json({ status: 'ok' });
    } catch (err) {
      log('WEBHOOK', `Error processing webhook: ${err.message}`, 'red');
      res.status(500).json({ status: 'error', message: err.message });
    }
  });

  // ─── Health Check Endpoint ───────────────────────

  app.get('/health', (req, res) => {
    res.json({
      status: 'running',
      bot: config.bot.name,
      instance: config.antispam.instanceId,
      uptime: process.uptime(),
      plugins: pluginLoader.plugins.length,
      jadibots: jadiBotMgr.bots.size,
    });
  });

  // ─── Reload Plugins Endpoint ─────────────────────

  app.post('/reload', (req, res) => {
    pluginLoader.reload();
    res.json({
      status: 'ok',
      plugins: pluginLoader.plugins.length,
    });
  });

  // ─── Info Endpoint ───────────────────────────────

  app.get('/', (req, res) => {
    res.json({
      name: config.bot.name,
      version: require('./package.json').version,
      status: 'online',
      endpoints: {
        webhook: 'POST /webhook',
        health: 'GET /health',
        reload: 'POST /reload',
      },
    });
  });

  // ─── Start Webhook Server ───────────────────────

  app.listen(config.webhook.port, config.webhook.host, () => {
    log('SERVER', `Webhook server running on http://${config.webhook.host}:${config.webhook.port}`, 'green');
    log('SERVER', `Webhook URL: http://localhost:${config.webhook.port}/webhook`, 'green');
    log('SERVER', '', 'green');
    log('SERVER', 'Pastikan wuzapi dikonfigurasi untuk mengirim webhook ke URL di atas.', 'yellow');
    log('SERVER', `Contoh: curl -X POST http://localhost:${config.wuzapi.url.split(':').pop()}/webhook -d '{"WebhookURL":"http://localhost:${config.webhook.port}/webhook"}'`, 'yellow');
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
}

// ─── Start ────────────────────────────────────────

initialize().catch((err) => {
  console.error(chalk.red('[FATAL] Failed to initialize:'), err);
  process.exit(1);
});
