# Panduan Lengkap Manipulasi Eksekusi & Database via Eval (`.ec`)

Dokumen ini menjelaskan kekuatan fitur _execute/eval command_ (`.ec` atau `.eval`) pada bot Shiruyikino beserta bagaimana cara memanipulasi database dari dalam WhatsApp. Fitur `.ec` mengeksekusi kode bertipe **JavaScript (Node.js)** dengan hak akses penuh ke _scope_ mesin bot.

Di Shiruyikino Bot, koneksi MongoDB dibagi menjadi dua:
1. **Local System** → Menyimpan konfigurasi sistem bot dan grup.
2. **Cloud Server** → Menyimpan profil user, ekonomi, status RPG, dll.

---

## 1. Variabel Spesial yang Bawaan (Bisa Langsung Dipakai)
Karena `.ec` dieksekusi di dalam fungsi sistem utama bot, Anda memililki akses langsung ke variabel-variabel vital di bawah ini (tanpa perlu `require`).

### Objek Koneksi & Pesan
| Variabel | Deskripsi / Nilai |  Contoh Penggunaan via `.ec` |
| --- | --- | --- |
| `msg` | Objek detail pesan WhatsApp yang sedang Anda kirim ("Message info") | `.ec msg.sender` atau `.ec msg.from` |
| `conn` | WuzApi WhatsApp Client (`socket`) untuk merespon chat / _action bot_ | `.ec await conn.sendText(msg.from, "Teks Test!")` |
| `text` | Teks panjang setelah prefix `.ec` | `.ec text.length` |
| `args` | Potongan kata setelah spasi (Array format) | `.ec args[0]` |
| `config` | Membaca konfigurasi `config.js` | `.ec config.bot.owner` |
| `prefix` | Prefix dari environment grup (misal `.` atau `#`) | `.ec prefix` |
| `plugins` | Mengecek *loader* dan jumlah seluruh plugin aktif saat ini | `.ec Array.from(plugins.keys()).length` |

---

## 2. Helper Functions DB (`global.mongoDB`) - DIREKOMENDASIKAN
Untuk memanipulasi data keseharian, sangat **disarankan mengeksekusi lewat fungsi Helper** ini. Helper menyeimbangkan performa dengan Sinkronisasi Data ke _Memory Cache_, sehingga perubahan langsung dikenali bot tanpa Anda perlu me-restart.

#### A. Manipulasi Grup (RAM Cache + DB)
- **Melihat profil grup (mendapat Object lengkap)**: 
  ```js
  .ec mongoDB.getGroup(msg.from)
  ```
- **Mengubah setting grup di RAM dan DB sekaligus**: 
  ```js
  .ec mongoDB.updateGroup(msg.from, { antilink: true, prefix: '!', welcome: true })
  ```

#### B. Manipulasi User / RPG Player (Direct Access)
- **Melihat Cek/Scan profil & stat RPG anda atau orang lain**:
  ```js
  .ec mongoDB.getUser(msg.sender)
  // Atau nomor orang:
  // .ec mongoDB.getUser('628XXXXX@s.whatsapp.net')
  ```
- **Mendaftarkan/Merubah paksa user jadi Tipe RPG (Game/Premium Mode)**:
  ```js
  .ec mongoDB.registerUser(msg.sender, 'rpg', { name: "Raja Setan" })
  ```
- **Mendaftarkan/Merubah paksa user jadi Tipe Basic (NON-RPG)**: 
  ```js
  .ec mongoDB.registerUser(msg.sender, 'basic')
  ```
- **Menghapus Permanen Dokumen Player**:
  ```js
  .ec mongoDB.unregisterUser(msg.sender)
  ```

---

## 3. Direct MongoDB Engine (`Mongo_System` & `Mongo_Schema`)
Ini mengakses komponen _Driver_ MongoDB murni (hanya manipulasi Database, tidak lewat _Cache_ bot). 

⚠️ **CATATAN GRUP (`Mongo_System`)**: Perubahan apapun pada koleksi Grup dengan metode ini mewajibkan **Bot harus Restart**. Karena bot hanya merespon sesuai data pada *Memory RAM*, bukan data mentah ini.
✅ **CATATAN USER (`Mongo_Schema`)**: Karena user tidak pernah di-cache dokumennya _(Real-time Fetch)_, maka manipulas via metode ini 100% aman berefek langsung pada stat Game user.

