# Cara Backup atau Migrasi Ke Vps baru 
Ini adalah cara untuk memindahkan data bot ke vps baru dan melakukan backup atau migrasi

# Cara Backup dengan aman (kalo tampa harus set" data lagi)
1. Pertama Matikan Semua service agar data aman
```bash
pm2 stop all
```

2. Backup Wuzapi (folder wuzapi):
```bash
sleep 5 && mkdir -p /root/migration-backup && tar -czf /root/migration-backup/wuzapi-full.tar.gz --exclude='.git' --exclude='go.sum' -C /root wuzapi/ && echo "=== Wuzapi backup done ===" && ls -lh /root/migration-backup/wuzapi-full.tar.gz
```

3. Backup Shiruyikino (folder Shiruyikino):
```bash
tar -czf /root/migration-backup/shiruyikino-full.tar.gz --exclude='node_modules' --exclude='database/logs' --exclude='.git' -C /root Shiruyikino/ && echo "=== Shiruyikino backup done ===" && ls -lh /root/migration-backup/shiruyikino-full.tar.gz
```

# Cara Melakukan Migrasi Ke Server baru 
1. Buat Folder Baru di VPS baru:

```bash
ssh -p <port_ssh> <user@ip_vps> "mkdir -p /root/migration-backup"
```

2. Transfer backup ke VPS baru:

```bash
# Kirim file backup
scp -P <port_ssh> /root/migration-backup/wuzapi-full.tar.gz <user@ip_vps>:/root/migration-backup/
scp -P <port_ssh> /root/migration-backup/shiruyikino-full.tar.gz <user@ip_vps>:/root/migration-backup/
```

3. Setup di VPS baru (jalankan setelah file masuk):

```bash
# Extract dulu
tar -xzf /root/migration-backup/wuzapi-full.tar.gz -C /root/
tar -xzf /root/migration-backup/shiruyikino-full.tar.gz -C /root/

# Install dependencies
cd /root/Shiruyikino && npm install

# Start SEMUA (Wuzapi + Bot) dalam 1 command
npm run start:pm2

# Save & auto-start saat reboot
pm2 save && pm2 startup
```