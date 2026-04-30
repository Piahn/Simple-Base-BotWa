'use strict';

const { MongoClient } = require('mongodb');
const { Chalk } = require('chalk');
const chalk = new Chalk;


/**
 * MongoDB Database Manager
 * 
 * Two separate connections:
 * 1. LOCAL  → System data (groups metadata, server config, etc.)
 * 2. CLOUD  → User data (user profiles, stats, etc.)
 *
 * Accessible via:
 *   global.Mongo_System  → local server collections
 *   global.Mongo_Schema  → cloud user collections
 */

class MongoDatabase {
  constructor({ localUri, cloudUri, localDbName = 'mywhatsappbot', cloudDbName = 'botwhatsapp' }) {
    this.localUri = localUri;
    this.cloudUri = cloudUri;
    this.localDbName = localDbName;
    this.cloudDbName = cloudDbName;

    this.localClient = null;
    this.cloudClient = null;
    this.localDb = null;
    this.cloudDb = null;
  }

  async connect() {
    // ─── LOCAL (System) ───────────────────────────
    if (this.localUri) {
      try {
        this.localClient = new MongoClient(this.localUri);
        await this.localClient.connect();
        this.localDb = this.localClient.db(this.localDbName);
        console.log(chalk.green(`[MongoDB] ✓ Local connected → ${this.localDbName}`));
      } catch (err) {
        console.log(chalk.red(`[MongoDB] ✗ Local connection failed: ${err.message}`));
      }
    }

    // ─── CLOUD (Users) ────────────────────────────
    if (this.cloudUri) {
      try {
        this.cloudClient = new MongoClient(this.cloudUri);
        await this.cloudClient.connect();
        this.cloudDb = this.cloudClient.db(this.cloudDbName);
        console.log(chalk.green(`[MongoDB] ✓ Cloud connected → ${this.cloudDbName}`));
      } catch (err) {
        console.log(chalk.red(`[MongoDB] ✗ Cloud connection failed: ${err.message}`));
      }
    }

    // ─── Build global accessors ───────────────────
    this._buildSystemAccessor();
    this._buildSchemaAccessor();

    // ─── Create indexes for performance ──────────
    await this._ensureIndexes();

    // ─── Registration status cache (TTL 5 min) ──
    // Only caches boolean (registered or not), NOT full user docs
    // Full docs are always fetched fresh (RPG data changes frequently)
    this._userRegCache = new Map();   // jid → { isReg, expiresAt }
    this._USER_CACHE_TTL = 300000;    // 5 minutes

    return this;
  }

  /**
   * global.Mongo_System — System/WhatsApp metadata (local server)
   * 
   * Usage from .ec:
   *   await Mongo_System.groups.find({ jid: '120363...' })
   *   await Mongo_System.groups.findOne({ jid: msg.from })
   *   await Mongo_System.groups.updateOne({ jid: msg.from }, { $set: { welcome: true } }, { upsert: true })
   */
  _buildSystemAccessor() {
    const db = this.localDb;
    if (!db) {
      global.Mongo_System = null;
      return;
    }

    const handler = {
      get(_, collectionName) {
        // Special methods
        if (collectionName === '_db') return db;
        if (collectionName === '_client') return this.localClient;
        if (collectionName === 'listCollections') return () => db.listCollections().toArray();
        // Return collection directly
        return db.collection(collectionName);
      }
    };

    global.Mongo_System = new Proxy({}, handler);
  }

  /**
   * global.Mongo_Schema — User data (cloud)
   * 
   * Usage from .ec:
   *   await Mongo_Schema.users.findOne({ jid: msg.sender })
   *   await Mongo_Schema.users.updateOne({ jid: msg.sender }, { $set: { name: 'test' } }, { upsert: true })
   *   await Mongo_Schema.users.find({}).toArray()
   */
  _buildSchemaAccessor() {
    const db = this.cloudDb;
    if (!db) {
      global.Mongo_Schema = null;
      return;
    }

    const handler = {
      get(_, collectionName) {
        if (collectionName === '_db') return db;
        if (collectionName === '_client') return this.cloudClient;
        if (collectionName === 'listCollections') return () => db.listCollections().toArray();
        return db.collection(collectionName);
      }
    };

    global.Mongo_Schema = new Proxy({}, handler);
  }

