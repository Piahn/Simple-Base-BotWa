'use strict';

const fs = require('fs');
const path = require('path');

class Store {
  /**
   * Simple JSON file-based key-value store.
   * @param {string} filePath - Path to the JSON file
   */
  constructor(filePath) {
    this.filePath = filePath;
    this._data = {};
    this._load();
  }

  _load() {
    try {
      const dir = path.dirname(this.filePath);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

      if (fs.existsSync(this.filePath)) {
        const raw = fs.readFileSync(this.filePath, 'utf-8');
        this._data = JSON.parse(raw);
      } else {
        this._data = {};
        this._save();
      }
    } catch {
      this._data = {};
    }
  }

  _save() {
    try {
      const dir = path.dirname(this.filePath);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(this.filePath, JSON.stringify(this._data, null, 2), 'utf-8');
    } catch (err) {
      console.error(`[Store] Failed to save ${this.filePath}:`, err.message);
    }
  }

  get(key) {
    return this._data[key] ?? null;
  }

  set(key, value) {
    this._data[key] = value;
    this._save();
    return this;
  }

  delete(key) {
    delete this._data[key];
    this._save();
    return this;
  }

  has(key) {
    return key in this._data;
  }

  list() {
    return { ...this._data };
  }

  keys() {
    return Object.keys(this._data);
  }

  clear() {
    this._data = {};
    this._save();
    return this;
  }

  size() {
    return Object.keys(this._data).length;
  }
}

// ─── Pre-configured stores ───────────────────────────

const dbDir = path.resolve('./database');

const stores = {
  users: new Store(path.join(dbDir, 'users.json')),
  settings: new Store(path.join(dbDir, 'settings.json')),
};

/**
 * Get or create a store by name
 * @param {string} name
 * @returns {Store}
 */
function getStore(name) {
  if (!stores[name]) {
    stores[name] = new Store(path.join(dbDir, `${name}.json`));
  }
  return stores[name];
}

module.exports = { Store, stores, getStore };
