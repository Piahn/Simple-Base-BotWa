'use strict';
const fs = require('fs');
const path = require('path');

function findFileR(dir, filename) {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            const found = findFileR(fullPath, filename);
            if (found) return found;
        } else if (entry.isFile() && entry.name === filename) {
            return fullPath;
        }
    }
    return null;
}

function getAllPluginsR(dir) {
    let result = [];
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            result.push(...getAllPluginsR(fullPath));
        } else if (entry.isFile() && entry.name.endsWith('.js')) {
            result.push(entry.name.replace('.js', ''));
        }
    }
    return result;
}

module.exports = {
    name: 'getplugin',
    command: ['getplugin', 'gp'],
    category: 'owner',
    description: 'Mengambil teks dari file plugin',
    isOwner: true,
    isRegistered: false,
    handler: async (msg, { conn, text, prefix, command }) => {
        if (!text) {
            return conn.sendText(msg.from, `uhm.. nama plugin mana?\n\ncontoh:\n${prefix + command} ping`, { quoted: msg });
        }

        const pluginsDir = path.join(process.cwd(), 'plugins');
        const targetFilename = text.endsWith('.js') ? text : text + '.js';

        let filePath;
        if (text.includes('/')) {
            filePath = path.join(pluginsDir, targetFilename);
        } else {
            filePath = findFileR(pluginsDir, targetFilename);
        }

        if (!filePath || !fs.existsSync(filePath)) {
            const allPlugins = getAllPluginsR(pluginsDir).sort();
            return conn.sendText(msg.from, `*🗃️ NOT FOUND!*\n==================================\n\n${allPlugins.map(v => v + ".js").join('\n')}`, { quoted: msg });
        }

        try {
            const konten = fs.readFileSync(filePath, 'utf8');
            await conn.sendText(msg.from, konten, { quoted: msg });
        } catch (e) {
            await conn.sendText(msg.from, `❌ Gagal membaca plugin:\n${e.message}`, { quoted: msg });
        }
    }
};
