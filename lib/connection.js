'use strict';

const axios = require('axios');
const http = require('http');
const https = require('https');
const crypto = require('crypto');

// Shared keep-alive agents (reuse TCP connections, with leak prevention)
const httpAgent = new http.Agent({
  keepAlive: true,
  maxSockets: 10,          // Max concurrent sockets per host
  maxFreeSockets: 2,      // Max idle sockets kept alive (prevents orphan accumulation)
  timeout: 30000,         // Socket inactivity timeout (auto-destroy after 30s idle)
});
const httpsAgent = new https.Agent({
  keepAlive: true,
  maxSockets: 10,
  maxFreeSockets: 2,
  timeout: 30000,
});

const getId = async () => "LEENA" + crypto.randomBytes(9).toString('hex').toUpperCase();
class WuzapiClient {
  /**
   * @param {object} opts
   * @param {string} opts.baseURL  - Wuzapi base URL (e.g. http://localhost:8080)
   * @param {string} opts.token    - Auth token
   * @param {string} [opts.phone]  - Phone number / session id (for jadibot)
   */
  constructor({ baseURL, token, phone = '' }) {
    this.baseURL = baseURL.replace(/\/+$/, '');
    this.token = token;
    this.phone = phone;

    // Bot phone cache with TTL (30 minutes)
    this._phoneCacheExpiry = 0;
    this._botInfoCache = null;
    this._botInfoExpiry = 0;

    this.http = axios.create({
      baseURL: this.baseURL,
      timeout: 60000,
      httpAgent,
      httpsAgent,
      headers: {
        'Content-Type': 'application/json',
        ...(this.token ? { token: this.token } : {}),
      },
    });
  }

  // ─── Session ────────────────────────────────────────

  async connect() {
    return this._post('/session/connect', {
      Subscribe: ['Message', 'ReadReceipt', 'GroupInfo', 'Presence', 'ChatPresence'],
    });
  }

  async disconnect() {
    return this._post('/session/disconnect', {});
  }

  async logout() {
    return this._post('/session/logout', {});
  }

  async getStatus() {
    return this._get('/session/status');
  }

  async getQR() {
    return this._get('/session/qr');
  }

  async pairPhone(phone) {
    return this._post('/session/pairphone', { Phone: phone });
  }

  // ─── Send Messages ─────────────────────────────────

  async sendText(to, text, quoted = null, opts = {}) {
    let ContextInfo = quoted ? { StanzaId: quoted?.id || quoted?.data?.Id, Participant: quoted?.sender || quoted?.data?.sender } : null;
    return this._post('/chat/send/text', {
      Phone: to,
      id: await getId(),
      Body: text,
      ContextInfo,
      expiration: quoted?.expiration || quoted?.data?.Expiration || 0,
      ...opts
    });
  }

  // ─── Media Resolution ──────────────────────────────────────────
  // Downloads URL to temp file (zero RAM). Checks size first via HEAD request.

  // Max file size: 67 MB (WhatsApp limit + slight margin)
  static MAX_MEDIA_SIZE = 67 * 1024 * 1024;
  // Max input size for FFmpeg compression (don't compress files larger than this)
  static MAX_COMPRESS_INPUT = 500 * 1024 * 1024; // 500 MB