  /**
   * Create indexes for fast lookups.
   */
  async _ensureIndexes() {
    try {
      if (this.cloudDb) {
        const users = this.cloudDb.collection('users');
        await users.createIndex({ jid: 1 }, { unique: true, background: true }).catch(() => { });
        await users.createIndex({ lid: 1 }, { sparse: true, background: true }).catch(() => { });
        await users.createIndex({ uid: 1 }, { unique: true, background: true }).catch(() => { });
        console.log(chalk.green('[MongoDB] ✓ Cloud indexes ensured (jid, lid, uid)'));
      }
      if (this.localDb) {
        const groups = this.localDb.collection('groups');
        await groups.createIndex({ jid: 1 }, { unique: true, background: true }).catch(() => { });
        console.log(chalk.green('[MongoDB] ✓ Local indexes ensured (groups.jid)'));
      }
    } catch (err) {
      console.log(chalk.yellow(`[MongoDB] Index creation warning: ${err.message}`));
    }
  }

  /**
   * Helper: Get or create a group document
   */
  async getGroup(jid) {
    if (!this.localDb) return null;

    // Check in-memory LRU cache
    if (this._groupDocCache && this._groupDocCache.has(jid)) {
      const doc = this._groupDocCache.get(jid);
      // Move to end (most recently used)
      this._groupDocCache.delete(jid);
      this._groupDocCache.set(jid, doc);
      return doc;
    }

    const col = this.localDb.collection('groups');
    let doc = await col.findOne({ jid });
    if (!doc) {
      doc = {
        jid,
        prefix: null, // Custom prefix
        antilink: false,
        antitoxic: false,
        welcome: false,
        left: false,
        nsfw: false,
        mute: false,
        announce: false,
        restrict: false,
        name: '',
        welcomeMsg: 'Selamat datang @user di grup @group!',
        leaveMsg: 'Selamat tinggal @user, semoga tenang di sana!',
        createdAt: new Date(),
      };
      await col.insertOne(doc);
    }

    if (!this._groupDocCache) this._groupDocCache = new Map();
    this._groupDocCache.set(jid, doc);
    
    // Limit cache size to 100 items to prevent memory leaks
    if (this._groupDocCache.size > 100) {
      this._groupDocCache.delete(this._groupDocCache.keys().next().value);
    }

    return doc;
  }

  /**
   * Helper: Update group document and sync cache
   */
  async updateGroup(jid, updateData) {
    if (!this.localDb) return;
    const col = this.localDb.collection('groups');
    await col.updateOne({ jid }, { $set: updateData }, { upsert: true });

    if (this._groupDocCache && this._groupDocCache.has(jid)) {
      const doc = this._groupDocCache.get(jid);
      Object.assign(doc, updateData);
    }
  }

  /**
   * Helper: Get internal counter for user UID
   */
  async _getNextUserUid() {
    if (!this.cloudDb) return 'A0000000';
    const counters = this.cloudDb.collection('counters');
    try {
      const result = await counters.findOneAndUpdate(
        { _id: 'userid' },
        { $inc: { seq: 1 } },
        { returnDocument: 'after', upsert: true }
      );
      const doc = result?.value || result;
      const seq = doc?.seq || 0;
      return 'A' + String(seq).padStart(7, '0');
    } catch (e) {
      console.error(chalk.red(`[MongoDB] UID Generation Error: ${e.message}`));
      return 'A' + String(Date.now()).slice(-7);
    }
  }

  /**
   * Helper: Get user document (returns null if not registered)
   * @param {string} jid
   * @param {string|null} [lid=null]
   */
  async getUser(jid, lid = null) {
    if (!this.cloudDb) return null;

    // Always fetch fresh from DB (RPG data changes frequently)
    // Indexes on 'jid' ensure this is fast (~1-2ms)
    const col = this.cloudDb.collection('users');
    let doc = await col.findOne({ jid });
    if (!doc) return null;

    // Auto-update LID if now known
    if (lid) {
      const cleanLid = lid.replace(/:\d+@/, '@');
      if (!doc.lid || doc.lid !== cleanLid) {
        await col.updateOne({ jid }, { $set: { lid: cleanLid } });
        doc.lid = cleanLid;
      }
    }

    return doc;
  }

  /**
   * Helper: Fast boolean check with caching to avoid Cloud DB hits on every command
   * @param {string} jid
   * @returns {boolean}
   */
  async checkUserStatus(jid) {
    // Check TTL cache first
    const cached = this._userRegCache?.get(jid);
    if (cached && Date.now() < cached.expiresAt) {
      return cached.isReg;
    }

    const doc = await this.getUser(jid);
    const isReg = !!doc;
    this._userRegCache?.set(jid, { isReg, expiresAt: Date.now() + this._USER_CACHE_TTL });

    // Limit to 500
    if (this._userRegCache?.size > 500) {
      this._userRegCache.delete(this._userRegCache.keys().next().value);
    }

    return isReg;
  }

