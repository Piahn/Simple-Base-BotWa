'use strict';

const axios = require('axios');
const http = require('http');
const https = require('https');
const crypto = require('crypto');

// Shared keep-alive agents (reuse TCP connections)
const httpAgent = new http.Agent({ keepAlive: true, maxSockets: 10, keepAliveMsecs: 30000 });
const httpsAgent = new https.Agent({ keepAlive: true, maxSockets: 10, keepAliveMsecs: 30000 });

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
      timeout: 15000,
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
      Subscribe: ['Message', 'ReadReceipt', 'Presence', 'ChatPresence'],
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
    // Support: sendText(to, text, opts) without quoted
    if (quoted && typeof quoted === 'object' && !quoted.id && !quoted.data?.Id) {
      opts = quoted;
      quoted = null;
    }

    const { typing, ...wuzapiOpts } = opts;

    // Typing effect combo (Bot-side effect)
    if (typing) {
      await this.sendPresence(to, 'composing').catch(() => { });
      // Wait roughly 50ms per character, capped between 500ms and 3000ms
      const delay = Math.min(Math.max(text.length * 50, 500), 3000);
      await new Promise(r => setTimeout(r, delay));
    }

    const payload = {
      Phone: to,
      id: await getId(),
      Body: text,
      ...wuzapiOpts, // Passes AI: true, etc., to Wuzapi
    };

    // Add reply context if quoted message provided
    const quotedId = quoted?.id || quoted?.data?.Id;
    if (quotedId) {
      // Resolve bot phone with TTL cache (30 min)
      if (!this.phone || Date.now() > this._phoneCacheExpiry) {
        try {
          const st = await this.getStatus();
          if (st?.data?.jid) {
            this.phone = st.data.jid.split('@')[0];
            this._phoneCacheExpiry = Date.now() + 1800000; // 30 min
          }
        } catch (e) { }
      }

      let participant = quoted?.sender || quoted?.rawSender;
      // If no sender in quoted (meaning it's the bot's own sent message response)
      if (!participant && quoted?.data?.Id) {
        participant = this.phone ? `${this.phone}@s.whatsapp.net` : to;
      }

      payload.ContextInfo = {
        StanzaID: quotedId,
        Participant: participant,
      };
    }

    return this._post('/chat/send/text', payload);
  }

  // Helper to auto-download http URLs and format them as base64 Data URIs
  async _resolveMedia(media, mimePrefix) {
    if (Buffer.isBuffer(media)) {
      return `data:${mimePrefix};base64,${media.toString('base64')}`;
    }
    if (typeof media === 'string' && media.startsWith('http')) {
      try {
        const res = await axios.get(media, {
          responseType: 'arraybuffer',
          headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) width/800' }
        });
        const buf = Buffer.from(res.data);
        let ct = mimePrefix || res.headers['content-type'];
        if (mimePrefix === 'application/octet-stream') ct = 'application/octet-stream';
        else if (mimePrefix.startsWith('audio/') && ct.includes('octet-stream')) ct = 'audio/mp4';
        return `data:${ct};base64,${buf.toString('base64')}`;
      } catch (err) {
        throw new Error(`Gagal mendownload media dari URL: ${err.message}`);
      }
    }
    return media; // Assume it's already a Data URI
  }

  async sendImage(to, image, caption = '', opts = {}) {
    const imgData = await this._resolveMedia(image, 'image/jpeg');
    return this._post('/chat/send/image', {
      Phone: to,
      id: await getId(),
      Image: imgData,
      Caption: caption,
      ...opts,
    });
  }

  async sendAudio(to, audio, ptt = false, opts = {}) {
    const audioData = await this._resolveMedia(audio, 'audio/mp4');
    return this._post('/chat/send/audio', {
      Phone: to,
      id: await getId(),
      Audio: audioData,
      Ptt: ptt,
      ...opts,
    });
  }

  async sendDocument(to, doc, fileName = 'file', opts = {}) {
    // Wuzapi VERY strictly checks exactly "data:application/octet-stream"
    const docData = await this._resolveMedia(doc, 'application/octet-stream');
    return this._post('/chat/send/document', {
      Phone: to,
      id: await getId(),
      Document: docData,
      FileName: fileName,
      ...opts,
    });
  }

  async sendVideo(to, video, caption = '', opts = {}) {
    const vidData = await this._resolveMedia(video, 'video/mp4');
    return this._post('/chat/send/video', {
      Phone: to,
      id: await getId(),
      Video: vidData,
      Caption: caption,
      ...opts,
    });
  }

  async sendSticker(to, sticker, opts = {}) {
    const stcData = await this._resolveMedia(sticker, 'image/webp');
    return this._post('/chat/send/sticker', {
      Phone: to,
      id: await getId(),
      Sticker: stcData,
      ...opts,
    });
  }

  async sendContact(to, vcard, name, opts = {}) {
    return this._post('/chat/send/contact', {
      Phone: to,
      id: await getId(),
      Vcard: vcard,
      Name: name,
      ...opts,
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
    return this._post('/group/participants', {
      GroupJID: groupJID,
      Participants: participants,
      Action: 'remove',
    });
  }

  async groupPromote(groupJID, participants = []) {
    return this._post('/group/participants', {
      GroupJID: groupJID,
      Participants: participants,
      Action: 'promote',
    });
  }

  async groupDemote(groupJID, participants = []) {
    return this._post('/group/participants', {
      GroupJID: groupJID,
      Participants: participants,
      Action: 'demote',
    });
  }

  // ─── User Operations ───────────────────────────────

  async isOnWhatsApp(phone) {
    return this._post('/user/check', { Phone: [phone] });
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

  async _get(path) {
    try {
      const res = await this.http.get(path);
      return res.data;
    } catch (err) {
      const msg = err.response?.data?.message || err.message;
      throw new Error(`Wuzapi GET ${path} failed: ${msg}`);
    }
  }
}

module.exports = WuzapiClient;