  /**
   * Host large media files locally via Elysia for 1 hour.
   * Used as a fallback when media exceeds 67MB.
   */
  async _hostMedia(mediaUrl, extension = '.mp4') {
    const fileName = `media_${Date.now()}_${Math.random().toString(36).slice(2)}${extension}`;
    const pubDir = '/root/Leena/database/public_tmp';
    const filePath = `${pubDir}/${fileName}`;

    console.log(`[Media Hosting] Downloading to public dir: ${fileName}`);
    const response = await fetch(mediaUrl, {
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' },
      signal: AbortSignal.timeout(600000), // 10 min timeout
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);

    await Bun.write(filePath, response);
    const size = Bun.file(filePath).size;
    console.log(`[Media Hosting] Hosted ${(size/1024/1024).toFixed(1)}MB successfully. Auto-delete in 1 hour.`);

    // Auto delete after 1 hour
    setTimeout(() => {
      try {
        require('fs').unlinkSync(filePath);
        console.log(`[Media Hosting] Auto-deleted expired file: ${fileName}`);
      } catch (err) {}
    }, 60 * 60 * 1000);

    const publicUrl = process.env.PUBLIC_URL || 'http://localhost:3000';
    return `${publicUrl}/download/${fileName}`;
  }

  /**
   * Compress video using FFmpeg — reads from URL/file, outputs to temp file.
   * Reduces 230MB → ~10-25MB (720p, CRF 28). FFmpeg streams from URL, low RAM.
   * @param {string} input - URL or file path
   * @returns {{ __mediaFile: true, tmpFile: string, contentType: string, size: number }}
   */
  async _compressVideo(input) {
    const { spawn } = require('child_process');
    const tmpOut = `/tmp/wz_compressed_${Date.now()}_${Math.random().toString(36).slice(2)}.mp4`;

    console.log(`[FFmpeg] Compressing video: ${input.slice(0, 100)}...`);
    const startTime = Date.now();

    return new Promise((resolve, reject) => {
      const ffmpeg = spawn('ffmpeg', [
        '-y',                   // overwrite output
        '-i', input,            // input (URL or file path)
        '-vcodec', 'libx264',   // H.264 codec
        '-crf', '30',           // quality (18=high, 28=medium, 35=low)
        '-preset', 'ultrafast', // encoding speed (much faster on 2-core VPS)
        '-vf', 'scale=720:-2',  // resize to 720p (width), auto height
        '-acodec', 'aac',       // AAC audio (WhatsApp compatible)
        '-b:a', '128k',         // audio bitrate
        '-movflags', '+faststart', // optimize for streaming
        '-f', 'mp4',            // output format
        tmpOut,                 // output to temp file (not stdout)
      ], {
        stdio: ['ignore', 'ignore', 'pipe'], // only capture stderr for progress
      });

      let stderrLog = '';
      ffmpeg.stderr.on('data', (data) => {
        stderrLog += data.toString();
      });

      ffmpeg.on('error', (err) => {
        try { require('fs').unlinkSync(tmpOut); } catch { }
        reject(new Error(`FFmpeg tidak tersedia: ${err.message}`));
      });

      ffmpeg.on('close', (code) => {
        if (code !== 0) {
          try { require('fs').unlinkSync(tmpOut); } catch { }
          // Extract useful error from ffmpeg stderr
          const errLine = stderrLog.split('\n').filter(l => l.includes('Error') || l.includes('error')).pop() || `exit code ${code}`;
          return reject(new Error(`FFmpeg gagal: ${errLine}`));
        }

        const file = Bun.file(tmpOut);
        const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
        console.log(`[FFmpeg] Done! ${(file.size / 1024 / 1024).toFixed(1)} MB in ${elapsed}s`);

        resolve({
          __mediaFile: true,
          tmpFile: tmpOut,
          contentType: 'video/mp4',
          size: file.size,
        });
      });
    });
  }

  async _resolveMedia(media, mimePrefix) {
    // Buffer: small enough to keep in memory, convert directly
    if (Buffer.isBuffer(media)) {
      if (media.length > WuzapiClient.MAX_MEDIA_SIZE) {
        throw new Error(`❌ File terlalu besar: ${(media.length / 1024 / 1024).toFixed(1)} MB (max ${(WuzapiClient.MAX_MEDIA_SIZE / 1024 / 1024).toFixed(0)} MB)`);
      }
      return `data:${mimePrefix};base64,${media.toString('base64')}`;
    }

    // URL: check size first, then stream download to temp file
    if (typeof media === 'string' && media.startsWith('http')) {
      // Step 1: HEAD request to check file size BEFORE downloading
      try {
        const head = await fetch(media, {
          method: 'HEAD',
          headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' },
          signal: AbortSignal.timeout(10000),
        });
        const contentLength = parseInt(head.headers.get('content-length') || '0', 10);

        if (contentLength > WuzapiClient.MAX_MEDIA_SIZE) {
          throw new Error(`❌ File terlalu besar: ${(contentLength / 1024 / 1024).toFixed(1)} MB (max ${(WuzapiClient.MAX_MEDIA_SIZE / 1024 / 1024).toFixed(0)} MB). WhatsApp menolak file video >64MB.`);
        }

        if (contentLength > 0) {
          console.log(`[Media] Size check: ${(contentLength / 1024 / 1024).toFixed(1)} MB — OK`);
        }
      } catch (headErr) {
        // If HEAD error contains our size message, re-throw it
        if (headErr.message.includes('terlalu besar')) throw headErr;
        // Otherwise HEAD failed (some servers don't support it) — proceed with download
      }

      // Step 2: Stream download to temp file (zero JS heap)
      const tmpFile = `/tmp/wz_media_${Date.now()}_${Math.random().toString(36).slice(2)}`;
      try {
        const response = await fetch(media, {
          headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' },
          signal: AbortSignal.timeout(600000),
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);

        // Bun.write streams Response body to disk — zero JS memory allocation
        await Bun.write(tmpFile, response);

        const size = Bun.file(tmpFile).size;

        // Double-check actual file size after download
        if (size > WuzapiClient.MAX_MEDIA_SIZE) {
          try { require('fs').unlinkSync(tmpFile); } catch { }
          throw new Error(`❌ File terlalu besar: ${(size / 1024 / 1024).toFixed(1)} MB (max ${(WuzapiClient.MAX_MEDIA_SIZE / 1024 / 1024).toFixed(0)} MB). WhatsApp menolak file video >64MB.`);
        }

        const ct_header = response.headers.get('content-type') || mimePrefix;
        let ct = mimePrefix || ct_header;
        if (mimePrefix === 'application/octet-stream') ct = 'application/octet-stream';
        else if (mimePrefix.startsWith('audio/') && ct.includes('octet-stream')) ct = 'audio/mp4';

        console.log(`[Media] Downloaded ${(size / 1024 / 1024).toFixed(1)} MB to temp file`);

        // Return file descriptor — NOT the data, just the path
        return { __mediaFile: true, tmpFile, contentType: ct, size };
      } catch (err) {
        // Cleanup on error
        try { require('fs').unlinkSync(tmpFile); } catch { }
        throw new Error(err.message.includes('terlalu besar') ? err.message : `Gagal mendownload media dari URL: ${err.message}`);
      }
    }

    return media; // Assume it's already a Data URI string
  }

  // Force garbage collection after media operations
  _forceGC() {
    if (typeof Bun !== 'undefined') Bun.gc(true);
  }

  // Helper: wrap a media send method — handles both file descriptor and data URI
  async _sendMedia(path, mediaFieldName, mediaData, payload) {
    let tmpFile = null;

    try {
      // File descriptor from _resolveMedia → read from disk, convert to base64
      if (mediaData && typeof mediaData === 'object' && mediaData.__mediaFile) {
        tmpFile = mediaData.tmpFile;
        const ct = mediaData.contentType;

        // Read from temp file (Bun optimized, memory-mapped)
        let arrayBuf = await Bun.file(tmpFile).arrayBuffer();

        // Convert to base64, free binary immediately
        const b64 = Buffer.from(arrayBuf).toString('base64');
        arrayBuf = null;

        // Build data URI and add to payload
        payload[mediaFieldName] = `data:${ct};base64,${b64}`;
        mediaData = null;
      } else {
        // Already a data URI string
        payload[mediaFieldName] = mediaData;
        mediaData = null;
      }

      // Send as COMPLETE body (with Content-Length, no chunked encoding)
      let body = JSON.stringify(payload);
      payload = null;

      const res = await fetch(`${this.baseURL}${path}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(this.token ? { token: this.token } : {}),
        },
        body,
        signal: AbortSignal.timeout(300000),
      });
      body = null;

      const result = await res.json();
      if (!res.ok) {
        const errMsg = result?.error || result?.message || `HTTP ${res.status}`;
        throw new Error(`Wuzapi POST ${path} failed [${res.status}]: ${errMsg}`);
      }
      return result;
    } finally {
      // Always cleanup temp file and force GC
      if (tmpFile) {
        try { require('fs').unlinkSync(tmpFile); } catch { }
      }
      this._forceGC();
    }
  }

  async sendImage(to, image, caption = '', quoted = null, opts = {}) {
    const imgData = await this._resolveMedia(image, 'image/jpeg');
    let ContextInfo = quoted ? { StanzaId: quoted?.id || quoted?.data?.Id, Participant: quoted?.sender || quoted?.data?.sender } : null;
    return this._sendMedia('/chat/send/image', 'Image', imgData, {
      Phone: to, id: await getId(), Caption: caption,
      expiration: quoted?.expiration || 0, ContextInfo, ...opts,
    });
  }

  async sendAudio(to, audio, quoted = null, ptt = false, opts = {}) {
    const audioData = await this._resolveMedia(audio, 'audio/mp4');
    let ContextInfo = quoted ? { StanzaId: quoted?.id || quoted?.data?.Id, Participant: quoted?.sender || quoted?.data?.sender } : null;
    return this._sendMedia('/chat/send/audio', 'Audio', audioData, {
      Phone: to, id: await getId(), Ptt: ptt,
      expiration: quoted?.expiration || quoted?.data?.Expiration || 0, ContextInfo, ...opts,
    });
  }

  async sendDocument(to, doc, fileName = 'file-' + (+new Date), quoted = null, opts = {}) {
    const docData = await this._resolveMedia(doc, 'application/octet-stream');
    let ContextInfo = quoted ? { StanzaId: quoted?.id || quoted?.data?.Id, Participant: quoted?.sender || quoted?.data?.sender } : null;
    return this._sendMedia('/chat/send/document', 'Document', docData, {
      Phone: to, id: await getId(), FileName: fileName,
      expiration: quoted?.expiration || quoted?.data?.Expiration || 0, ContextInfo, ...opts,
    });
  }

  async sendVideo(to, video, caption = '', quoted = null, opts = {}) {
    let vidData;
    let fallbackText = null;

    try {
      vidData = await this._resolveMedia(video, 'video/mp4');

      // 16MB - 67MB -> Compress before sending
      if (vidData && vidData.size && vidData.size > 16 * 1024 * 1024) {
        console.log(`[Media] File ${(vidData.size / 1024 / 1024).toFixed(1)} MB > 16MB, compressing...`);
        const compressed = await this._compressVideo(vidData.tmpFile);
        
        // Delete the original uncompressed tmpFile to save space
        try { require('fs').unlinkSync(vidData.tmpFile); } catch {}
        vidData = compressed;
      }
    } catch (err) {
      // If file > 67MB AND input is a URL → Fallback to URL Hosting
      if (err.message.includes('terlalu besar') && typeof video === 'string' && video.startsWith('http')) {
        console.log(`[Media] File > 67MB. Menggunakan File Hosting fallback...`);
        try {
          const hostedUrl = await this._hostMedia(video, '.mp4');
          fallbackText = `*❌ File Terlalu Besar (>67MB)*\n\nVideo tidak dapat dikirim langsung ke WhatsApp. Silakan unduh melalui link sementara berikut (berlaku 1 jam):\n\n🔗 ${hostedUrl}\n\n${caption}`;
        } catch (hostErr) {
          throw new Error(`Gagal mendownload file untuk di-host: ${hostErr.message}`);
        }
      } else {
        throw err;
      }
    }

    let ContextInfo = quoted ? { StanzaId: quoted?.id || quoted?.data?.Id, Participant: quoted?.sender || quoted?.data?.sender } : null;
    
    if (fallbackText) {
      // Send as text message instead
      return this._post('/chat/send/text', {
        Phone: to, id: await getId(), Body: fallbackText,
        expiration: quoted?.expiration || quoted?.data?.Expiration || 0, ContextInfo, ...opts,
      });
    }

    return this._sendMedia('/chat/send/video', 'Video', vidData, {
      Phone: to, id: await getId(), Caption: caption,
      expiration: quoted?.expiration || quoted?.data?.Expiration || 0, ContextInfo, ...opts,
    });
  }

  async sendSticker(to, sticker, quoted = null, opts = {}) {
    const { IsStickerAi, packName, packPublisher, packId, ...restOpts } = opts;
    const hasExifOpts = IsStickerAi || packName || packPublisher || packId;

    // Step 1: If pack/AI opts provided, inject EXIF into the WebP file itself
    let stcData;
    if (hasExifOpts) {
      stcData = await this._addStickerExif(sticker, {
        isAiSticker: !!IsStickerAi,
        packName: packName || '', packPublisher: packPublisher || '', packId: packId || '',
      });
    } else {
      stcData = await this._resolveMedia(sticker, 'image/webp');
    }

    let ContextInfo = quoted ? { StanzaId: quoted?.id || quoted?.data?.Id, Participant: quoted?.sender || quoted?.data?.sender } : null;

    // Step 2: Also pass fields to Wuzapi API (sets protobuf flags)
    const payload = {
      Phone: to, id: await getId(),
      expiration: quoted?.expiration || quoted?.data?.Expiration || 0, ContextInfo, ...restOpts,
    };
    if (IsStickerAi) payload.IsStickerAi = true;
    if (packName) payload.PackName = packName;
    if (packPublisher) payload.PackPublisher = packPublisher;
    if (packId) payload.PackId = packId;

    return this._sendMedia('/chat/send/sticker', 'Sticker', stcData, payload);
  }

  /**
   * Inject EXIF metadata into a WebP sticker buffer (pack info + isAiSticker).
   * @param {Buffer|string} media - Sticker media (Buffer, data URI, or URL)
   * @param {object} meta - { isAiSticker, packName, packPublisher, packId }
   * @returns {string} Data URI with EXIF-injected WebP
   */
  async _addStickerExif(media, meta = {}) {
    let buf;
    if (Buffer.isBuffer(media)) {
      buf = media;
    } else if (typeof media === 'string' && media.startsWith('data:')) {
      buf = Buffer.from(media.split(',')[1], 'base64');
    } else if (typeof media === 'string' && media.startsWith('http')) {
      const res = await fetch(media, { signal: AbortSignal.timeout(60000) });
      if (!res.ok) throw new Error(`Failed to download sticker: HTTP ${res.status}`);
      buf = Buffer.from(await res.arrayBuffer());
    } else {
      throw new Error('Unsupported media type for sticker EXIF injection');
    }

    const stickerMeta = {};
    if (meta.packId) stickerMeta['sticker-pack-id'] = meta.packId;
    if (meta.packName) stickerMeta['sticker-pack-name'] = meta.packName;
    if (meta.packPublisher) stickerMeta['sticker-pack-publisher'] = meta.packPublisher;
    if (meta.isAiSticker) stickerMeta['is-ai-sticker'] = 1;

    // EXIF header: Little-Endian TIFF, 1 IFD entry with WA custom tag
    const hdr = Buffer.from([
      0x49, 0x49, 0x2A, 0x00, 0x08, 0x00, 0x00, 0x00,
      0x01, 0x00, 0x41, 0x57, 0x07, 0x00,
      0x00, 0x00, 0x00, 0x00, // count placeholder
      0x16, 0x00, 0x00, 0x00,
    ]);
    const jsonBuf = Buffer.from(JSON.stringify(stickerMeta), 'utf-8');
    hdr.writeUInt32LE(jsonBuf.length, 14);
    const exifBuf = Buffer.concat([hdr, jsonBuf]);

    const WebP = require('node-webpmux');
    const img = new WebP.Image();
    await img.load(buf);
    img.exif = exifBuf;
    const result = await img.save(null);
    return `data:image/webp;base64,${Buffer.from(result).toString('base64')}`;
  }

  async sendContact(to, contacts, quoted = null, opts = {}) {
    let ContextInfo = quoted ? { StanzaId: quoted?.id || quoted?.data?.Id, Participant: quoted?.sender || quoted?.data?.sender } : null;
    if (!Array.isArray(contacts)) {
      let number = contacts.split('waid=')[1].split(':')[0]?.trim() + '@s.whatsapp.net';
      let name = await this.getUser(number).then(d => d.data?.Users?.[number]?.FullName) || 'null';
      contacts = [{ vcard: contacts, name }];
    }
    return this._post("/chat/send/contact", {
      Phone: to,
      id: await getId(),
      contacts,
      expiration: quoted?.expiration || quoted?.data?.Expiration || 0,
      ContextInfo,
    });
  }

  async sendLocation(to, lat, lng, name = '', opts = {}) {
    return this._post('/chat/send/location', {
      Phone: to,
      id: await getId(),
      Latitude: lat,
      Longitude: lng,
      Name: name,
      ...opts,
    });
  }

  async react(to, msgID, emoji) {
    return this._post('/chat/react', {
      Phone: to,
      Body: emoji,
      Id: msgID,
    });
  }

  async sendEdit(to, messageId, newText) {
    // Strip @s.whatsapp.net for private chats (Wuzapi needs clean number)
    const cleanTo = to.replace(/@s\.whatsapp\.net$/i, '');
    return this._post('/chat/send/edit', {
      Phone: cleanTo,
      Id: messageId,
      Body: newText,
    });
  }

  /**
   * Send a poll message.
   * @param {string} to - JID of the recipient (group or private)
   * @param {string} header - The poll question/headline
   * @param {string[]} options - List of options (minimum 2)
   * @param {string} [messageId] - Optional message ID
   */
  async sendPoll(to, header, options) {
    return this._post('/chat/send/poll', {
      Group: to,
      Header: header,
      Options: options,
      Id: await getId()
    });
  }

  /**
   * Send presence status (typing, recording, etc.)
   * @param {string} to - Recipient JID
   * @param {'composing'|'recording'|'paused'} state - Presence state
   */
  async sendPresence(to, state) {
    return this._post('/chat/presence', {
      Phone: to,
      State: state,
      Media: '',
    });
  }

  // ─── Chat Operations ───────────────────────────────

  async markRead(msg) {
    // Use raw JIDs — whatsmeow needs the exact sender JID (may be LID format)
    // for read receipts to work correctly in LID-addressed groups
    return this._post('/chat/markread', {
      ChatPhone: msg.rawChat || msg.from,
      SenderPhone: msg.rawSender || msg.sender,
      Id: [msg.id],
    });
  }

  /**
   * Download a media message.
   * @param {object} message - The raw Protobuf message object (e.g., msg.quoted.message, or msg.raw.message)
   * @param {string} [mediaType='image'] - Optional fallback type if not auto-detected
   * @returns {Promise<Buffer|object>} - Returns the downloaded file Buffer, or the API response if failed.
   */
  async downloadMedia(message, mediaType = 'image') {
    let payload = message;

    // Auto-detect payload if user passed the full message wrapper
    if (message.imageMessage) { mediaType = 'image'; payload = message.imageMessage; }
    else if (message.videoMessage) { mediaType = 'video'; payload = message.videoMessage; }
    else if (message.audioMessage) { mediaType = 'audio'; payload = message.audioMessage; }
    else if (message.documentMessage) { mediaType = 'document'; payload = message.documentMessage; }
    else if (message.stickerMessage) { mediaType = 'sticker'; payload = message.stickerMessage; }

    const reqData = {
      Url: payload.url || payload.URL,
      DirectPath: payload.directPath,
      MediaKey: payload.mediaKey,
      Mimetype: payload.mimetype,
      FileEncSHA256: payload.fileEncSHA256,
      FileSHA256: payload.fileSHA256,
      FileLength: payload.fileLength,
    };

    const res = await this._post(`/chat/download${mediaType}`, reqData);

    // API Wrapper in user's Wuzapi fork might nest the real response in .data
    const actualData = res.data || res;

    // Check for base64 encoded string returned by wuzapi
    const b64Str = actualData.Data || actualData.data;
    if (typeof b64Str === 'string') {
      if (b64Str.includes(';base64,')) {
        return Buffer.from(b64Str.split(';base64,')[1], 'base64');
      }
      return Buffer.from(b64Str, 'base64');
    }

    return res;
  }

  // ─── Group Operations ──────────────────────────────

  async getGroupsList() {
    return this._get('/group/list');
  }

  async getGroupInfo(groupJID) {
    return this._get(`/group/info?groupJID=${groupJID}`);
  }

  async getGroupInviteLink(groupJID, reset = false) {
    return this._get(`/group/invitelink?groupJID=${groupJID}&reset=${reset}`);
  }

  async getGroupParticipants(groupJID) {
    const info = await this.getGroupInfo(groupJID);
    return info?.data?.Participants || [];
  }

  async groupKick(groupJID, participants = []) {
    return this._post('/group/updateparticipants', {
      GroupJID: groupJID,
      Phone: participants,
      Action: 'remove',
    });
  }

  async groupPromote(groupJID, participants = []) {
    return this._post('/group/updateparticipants', {
      GroupJID: groupJID,
      Phone: participants,
      Action: 'promote',
    });
  }

  async groupDemote(groupJID, participants = []) {
    return this._post('/group/updateparticipants', {
      GroupJID: groupJID,
      Phone: participants,
      Action: 'demote',
    });
  }

  // ─── User Operations ───────────────────────────────

  async isOnWhatsApp(phone) {
    return this._post('/user/check', { Phone: [phone] });
  }

  async getUser(phone) {
    return this._post('/user/info', { Phone: Array.isArray(phone) ? phone : [phone] });
  }

  async getProfilePicture(phone) {
    return this._post('/user/avatar', { Phone: phone });
  }

  async getContacts() {
    return this._get('/user/contacts');
  }

  async getMyInfo() {
    if (this._botInfoCache && Date.now() < this._botInfoExpiry) {
      return this._botInfoCache;
    }
    const result = await this._get('/user/info');
    this._botInfoCache = result;
    this._botInfoExpiry = Date.now() + 1800000; // 30 min
    return result;
  }

  async getUserLID(phone) {
    return this._get(`/user/lid/${phone}`);
  }

  // ─── Webhook ────────────────────────────────────────

  async setWebhook(webhookURL) {
    return this._post('/webhook', {
      WebhookURL: webhookURL,
    });
  }

  // ─── Internal HTTP helpers ──────────────────────────

  async _post(path, data = {}, _retries = 3) {
    try {
      const res = await this.http.post(path, data);
      return res.data;
    } catch (err) {
      const respData = err.response?.data;
      const errMsg = respData?.error || respData?.message || err.message;
      const status = err.response?.status || 'unknown';

      // Auto-retry on transient errors (SQLITE_BUSY, WA server 479, etc.)
      const isRetryable = errMsg.includes('SQLITE_BUSY') || errMsg.includes('database is locked') || errMsg.includes('cannot start a transaction') || errMsg.includes('error 479') || errMsg.includes('error 503');
      if (_retries > 0 && isRetryable) {
        const delay = (4 - _retries) * 1000; // 1s, 2s, 3s
        console.warn(`[Wuzapi] Transient error on ${path}, retrying in ${delay}ms... (${_retries} left)`);
        await new Promise(r => setTimeout(r, delay));
        return this._post(path, data, _retries - 1);
      }

      console.error(`[Wuzapi] POST ${path} [${status}] Error: ${errMsg}`, JSON.stringify(respData || {}).slice(0, 300));
      console.error(`[Wuzapi] Request data:`, JSON.stringify(data).slice(0, 200));
      throw new Error(`Wuzapi POST ${path} failed [${status}]: ${errMsg}`);
    }
  }

  /**
   * TRUE streaming media POST — file is read from disk in 3MB chunks,
   * base64-encoded per chunk, and streamed directly into the HTTP body.
   * The full base64 string NEVER exists in JS heap.
   * Peak RAM: ~6 MB regardless of file size.
   */
  async _postMediaStream(path, payload, mediaField, tmpFile, contentType, _retries = 3) {
    const encoder = new TextEncoder();
    const self = this;

    try {
      // Build JSON prefix: {"Phone":"xxx","Caption":"yyy" ...
      const jsonPrefix = JSON.stringify(payload);
      // Remove closing }, add media field start
      const prefix = jsonPrefix.slice(0, -1) +
        (jsonPrefix.length > 2 ? ',' : '') +
        '"' + mediaField + '":"data:' + contentType + ';base64,';

      const stream = new ReadableStream({
        async start(controller) {
          // Write JSON prefix
          controller.enqueue(encoder.encode(prefix));

          // Stream file → base64 in chunks of 3MB (multiple of 3 for correct base64)
          const CHUNK_SIZE = 3 * 1024 * 1024;
          const file = Bun.file(tmpFile);
          const fileStream = file.stream();
          const reader = fileStream.getReader();
          let leftover = new Uint8Array(0);

          while (true) {
            const { done, value } = await reader.read();

            if (done) {
              if (leftover.length > 0) {
                controller.enqueue(encoder.encode(Buffer.from(leftover).toString('base64')));
              }
              break;
            }

            // Combine with leftover to ensure chunks are multiples of 3 bytes
            const combined = new Uint8Array(leftover.length + value.length);
            combined.set(leftover);
            combined.set(value, leftover.length);

            const usable = combined.length - (combined.length % 3);
            if (usable > 0) {
              for (let i = 0; i < usable; i += CHUNK_SIZE) {
                const end = Math.min(i + CHUNK_SIZE, usable);
                const chunk = combined.slice(i, end);
                controller.enqueue(encoder.encode(Buffer.from(chunk).toString('base64')));
              }
            }
            leftover = combined.slice(usable);
          }

          // Close JSON: "}
          controller.enqueue(encoder.encode('"}'));
          controller.close();
        }
      });

      const res = await fetch(`${self.baseURL}${path}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(self.token ? { token: self.token } : {}),
        },
        body: stream,
        signal: AbortSignal.timeout(300000),
      });

      const result = await res.json();

      if (!res.ok) {
        const errMsg = result?.error || result?.message || `HTTP ${res.status}`;
        throw { response: { data: result, status: res.status }, message: errMsg };
      }

      console.log(`[Media] Streamed ${mediaField} successfully`);
      return result;
    } catch (err) {
      const respData = err.response?.data;
      const errMsg = respData?.error || respData?.message || err.message || String(err);
      const status = err.response?.status || 'unknown';

      const isRetryable = errMsg.includes('SQLITE_BUSY') || errMsg.includes('database is locked') || errMsg.includes('error 479') || errMsg.includes('error 503');
      if (_retries > 0 && isRetryable) {
        const delay = (4 - _retries) * 1000;
        console.warn(`[Wuzapi] Transient error on ${path}, retrying in ${delay}ms... (${_retries} left)`);
        await new Promise(r => setTimeout(r, delay));
        return this._postMediaStream(path, payload, mediaField, tmpFile, contentType, _retries - 1);
      }

      console.error(`[Wuzapi] POST ${path} [${status}] Error: ${errMsg}`);
      throw new Error(`Wuzapi POST ${path} failed [${status}]: ${errMsg}`);
    } finally {
      // Always cleanup temp file
      try { require('fs').unlinkSync(tmpFile); } catch { }
    }
  }

  async _get(path) {
    try {
      const res = await this.http.get(path);
      return res.data;
    } catch (err) {
      const msg = err.response?.data?.message || err.message;
      throw new Error(`Wuzapi GET ${path} failed: ${msg}`);
    }
  }
  /**
   * Cleanup resources when this client is no longer needed (jadibot removed).
   */
  destroy() {
    // Cancel any pending requests
    if (this.http) {
      this.http = null;
    }
    this._botInfoCache = null;
  }
}

module.exports = WuzapiClient;
