# 🤖 ShiruyikinoBot — WhatsApp Bot CJS + Wuzapi

Bot WhatsApp berbasis **Node.js (CommonJS)** yang terhubung ke WhatsApp melalui **[Wuzapi](https://github.com/asternic/wuzapi)** — service REST API/Webhook berbasis **Golang**. Dilengkapi sistem plugin tanpa `switch/case`, fitur **JadiBot** (sub-bot) yang persisten, dan mekanisme **anti-spam multi-bot**.

---

## 📑 Daftar Isi

- [Arsitektur](#-arsitektur)
- [Prasyarat](#-prasyarat)
- [Instalasi](#-instalasi)
- [Konfigurasi](#-konfigurasi)
- [Menjalankan Bot](#-menjalankan-bot)
- [Sistem Plugin](#-sistem-plugin)
- [Membuat Plugin Baru](#-membuat-plugin-baru)
- [Fitur JadiBot](#-fitur-jadibot)
- [Anti-Spam Multi-Bot](#-anti-spam-multi-bot)
- [API Endpoints](#-api-endpoints)
- [Struktur Folder](#-struktur-folder)
- [FAQ](#-faq)

---

## 🏗 Arsitektur

```
┌──────────────────────────┐          REST API           ┌──────────────────┐
│     Node.js Bot (CJS)    │ ◄────────────────────────►  │     Wuzapi       │
│                          │          Webhook            │   (Golang)       │
│  ┌────────────────────┐  │      (POST /webhook)        │   Port: 8080     │
│  │   Plugin Loader    │  │                             │                  │
│  │   (Tanpa Case)     │  │                             │  ┌────────────┐  │
│  ├────────────────────┤  │                             │  │  WhatsApp  │  │
│  │   Message Handler  │  │                             │  │  Web API   │  │
│  │   Anti-Spam Lock   │  │                             │  └────────────┘  │
│  │   JadiBot Manager  │  │                             └──────────────────┘
│  │   JSON Store       │  │
│  └────────────────────┘  │
│                          │
│  Express Server :3000    │
└──────────────────────────┘
```

### Alur Kerja:

1. **Wuzapi** (Golang) terhubung ke WhatsApp dan berjalan sebagai REST API server
2. Saat ada pesan masuk, Wuzapi mengirim **webhook** (HTTP POST) ke bot Node.js
3. Bot Node.js menerima webhook, **serialize** pesan, lalu cocokkan dengan plugin
4. Plugin yang cocok dijalankan, dan respon dikirim kembali melalui **REST API** Wuzapi
5. Sistem **anti-spam** memastikan hanya 1 bot merespon jika ada multi-bot dalam 1 grup

---

## 📋 Prasyarat

| Komponen | Versi | Keterangan |
|----------|-------|------------|
| Node.js | >= 18 | Runtime bot |
| Golang | >= 1.20 | Untuk menjalankan Wuzapi |
| Wuzapi | Latest | REST API WhatsApp |

### Install Wuzapi

```bash
# Clone wuzapi
git clone https://github.com/asternic/wuzapi.git
cd wuzapi

# Build
go build .

# Jalankan
./wuzapi -logtype console
```

Wuzapi akan berjalan di `http://localhost:8080`. Scan QR code / pairing code untuk menghubungkan ke WhatsApp.

> **📝 Catatan:** Lihat [dokumentasi resmi Wuzapi](https://github.com/asternic/wuzapi) untuk konfigurasi lebih lanjut (token, multi-session, dll.)

---

## 📦 Instalasi

```bash
# Clone/download project
cd Shiruyikino

# Install dependencies
npm install

# Copy dan edit konfigurasi
cp .env.example .env
nano .env   # Edit sesuai kebutuhan
```

---

## ⚙️ Konfigurasi

Edit file `.env`:

```env
# URL Wuzapi (default: http://localhost:8080)
WUZAPI_URL=http://localhost:8080

# Token autentikasi Wuzapi
WUZAPI_TOKEN=your_wuzapi_token_here

# Port webhook server bot (default: 3000)
WEBHOOK_PORT=3000

# Nama bot
BOT_NAME=ShiruyikinoBot

# Prefix command (default: .)
BOT_PREFIX=.

# Nomor owner (format internasional tanpa +)
OWNER_NUMBER=6281234567890

# Anti-spam settings
BOT_INSTANCE_ID=bot-main        # Unik per instance bot
ANTISPAM_TTL_MS=5000             # Durasi lock anti-spam (ms)
```

### Konfigurasi Webhook di Wuzapi

Setelah bot berjalan, daftarkan webhook URL ke Wuzapi:

```bash
curl -X POST http://localhost:8080/webhook \
  -H "Content-Type: application/json" \
  -H "token: your_token_api_url" \
  -d '{"WebhookURL":"http://localhost:3000/webhook"}'
```

---

## 🚀 Menjalankan Bot

```bash
# Pastikan Wuzapi sudah berjalan terlebih dahulu!

# Start bot
npm start

# Atau mode development (auto-restart saat file berubah)
npm run dev
```

Output yang diharapkan:
```
[INIT] ═══════════════════════════════════════
[INIT]   ShiruyikinoBot — WhatsApp Bot
[INIT]   Prefix: .
[INIT] ═══════════════════════════════════════
[CONN] Connecting to Wuzapi at http://localhost:8080...
[PluginLoader] ✓ Loaded: ping [ping, p]
[PluginLoader] ✓ Loaded: runtime [runtime, uptime]
[PluginLoader] ✓ Loaded: menu [menu, help, h]
...
[PluginLoader] Total plugins loaded: 10
[ANTISPAM] Multi-bot anti-spam enabled
[JadiBot] Initializing JadiBot Manager...
[SERVER] Webhook server running on http://0.0.0.0:3000
```

---

## 🔌 Sistem Plugin

### Cara Kerja

Bot menggunakan **plugin-based architecture** — **tanpa `switch/case` sama sekali**:

1. `PluginLoader` men-scan folder `plugins/` secara rekursif
2. Setiap file `.js` yang mengexport format standar akan di-load
3. Saat pesan masuk, `Handler` meng-iterasi semua plugin dan mencocokkan `command`
4. Plugin yang cocok dijalankan
5. Mendukung **hot-reload**: edit plugin tanpa restart bot!

### Daftar Plugin Bawaan

| Plugin | Command | Kategori | Deskripsi |
|--------|---------|----------|-----------|
| Ping | `.ping`, `.p` | 🔧 Tools | Cek respon dan latensi bot |
| Runtime | `.runtime`, `.uptime` | 🔧 Tools | Info uptime dan memory bot |
| Menu | `.menu`, `.help`, `.h` | ℹ️ Info | Daftar semua fitur |
| Owner | `.owner`, `.creator` | ℹ️ Info | Info pemilik bot |
| Kick | `.kick`, `.remove` | 👥 Group | Kick member dari grup |
| Promote | `.promote`, `.admin` | 👥 Group | Promote member jadi admin |
| Broadcast | `.broadcast`, `.bc` | 👑 Owner | Broadcast pesan ke semua chat |
| JadiBot | `.jadibot`, `.jadi`, `.serbot` | 👑 Owner | Kelola sub-bot |
| Sticker | `.sticker`, `.s` | 🎮 Fun | Konversi gambar ke stiker |
| YT MP3 | `.ytmp3`, `.yta` | 📥 Downloader | Download audio YouTube |

---

## 🧩 Membuat Plugin Baru

Buat file `.js` baru di folder `plugins/` (atau subfolder kategori). Format:

```javascript
'use strict';

module.exports = {
  // ─── Metadata ────────────────────────
  name: 'contoh',                    // Nama plugin
  command: ['contoh', 'cth'],        // Array command (tanpa prefix)
  category: 'tools',                 // Kategori
  description: 'Contoh plugin',      // Deskripsi

  // ─── Permission ──────────────────────
  isOwner: false,     // Hanya owner?
  isGroup: false,     // Hanya di grup?
  isPrivate: false,   // Hanya di private chat?
  isAdmin: false,     // Hanya admin grup?
  isBotAdmin: false,  // Bot harus admin?

  // ─── Options ─────────────────────────
  wait: false,        // Tampilkan ⏳ sebelum eksekusi?

  // ─── Handler ─────────────────────────
  handler: async (msg, { conn, store, plugins, args, text, prefix }) => {
    // msg    = Serialized message object
    // conn   = WuzapiClient instance
    // store  = Data stores
    // plugins = PluginLoader instance
    // args   = Array argument setelah command
    // text   = String gabungan args
    // prefix = Prefix bot

    await conn.sendText(msg.from, `Halo ${msg.pushName}! Ini contoh plugin.`);
  },
};
```

### Object `msg` (Serialized Message)

| Property | Tipe | Keterangan |
|----------|------|------------|
| `msg.id` | string | Message ID unik |
| `msg.from` | string | JID pengirim/grup |
| `msg.sender` | string | JID pengirim |
| `msg.senderNumber` | string | Nomor pengirim (tanpa @) |
| `msg.pushName` | string | Nama pengirim |
| `msg.body` | string | Isi pesan |
| `msg.isGroup` | boolean | Dari grup? |
| `msg.isCommand` | boolean | Adalah command? |
| `msg.command` | string | Nama command (tanpa prefix) |
| `msg.args` | string[] | Argument setelah command |
| `msg.text` | string | Gabungan args |
| `msg.isOwner` | boolean | Pengirim adalah owner? |
| `msg.messageType` | string | Tipe pesan (conversation, image, dll.) |
| `msg.media` | object | Info media (jika ada) |
| `msg.quoted` | object | Pesan yang di-reply (jika ada) |
| `msg.mentionedJids` | string[] | Daftar yang di-mention |

### Object `conn` (WuzapiClient Methods)

```javascript
// Kirim teks
await conn.sendText(jid, 'Halo!');

// Kirim gambar
await conn.sendImage(jid, imageURL, 'Caption');

// Kirim audio
await conn.sendAudio(jid, audioURL);

// Kirim stiker
await conn.sendSticker(jid, imageURL);

// Kirim dokumen
await conn.sendDocument(jid, docURL, 'namafile.pdf');

// Kirim video
await conn.sendVideo(jid, videoURL, 'Caption');

// Kirim lokasi
await conn.sendLocation(jid, lat, lng, 'Nama Lokasi');

// Kirim kontak
await conn.sendContact(jid, vcard, 'Nama');

// React ke pesan
await conn.react(jid, messageId, '👍');

// Group operations
await conn.groupKick(groupJID, ['phone@s.whatsapp.net']);
await conn.groupPromote(groupJID, ['phone@s.whatsapp.net']);
await conn.groupDemote(groupJID, ['phone@s.whatsapp.net']);
await conn.getGroupInfo(groupJID);

// User operations
await conn.isOnWhatsApp('6281234567890');
await conn.getProfilePicture('6281234567890');
await conn.getContacts();
```

### Hot-Reload Plugin

Plugin akan otomatis ter-reload saat file berubah (tanpa restart bot). Kamu juga bisa:

```bash
# Reload semua plugin via API
curl -X POST http://localhost:3000/reload
```

---

## 🤖 Fitur JadiBot

JadiBot memungkinkan nomor lain menjadi "sub-bot" yang menjalankan plugin yang sama.

### Fitur Utama:
- ✅ **Persistent Session**: Session disimpan di `database/jadibot/` dan tidak hilang saat restart
- ✅ **Auto-Reconnect**: Cek status dan reconnect otomatis setiap 30 detik
- ✅ **Restore on Startup**: Semua session aktif dipulihkan saat bot restart
- ✅ **Pairing Code**: Support pairing via phone number (tanpa scan QR)

### Penggunaan:

```
.jadibot 6281234567890        → Daftarkan sub-bot baru
.jadibot pair 6281234567890   → Dapatkan pairing code
.jadibot list                 → Lihat semua sub-bot
.jadibot status 6281234567890 → Cek status sub-bot
.jadibot remove 6281234567890 → Hapus sub-bot
```

### Mengapa Session Tidak Hilang?

1. **File-based storage**: Session data disimpan sebagai file `.json` di `database/jadibot/`
2. **Cron auto-reconnect**: Setiap 30 detik, bot memeriksa koneksi dan reconnect jika terputus
3. **Startup restore**: Saat `index.js` dijalankan, `JadiBotManager.init()` membaca semua file session dan merestore koneksi
4. **Graceful shutdown**: Saat bot dihentikan (SIGINT/SIGTERM), semua session disimpan dengan benar

---

## 🛡 Anti-Spam Multi-Bot

Saat ada **lebih dari 1 bot** dalam 1 grup/chat, mekanisme ini memastikan **hanya 1 bot yang merespon**:

### Cara Kerja:

```
Pesan Masuk: .ping
     │
     ├─► Bot A: claim(msgId) → ✅ File lock dibuat → RESPON
     │
     ├─► Bot B: claim(msgId) → ❌ File sudah ada → SKIP
     │
     └─► Bot C: claim(msgId) → ❌ File sudah ada → SKIP
```

1. Setiap bot instance memiliki `BOT_INSTANCE_ID` unik
2. Saat ada pesan command, bot mencoba membuat **lock file** dengan flag `wx` (atomic)
3. Bot **pertama** yang berhasil membuat lock file = merespon
4. Bot lain yang gagal (file sudah ada) = skip
5. Lock file memiliki **TTL** (default 5 detik) dan dibersihkan otomatis

### Konfigurasi Multi-Bot:

Jalankan beberapa instance dengan `BOT_INSTANCE_ID` berbeda:

```bash
# Instance 1
BOT_INSTANCE_ID=bot-1 WEBHOOK_PORT=3001 npm start

# Instance 2
BOT_INSTANCE_ID=bot-2 WEBHOOK_PORT=3002 npm start
```

> **📝 Catatan:** Semua instance harus share folder `database/antispam/`. Untuk multi-server, gunakan shared volume (NFS) atau ganti `AntiSpam` dengan Redis-based lock.

---

## 🌐 API Endpoints

| Method | Endpoint | Deskripsi |
|--------|----------|-----------|
| `GET` | `/` | Info bot |
| `POST` | `/webhook` | Menerima webhook dari Wuzapi |
| `GET` | `/health` | Health check (uptime, plugins, jadibots) |
| `POST` | `/reload` | Reload semua plugins |

---

## 📁 Struktur Folder

```
Shiruyikino/
├── index.js                 # Entry point utama
├── config.js                # Loader konfigurasi
├── package.json
├── .env                     # Konfigurasi environment
├── .env.example             # Template environment
│
├── lib/                     # Core library
│   ├── connection.js        # WuzapiClient (REST API client)
│   ├── serialize.js         # Message serializer/normalizer
│   ├── handler.js           # Message handler (dispatch ke plugin)
│   ├── pluginLoader.js      # Plugin loader (rekursif, hot-reload)
│   ├── antiSpam.js          # Anti-spam multi-bot (file lock)
│   ├── store.js             # JSON file-based storage
│   └── jadibot.js           # JadiBot session manager
│
├── plugins/                 # Plugin directory
│   ├── tools/
│   │   ├── ping.js          # .ping — Cek respon
│   │   └── runtime.js       # .runtime — Info uptime
│   ├── info/
│   │   ├── menu.js          # .menu — Daftar fitur
│   │   └── owner.js         # .owner — Info owner
│   ├── group/
│   │   ├── kick.js          # .kick — Kick member
│   │   └── promote.js       # .promote — Promote admin
│   ├── owner/
│   │   ├── broadcast.js     # .broadcast — Broadcast pesan
│   │   └── jadibot.js       # .jadibot — Kelola sub-bot
│   ├── fun/
│   │   └── sticker.js       # .sticker — Gambar ke stiker
│   └── downloader/
│       └── ytmp3.js         # .ytmp3 — Download YouTube audio
│
└── database/                # Storage (auto-created)
    ├── users.json           # Data pengguna
    ├── settings.json        # Pengaturan bot
    ├── antispam/            # Lock files anti-spam
    └── jadibot/             # Session sub-bot (persistent)
```

---

## ❓ FAQ

### Q: Apakah harus install Wuzapi?
**A:** Ya. Wuzapi adalah jembatan antara bot Node.js dan WhatsApp. Bot ini TIDAK terhubung langsung ke WhatsApp, melainkan melalui REST API Wuzapi.

### Q: Bagaimana cara menambah plugin?
**A:** Buat file `.js` baru di folder `plugins/` dengan format standar. Plugin akan otomatis ter-load (hot-reload) tanpa restart.

### Q: Kenapa menggunakan Wuzapi dan bukan Baileys langsung?
**A:** Wuzapi (Golang) lebih stabil untuk koneksi WebSocket ke WhatsApp. Bot Node.js fokus pada logic & plugin saja, sementara koneksi ditangani oleh Wuzapi yang lebih efisien dalam memory dan concurrency.

### Q: Bagaimana kalau saya punya 3 bot di 1 grup?
**A:** Dengan anti-spam multi-bot, hanya **1 bot** yang akan merespon setiap pesan. Bot yang paling cepat meng-claim message ID yang akan merespon, sisanya skip. Pastikan setiap bot memiliki `BOT_INSTANCE_ID` berbeda.

### Q: Apakah session JadiBot bisa hilang?
**A:** Tidak, selama folder `database/jadibot/` tidak dihapus. Session disimpan sebagai file JSON dan dipulihkan saat bot restart. Auto-reconnect berjalan setiap 30 detik.

---

## 📄 Lisensi

MIT License

---

> Dibangun dengan ❤️ menggunakan Node.js + Wuzapi (Golang)
