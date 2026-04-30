'use strict';

const { Chalk } = require('chalk');
const chalk = new Chalk;

/**
 * GroupCache — MongoDB-backed group metadata cache.
 *
 * Stores group metadata in `groups_cache` collection (MongoDB local).
 * Fetches from WhatsApp API only on cache MISS, then stores the result.
 * Updates automatically when GroupInfo webhook events arrive.
 *
 * RAM usage: ZERO in-memory caching. All data lives in MongoDB.
 * This means it scales to thousands of groups without RAM growth.
 *
 * Usage:
 *   const meta = await groupCache.get('120363...@g.us', conn);
 *   const participants = await groupCache.getParticipants('120363...@g.us', conn);
 *   await groupCache.invalidate('120363...@g.us');  // force re-fetch on next get
 */
class GroupCache {
  /**
   * @param {import('mongodb').Db} db - MongoDB local database
   * @param {object} [opts]
   * @param {number} [opts.ttlMs=3600000] - Cache TTL (default 1 hour)
   * @param {string} [opts.collection='groups_cache'] - Collection name
   */
  constructor(db, opts = {}) {
    this.db = db;
    this.ttlMs = opts.ttlMs || 60 * 60 * 1000; // 1 hour
    this.colName = opts.collection || 'groups_cache';
    this.col = db.collection(this.colName);

    // Create index on jid for fast lookups (run once, idempotent)
    this.col.createIndex({ jid: 1 }, { unique: true }).catch(() => {});
    this.col.createIndex({ cachedAt: 1 }, { expireAfterSeconds: Math.floor(this.ttlMs / 1000) }).catch(() => {});

    // Add indexes for name and participantCount for fast queries/sorting
    this.col.createIndex({ name: 1 }).catch(() => {});
    this.col.createIndex({ participantCount: -1 }).catch(() => {});

    console.log(chalk.green(`[GroupCache] Initialized → collection: ${this.colName}, TTL: ${this.ttlMs / 1000}s`));
  }

  /**
   * Get group metadata (from cache or fetch from WhatsApp).
   * @param {string} jid - Group JID (e.g. 120363...@g.us)
   * @param {import('./connection')} conn - WuzapiClient to fetch if cache miss
   * @returns {object|null} Group metadata
   */
  async get(jid, conn) {
    if (!jid || !jid.endsWith('@g.us')) return null;

    // 1. Try cache first
    const cached = await this.col.findOne({ jid });
    if (cached && (Date.now() - cached.cachedAt.getTime()) < this.ttlMs) {
      return cached.metadata;
    }

    // 2. Cache miss or expired — fetch from WhatsApp via Wuzapi
    try {
      const res = await conn.getGroupInfo(jid);
      const metadata = res?.data || res;

      if (metadata) {
        const name = metadata.Name || metadata.GroupName || metadata.Subject || 'Unknown Group';
        const participantCount = Array.isArray(metadata.Participants) ? metadata.Participants.length : 0;

        await this.col.updateOne(
          { jid },
          {
            $set: {
              jid,
              name,
              participantCount,
              metadata,
              cachedAt: new Date(),
            }
          },
          { upsert: true }
        );
        return metadata;
      }
    } catch (err) {
      console.log(chalk.yellow(`[GroupCache] Failed to fetch ${jid}: ${err.message}`));
      // Return stale cache if available
      if (cached) return cached.metadata;
    }

    return null;
  }

  /**
   * Get group participants (convenience method).
   * @param {string} jid
   * @param {import('./connection')} conn
   * @returns {Array} Participants list
   */
  async getParticipants(jid, conn) {
    const meta = await this.get(jid, conn);
    return meta?.Participants || [];
  }

  /**
   * Check if a user is admin in a group (from cache).
   * @param {string} groupJid
   * @param {string} userJid
   * @param {string|null} userLid
   * @param {import('./connection')} conn
   * @returns {boolean}
   */
  async isAdmin(groupJid, userJid, userLid = null, conn = null) {
    const participants = await this.getParticipants(groupJid, conn);
    const targets = [userJid, userLid].filter(Boolean);

    const user = participants.find(p => {
      // Gather all potential IDs (Wuzapi string / Baileys Object / PhoneNumber / LID)
      const rawJid = typeof p.JID === 'string' ? p.JID : (p.JID?.User ? `${p.JID.User}@${p.JID.Server}` : null);
      const pIds = [rawJid, p.PhoneNumber, p.LID].filter(Boolean);

      // Check if any sanitized participant ID belongs to our user
      return pIds.some(id => targets.includes(id.replace(/:\d+@/, '@')));
    });

    return user?.IsAdmin || user?.IsSuperAdmin || false;
  }

  /**
   * Update cache when a GroupInfo webhook event is received.
   * Called from index.js when type === 'GroupInfo'.
   * @param {object} eventData - The raw GroupInfo event data
   */
  async onGroupInfoEvent(eventData) {
    if (!eventData?.JID) return;

    const jid = typeof eventData.JID === 'string'
      ? eventData.JID
      : `${eventData.JID.User}@${eventData.JID.Server}`;

    if (!jid.endsWith('@g.us')) return;

    // Invalidate cache — next .get() will re-fetch fresh data
    await this.invalidate(jid);
    console.log(chalk.cyan(`[GroupCache] Invalidated: ${jid} (group info changed)`));
  }

  /**
   * Invalidate (delete) cached data for a group.
   * Forces a fresh fetch on the next get() call.
   * @param {string} jid
   */
  async invalidate(jid) {
    await this.col.deleteOne({ jid });
  }

  /**
   * Invalidate all cached groups.
   */
  async invalidateAll() {
    await this.col.deleteMany({});
    console.log(chalk.yellow(`[GroupCache] All cache cleared`));
  }

  /**
   * Get cache stats.
   * @returns {object} { total, expired }
   */
  async stats() {
    const total = await this.col.countDocuments();
    const fresh = await this.col.countDocuments({
      cachedAt: { $gt: new Date(Date.now() - this.ttlMs) }
    });
    return { total, fresh, expired: total - fresh };
  }
}

module.exports = GroupCache;
