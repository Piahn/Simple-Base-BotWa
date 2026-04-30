'use strict';

const fs = require('fs');
const path = require('path');
const { Chalk } = require('chalk');
const chalk = new Chalk;

/**
 * Plugin Loader — loads all .js plugin files from a directory recursively.
 * No switch/case needed: each plugin self-declares its commands.
 *
 * Plugin format:
 * module.exports = {
 *   name: 'ping',
 *   command: ['ping', 'p'],       // Array or string
 *   category: 'tools',
 *   description: 'Check bot response',
 *   isOwner: false,               // Only owner can use
 *   isGroup: false,               // Only works in group
 *   isPrivate: false,             // Only works in private
 *   isAdmin: false,               // Only group admin can use
 *   isBotAdmin: false,            // Bot must be admin
 *   wait: false,                  // Show "processing..." before execute
 *   handler: async (msg, { conn, store, plugins }) => { ... }
 * }
 */

class PluginLoader {
  constructor(pluginsDir) {
    this.pluginsDir = path.resolve(pluginsDir);
    this.plugins = [];
    this._watchDebounce = null;
  }

  /**
   * Load all plugins from the plugins directory.
   * @returns {Array} loaded plugins
   */
  loadPlugins() {
    this.plugins = [];

    if (!fs.existsSync(this.pluginsDir)) {
      fs.mkdirSync(this.pluginsDir, { recursive: true });
      console.log(chalk.yellow(`[PluginLoader] Created plugins directory: ${this.pluginsDir}`));
      return this.plugins;
    }

    const files = this._scanDir(this.pluginsDir);

    for (const file of files) {
      try {
        // Clear require cache for hot reload
        delete require.cache[require.resolve(file)];
        const plugin = require(file);

        // Validate plugin structure
        if (!plugin || !plugin.handler || typeof plugin.handler !== 'function') {
          console.log(chalk.red(`[PluginLoader] Skip ${path.basename(file)}: missing handler function`));
          continue;
        }

        if (!plugin.command) {
          console.log(chalk.red(`[PluginLoader] Skip ${path.basename(file)}: missing command`));
          continue;
        }

        // Normalize command to array
        const commands = Array.isArray(plugin.command) ? plugin.command : [plugin.command];

        this.plugins.push({
          name: plugin.name || path.basename(file, '.js'),
          command: commands.map(c => c.toLowerCase()),
          category: plugin.category || 'uncategorized',
          description: plugin.description || '',
          isOwner: plugin.isOwner || false,
          isGroup: plugin.isGroup || false,
          isPrivate: plugin.isPrivate || false,
          isAdmin: plugin.isAdmin || false,
          isBotAdmin: plugin.isBotAdmin || false,
          isRegistered: plugin.isRegistered !== false, // Default to true (requires registration)
          wait: plugin.wait || false,
          handler: plugin.handler,
          filePath: file,
        });

        console.log(chalk.green(`[PluginLoader] ✓ Loaded: ${plugin.name || path.basename(file, '.js')} [${commands.join(', ')}]`));
      } catch (err) {
        console.log(chalk.red(`[PluginLoader] ✗ Error loading ${path.basename(file)}: ${err.message}`));
      }
    }

    console.log(chalk.cyan(`[PluginLoader] Total plugins loaded: ${this.plugins.length}`));
    return this.plugins;
  }

  /**
   * Find a plugin matching a command name.
   * @param {string} command
   * @returns {object|null}
   */
  find(command) {
    if (!command) return null;
    const cmd = command.toLowerCase();
    return this.plugins.find(p => p.command.includes(cmd)) || null;
  }

  /**
   * Reload all plugins (hot reload).
   */
  reload() {
    console.log(chalk.yellow('[PluginLoader] Reloading all plugins...'));
    return this.loadPlugins();
  }

  /**
   * Reload a single plugin file.
   * @param {string} filePath
   */
  reloadFile(filePath) {
    try {
      delete require.cache[require.resolve(filePath)];
      const plugin = require(filePath);

      if (!plugin || !plugin.handler || !plugin.command) {
        return false;
      }

      const commands = Array.isArray(plugin.command) ? plugin.command : [plugin.command];

      // Remove old version
      this.plugins = this.plugins.filter(p => p.filePath !== filePath);

      // Add new version
      this.plugins.push({
        name: plugin.name || path.basename(filePath, '.js'),
        command: commands.map(c => c.toLowerCase()),
        category: plugin.category || 'uncategorized',
        description: plugin.description || '',
        isOwner: plugin.isOwner || false,
        isGroup: plugin.isGroup || false,
        isPrivate: plugin.isPrivate || false,
        isAdmin: plugin.isAdmin || false,
        isBotAdmin: plugin.isBotAdmin || false,
        isRegistered: plugin.isRegistered !== false, // Default to true (requires registration)
        wait: plugin.wait || false,
        handler: plugin.handler,
        filePath,
      });

      console.log(chalk.green(`[PluginLoader] ✓ Hot-reloaded: ${plugin.name || path.basename(filePath, '.js')}`));
      return true;
    } catch (err) {
      console.log(chalk.red(`[PluginLoader] Hot-reload failed: ${err.message}`));
      return false;
    }
  }

  /**
   * Watch plugins directory for changes (polling-based, Linux-safe).
   * fs.watch({ recursive: true }) crashes on Linux when files are deleted,
   * so we use polling instead.
   */
  watch() {
    if (!fs.existsSync(this.pluginsDir)) return;

    console.log(chalk.cyan(`[PluginLoader] Watching plugins directory for changes...`));

    // Build initial snapshot: { filePath: mtimeMs }
    const snapshot = new Map();
    for (const file of this._scanDir(this.pluginsDir)) {
      try { snapshot.set(file, fs.statSync(file).mtimeMs); } catch {}
    }

    this._watchInterval = setInterval(() => {
      const currentFiles = this._scanDir(this.pluginsDir);
      const currentSet = new Set(currentFiles);

      // Detect new or modified files
      for (const file of currentFiles) {
        try {
          const mtime = fs.statSync(file).mtimeMs;
          const prevMtime = snapshot.get(file);
          if (!prevMtime || mtime !== prevMtime) {
            snapshot.set(file, mtime);
            this.reloadFile(file);
          }
        } catch {}
      }

      // Detect deleted files
      for (const [file] of snapshot) {
        if (!currentSet.has(file)) {
          snapshot.delete(file);
          const before = this.plugins.length;
          this.plugins = this.plugins.filter(p => p.filePath !== file);
          try { delete require.cache[require.resolve(file)]; } catch {}
          if (this.plugins.length < before) {
            console.log(chalk.yellow(`[PluginLoader] ✗ Removed plugin: ${path.relative(this.pluginsDir, file)}`));
          }
        }
      }
    }, 1500);
  }

  /**
   * Get all plugins grouped by category.
   * @returns {Object}
   */
  getByCategory() {
    const categories = {};
    for (const plugin of this.plugins) {
      const cat = plugin.category;
      if (!categories[cat]) categories[cat] = [];
      categories[cat].push(plugin);
    }
    return categories;
  }

  /**
   * Scan a directory recursively for .js files.
   * @param {string} dir
   * @returns {string[]}
   */
  _scanDir(dir) {
    const result = [];
    const entries = fs.readdirSync(dir, { withFileTypes: true });

    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        result.push(...this._scanDir(fullPath));
      } else if (entry.isFile() && entry.name.endsWith('.js')) {
        result.push(fullPath);
      }
    }

    return result;
  }
}

module.exports = PluginLoader;