#### Menggunakan Driver `Mongo_System` (Sistem Lokal Bot)
Koleksi DB yang tersedia: `groups`
- **Melihat seluruh daftar antrian grup di Database Server**: 
  ```js
  .ec Mongo_System.groups.find({}).toArray()
  ```
- **Mematikan Antilink via Direct Engine (Baru berefek setelah bot direstart)**: 
  ```js
  .ec Mongo_System.groups.updateOne({ jid: msg.from }, { $set: { "antilink": false } })
  ```
- **Membersihkan dan me-reset Grup (Data akan Hangus)**:
  ```js
  .ec Mongo_System.groups.deleteOne({ jid: msg.from })
  ```

#### Menggunakan Driver `Mongo_Schema` (User / RPG / Counter)
Koleksi DB yang tersedia: `users`, `counters`
- **Menambah Kekayaan (Cheat Money/Level/Atribut RPG) Pake `$inc`**:
  ```js
  .ec Mongo_Schema.users.updateOne({ jid: msg.sender }, { $inc: { "premium.limit": 1000, "stats.level": 1, "economy.money": 5000 } })
  ```
- **Format / Menghapus Seluruh Set Equipment Pakai `$set`**:
  ```js
  .ec Mongo_Schema.users.updateOne({ jid: msg.sender }, { $set: { "equipment.weaponR": null, "equipment.armor": null } })
  ```
- **Leaderboard Global: Mencari 3 Orang Terkaya**:
  ```js
  .ec Mongo_Schema.users.find({}).sort({ "economy.money": -1 }).limit(3).toArray()
  ```
- **Update Massal Global Server (Beri Semua User 500 Limit)**:
  ```js
  .ec Mongo_Schema.users.updateMany({}, { $set: { "premium.limit": 500 } })
  ```

---

## 4. Blueprint / Skema Metadata MongoDB (Referensi Cepat)
Jangan ubah bagian JSON ini jika Anda tidak memakai format _Tree (titik)_. Gunakan notasi dot string (cth: `"stats.hp": 100`) jika di-_updateOne_.

### Skema Dokumen Groups 
```json
{
  "jid": "12036...95@g.us",
  "prefix": null,        // Custom prefix Grup | Null = menggunakan prefix Default di config.json
  "antilink": false,     // Keamanan Hapus Link
  "antitoxic": false,    
  "welcome": false,      // Mengucapkan selamat datang
  "left": false,         // Mengucapkan selamat tinggal
  "nsfw": false,         // Enable/Disable Konten Dewasa
  "mute": false,         // Fitur Mute Bot pada Grup
  "announce": false,     // Status Admin Only / Open
  "restrict": false,     // Aturan Ketat
  "name": "",            // Nama Grup
  "welcomeMsg": "...",   // Teks Selamat Baru Datang
  "leaveMsg": "..."      // Teks Selamat Menghilang
}
```

### Skema Dokumen Users (Pemain RPG / Basic)
```json
{
  "uid": "A0000001",                 // Ter-generate otomatis (ID Serial Index) 
  "jid": "628xxx@s.whatsapp.net",    // Nomor Aktif User
  "lid": "",                         // Device LID Multi-Device Info
  "type": "rpg",                     // Jenis Pengguna | 'basic' atau 'rpg'
  "profile": {
    "name": "Username",
    "gender": "L/P",
    "bio": "",
    "title": "Petualang"             // Title In-Game User 
  },
  "premium": {
    "active": false,
    "limit": 20
  },
  "economy": {
    "money": 0,                      // Uang Cash User
    "moneyharam": 0,
    "bank": 0                        // Saldo bank
  },
  "stats": {
    "level": 1,
    "exp": 0,
    "hp": 50,                        // Nyawa RPG (Current Health)
    "atk": 1,
    "def": 3,
    "speed": 1,
    "agility": 5,
    "stamina": 100
  },
  "inventory": {},                  // Wadah Barang
  "equipment": {
    "weaponR": null,                // Senjata Utama
    "armor": null,
    "accessory": null
  },
  "banned": {
    "time": -1,
    "reason": ""
  }
}
```

*_Dokumen panduan ini digabungkan secara auto-sync untuk membantu Anda memahami Environment JS dari Eval Bot dan arsitektur database MongoDB._
