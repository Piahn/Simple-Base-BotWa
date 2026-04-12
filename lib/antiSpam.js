'use strict';

/**
 * Anti-Spam Multi-Bot system (In-Memory).
 *
 * When multiple bot instances run in the same group, only ONE should respond
 * to each message. Uses pure in-memory Map for maximum speed (~1μs per claim).
 *
 * For single-process setups: in-memory is optimal.
 * For multi-machine setups: replace with Redis.
 */
class AntiSpam {
  constructor({ ttlMs = 5000 } = {}) {
    this.ttlMs = ttlMs;
    this._cache = new Map(); // messageId → { owner, ts }

    // Periodically clean expired entries (every 10s)
    this._cleanupInterval = setInterval(() => this._cleanup(), 10000);
  }

  /**
   * Try to claim a message so this bot instance can respond.
   * Returns true if this bot successfully claimed it (should respond).
   * Returns false if another bot already claimed it (should skip).
   *
   * @param {string} messageId
   * @param {string} botId
   * @returns {boolean}
   */
  claim(messageId, botId) {
    if (!messageId) return true;

    const cached = this._cache.get(messageId);
    if (cached) {
      // Check if expired
      if (Date.now() - cached.ts > this.ttlMs) {
        // Reclaim expired entry
        this._cache.set(messageId, { owner: botId, ts: Date.now() });
        return true;
      }
      return cached.owner === botId;
    }

    // First claim
    this._cache.set(messageId, { owner: botId, ts: Date.now() });
    return true;
  }

  /**
   * Remove expired entries to prevent memory leak.
   */
  _cleanup() {
    const now = Date.now();
    for (const [key, val] of this._cache) {
      if (now - val.ts > this.ttlMs) {
        this._cache.delete(key);
      }
    }
  }

  /**
   * Stop the cleanup interval.
   */
  destroy() {
    if (this._cleanupInterval) {
      clearInterval(this._cleanupInterval);
      this._cleanupInterval = null;
    }
    this._cache.clear();
  }
}

module.exports = AntiSpam;