  /**
   * Register a new user
   * @param {string} jid
   * @param {'basic'|'rpg'} type
   * @param {object} [opts]
   */
  async registerUser(jid, type = 'basic', opts = {}) {
    if (!this.cloudDb) return null;
    const col = this.cloudDb.collection('users');
    const existing = await col.findOne({ jid });
    if (existing) return existing;

    const uid = await this._getNextUserUid();
    const cleanLid = opts.lid ? opts.lid.replace(/:\d+@/, '@') : '';

    const doc = {
      uid, jid,
      lid: cleanLid,
      type,
      profile: {
        name: opts.name || '',
        gender: 'Ketik .set_gender',
        bio: 'Ketik .set_bio',
        gmail: '',
        ...(type === 'rpg' ? { title: 'Petualang', karma: 0, } : {}),
        picture: {
          profile: "https://telegra.ph/file/6644600888970444854.jpg",
          ...(type === 'rpg' ? {
            bgImage: "set .set_bgimage",
          } : {})
        }
      },
      premium: {
        status: 0,
        active: false,
        limit: 20,
        lenaCredit: 0,
        expiredAt: null,
      },
      afk: {
        reason: '',
        time: -1,
      },
      banned: {
        time: -1,
        reason: '',
        command: [],
      },
      ...(type === 'rpg' ? {
        economy: { money: 0, moneyharam: 0, bank: 0 },
        stats: { level: 1, exp: 0, hp: 50, atk: 1, def: 3, speed: 1, agility: 5, stamina: 100 },
        booster: {
          doubleexp: { time: 0, active: false },
          booststats: { time: 0, active: false },
          booststamina: { time: 0, active: false },
          boostmana: { time: 0, active: false }
        },
        rumah: {
          wilayah: "Desa Pemula",
          tipe: "Gubuk",
          nomor: 0,
          harga: 0,
          // familiar: {
          //   jenis: null,
          //   nama: "",
          //   level: 1,
          //   exp: 0,
          //   skillAktif: null,
          //   makananBosan: 0
          // }
        },
        roleplay: {
          mantan: [],
          psa: {
            isPsa: false,
            nikah: false,
            name: "",
            uid: 0,
            url: "",
            image: "",
            umur: -1,
            uang: 0,
            lapar: 0,
            gen: "",
            hamil: -1,
            hubungan: 0,
            anak: [],
          },
        },
        inventory: {},
        equipment: {
          weaponR: null,
          armor: null,
          accessory: null
        },
        cooldowns: {
          adventure: 0, daily: 0, dungeon: 0, psaact: -1, psara: -1, psapp: -1,
        },
      } : {}),
      lastSeen: new Date(),
      registeredAt: new Date(),
    };

    await col.insertOne(doc);

    // Invalidate registration cache immediately (write-through)
    this._userRegCache?.set(jid, { isReg: true, expiresAt: Date.now() + this._USER_CACHE_TTL });

    return doc;
  }

  /**
   * Unregister (delete) a user and decrement the UID counter
   * @param {string} jid
   * @returns {object|null} - The deleted document, or null
   */
  async unregisterUser(jid) {
    if (!this.cloudDb) return null;
    const col = this.cloudDb.collection('users');
    const doc = await col.findOne({ jid });
    if (!doc) return null;

    await col.deleteOne({ jid });

    // Invalidate registration cache immediately (write-through)
    this._userRegCache?.set(jid, { isReg: false, expiresAt: Date.now() + this._USER_CACHE_TTL });

    // Decrement counter so seq stays in sync
    const counters = this.cloudDb.collection('counters');
    await counters.updateOne(
      { _id: 'userid', seq: { $gt: 0 } },
      { $inc: { seq: -1 } }
    ).catch(() => { });

    return doc;
  }

  /**
   * Gracefully close connections
   */
  async destroy() {
    if (this.localClient) {
      await this.localClient.close().catch(() => { });
      console.log(chalk.yellow('[MongoDB] Local connection closed'));
    }
    if (this.cloudClient) {
      await this.cloudClient.close().catch(() => { });
      console.log(chalk.yellow('[MongoDB] Cloud connection closed'));
    }
  }
}

module.exports = MongoDatabase;
