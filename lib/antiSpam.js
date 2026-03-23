'use strict';

const fs = require('fs');
const path = require('path');
const config = require('../config');

/**
 * Anti-Spam Multi-Bot system.
 * 
 * When multiple bot instances run in the same group, only ONE should respond
 * to each message. This uses a file-based lock mechanism (shared filesystem)
 * so that the first bot to "claim" a message ID wins.
 * 
 * For single-machine setups: uses filesystem-based locks.
 * For multi-machine setups: use a shared volume or replace with Redis.
 */
class AntiSpam {
  constructor() {
    this.lockDir = path.resolve(config.antispam.lockDir);
    this.ttlMs = config.antispam.ttlMs;

    // In-memory fast cache to avoid excessive fs reads
    this._cache = new Map();

    // Ensure lock directory exists
    if (!fs.existsSync(this.lockDir)) {
      fs.mkdirSync(this.lockDir, { recursive: true });
    }

    // Periodically clean expired lock files
    this._cleanupInterval = setInterval(() => this._cleanup(), this.ttlMs * 2);
  }

  /**
   * Try to claim a message so this bot instance can respond.
   * Returns true if this bot successfully claimed it (should respond).
   * Returns false if another bot already claimed it (should skip).
   *
   * @param {string} messageId - Unique message ID
   * @param {string} botId - The ID of the bot trying to claim the message
   * @returns {boolean}
   */
  claim(messageId, botId) {
    if (!messageId) return true; // No ID = always respond

    // Fast in-memory check
    const cached = this._cache.get(messageId);
    if (cached) {
      return cached.owner === botId;
    }

    const lockFile = path.join(this.lockDir, `${this._sanitize(messageId)}.lock`);

    try {
      // Atomic file creation: wx flag = fail if file exists
      fs.writeFileSync(lockFile, JSON.stringify({
        owner: botId,
        ts: Date.now(),
        msgId: messageId,
      }), { flag: 'wx' });

      // Successfully created = we claimed it
      this._cache.set(messageId, { owner: botId, ts: Date.now() });
      return true;
    } catch (err) {
      if (err.code === 'EEXIST') {
        // File already exists — another bot claimed it first
        try {
          const data = JSON.parse(fs.readFileSync(lockFile, 'utf-8'));

          // Check if the lock is expired
          if (Date.now() - data.ts > this.ttlMs) {
            // Expired lock — reclaim
            fs.writeFileSync(lockFile, JSON.stringify({
              owner: botId,
              ts: Date.now(),
              msgId: messageId,
            }));
            this._cache.set(messageId, { owner: botId, ts: Date.now() });
            return true;
          }

          // Valid lock by another bot
          this._cache.set(messageId, { owner: data.owner, ts: data.ts });
          return data.owner === botId;
        } catch {
          return false;
        }
      }
      // Other error — allow response to avoid blocking
      return true;
    }
  }

  /**
   * Remove expired lock files and cache entries.
   */
  _cleanup() {
    const now = Date.now();

    // Clean memory cache
    for (const [key, val] of this._cache) {
      if (now - val.ts > this.ttlMs) {
        this._cache.delete(key);
      }
    }

    // Clean filesystem locks
    try {
      const files = fs.readdirSync(this.lockDir);
      for (const file of files) {
        if (!file.endsWith('.lock')) continue;
        const lockPath = path.join(this.lockDir, file);
        try {
          const data = JSON.parse(fs.readFileSync(lockPath, 'utf-8'));
          if (now - data.ts > this.ttlMs) {
            fs.unlinkSync(lockPath);
          }
        } catch {
          // Corrupted file — remove
          try { fs.unlinkSync(lockPath); } catch {}
        }
      }
    } catch {}
  }

  /**
   * Sanitize message ID for use as filename.
   */
  _sanitize(str) {
    return str.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 100);
  }

  /**
   * Stop the cleanup interval.
   */
  destroy() {
    if (this._cleanupInterval) {
      clearInterval(this._cleanupInterval);
      this._cleanupInterval = null;
    }
  }
}

module.exports = AntiSpam;
