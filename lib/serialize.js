'use strict';

const config = require('../config');

/**
 * Serialize raw webhook payload from wuzapi to a standardized message object.
 *
 * Wuzapi webhook format:
 * {
 *   "jsonData": "{\"type\":\"Message\",\"event\":{...}}",
 *   "userID": "...",
 *   "instanceName": "..."
 * }
 *
 * Actual event.Info structure (from wuzapi debug):
 * {
 *   "Chat": "120363424683603095@g.us",     // Direct string, NOT nested object
 *   "Sender": "227204004900968@lid",        // LID format (linked ID)
 *   "SenderAlt": "6288294961496@s.whatsapp.net",  // Real phone JID!
 *   "IsFromMe": false,
 *   "IsGroup": true,
 *   "ID": "ACC0D328...",
 *   "PushName": "Username",
 *   "Timestamp": "2026-03-22T10:11:00Z",
 *   "Type": "text",
 *   ...
 * }
 *
 * event.Message structure:
 * {
 *   "conversation": "Hello",                // lowercase keys (protobuf)
 *   "extendedTextMessage": { "text": "..." },
 *   "imageMessage": { "caption": "...", "mimetype": "..." },
 *   ...
 * }
 */
async function serialize(webhookBody) {
  const msg = {};

  // ─── Parse wuzapi webhook wrapper ───────────────

  let parsed;
  if (typeof webhookBody.jsonData === 'string') {
    try {
      parsed = JSON.parse(webhookBody.jsonData);
    } catch {
      msg.isMessage = false;
      msg.error = 'Failed to parse jsonData';
      return msg;
    }
  } else if (webhookBody.type) {
    // Direct format (fallback)
    parsed = webhookBody;
  } else {
    msg.isMessage = false;
    return msg;
  }

  msg.raw = parsed;
  msg.webhookUserID = webhookBody.userID || '';
  msg.instanceName = webhookBody.instanceName || '';
  msg.type = parsed.type || 'unknown';

  // Only process Message type events
  if (msg.type !== 'Message') {
    msg.isMessage = false;
    return msg;
  }

  msg.isMessage = true;
  const event = parsed.event || {};
  const info = event.Info || {};
  let message = event.Message || {};

  // ─── Unwrap WA Web / Multi-device wrappers ─────
  // WA Web and linked devices wrap the real message inside various containers
  if (message.deviceSentMessage?.message) {
    message = message.deviceSentMessage.message;
  }
  if (message.ephemeralMessage?.message) {
    message = message.ephemeralMessage.message;
  }
  if (message.viewOnceMessage?.message) {
    message = message.viewOnceMessage.message;
  }
  if (message.viewOnceMessageV2?.message) {
    message = message.viewOnceMessageV2.message;
  }
  if (message.documentWithCaptionMessage?.message) {
    message = message.documentWithCaptionMessage.message;
  }
  if (message.editedMessage?.message) {
    message = message.editedMessage.message;
  }

  // ─── Basic Info ──────────────────────────────────

  msg.id = info.ID || info.Id || '';
  msg.isLeena = (info.ID || info.Id || '')?.startsWith('LEENA') || false;
  msg.timestamp = info.Timestamp || Date.now();
  msg.pushName = info.PushName || '';
  msg.messageInfoType = info.Type || ''; // "text", "media", etc.

  // ─── Chat (from) ────────────────────────────────
  // Wuzapi sends Info.Chat as a direct string JID
  // For groups: "120363424683603095@g.us" (usable as-is)
  // For private: may be LID like "227204004900968@lid" (NOT usable for sending!)
  // WA Web may add device suffix like "6288xxx:63@s.whatsapp.net" — MUST strip ":XX"
  const rawChat = info.Chat || '';
  const senderAlt = info.SenderAlt || '';

  // Preserve raw JIDs for markRead (whatsmeow needs exact JID including LID)
  msg.rawChat = rawChat;
  msg.rawSender = info.Sender || '';

  // Helper: strip device part from JID (e.g. "62888:63@s.whatsapp.net" -> "62888@s.whatsapp.net")
  const stripDevice = (jid) => jid.replace(/:\d+@/, '@');

  if (rawChat.endsWith('@g.us')) {
    // Group chat — use group JID directly
    msg.from = rawChat;
  } else if (rawChat.endsWith('@lid') && senderAlt && senderAlt.includes('@s.whatsapp.net')) {
    // Private chat with LID — use SenderAlt (real phone JID) for reply
    msg.from = stripDevice(senderAlt);
  } else if (rawChat.endsWith('@s.whatsapp.net')) {
    // Normal private chat JID — strip device suffix if present
    msg.from = stripDevice(rawChat);
  } else if (senderAlt && senderAlt.includes('@s.whatsapp.net')) {
    // Fallback to SenderAlt
    msg.from = stripDevice(senderAlt);
  } else {
    // Last resort: strip @lid and make it @s.whatsapp.net
    msg.from = rawChat.replace(/@lid$/, '@s.whatsapp.net') || rawChat;
  }

  // ─── Group detection ────────────────────────────
  msg.isGroup = info.IsGroup || (typeof rawChat === 'string' && rawChat.endsWith('@g.us')) || false;
  msg.isFromMe = info.IsFromMe || false;

  // ─── Sender ─────────────────────────────────────
  // Wuzapi may send Sender as LID (e.g. "227204004900968@lid")
  // The real phone JID is in SenderAlt (e.g. "6288294961496@s.whatsapp.net")
  const rawSender = info.Sender || '';

  // Parse LID (Linked Device ID) if available
  msg.lid = '';
  if (rawSender.endsWith('@lid')) {
    msg.lid = stripDevice(rawSender);
  } else if (senderAlt.endsWith('@lid')) {
    msg.lid = stripDevice(senderAlt);
  }

  // Prefer SenderAlt (real phone) over Sender (LID)
  if (senderAlt && senderAlt.includes('@s.whatsapp.net')) {
    msg.sender = stripDevice(senderAlt);
    msg.senderNumber = stripDevice(senderAlt).split('@')[0];
  } else if (rawSender && !rawSender.endsWith('@lid')) {
    msg.sender = stripDevice(rawSender);
    msg.senderNumber = stripDevice(rawSender).split('@')[0];
  } else if (rawSender) {
    // LID sender without alt — use raw
    msg.sender = rawSender;
    msg.senderNumber = rawSender.split('@')[0];
  } else {
    msg.sender = '';
    msg.senderNumber = '';
  }

  // ─── Message Body ───────────────────────────────

  msg.body = '';
  msg.messageType = 'unknown';

  // Wuzapi uses lowercase protobuf field names
  if (message.conversation) {
    msg.body = message.conversation;
    msg.messageType = 'conversation';
  } else if (message.extendedTextMessage?.text) {
    msg.body = message.extendedTextMessage.text;
    msg.messageType = 'extendedText';
  } else if (message.imageMessage) {
    msg.body = message.imageMessage.caption || '';
    msg.messageType = 'image';
    msg.media = {
      mimetype: message.imageMessage.mimetype,
      url: message.imageMessage.url,
    };
  } else if (message.videoMessage) {
    msg.body = message.videoMessage.caption || '';
    msg.messageType = 'video';
    msg.media = {
      mimetype: message.videoMessage.mimetype,
      url: message.videoMessage.url,
    };
  } else if (message.audioMessage) {
    msg.body = '';
    msg.messageType = 'audio';
    msg.media = {
      mimetype: message.audioMessage.mimetype,
      url: message.audioMessage.url,
      ptt: message.audioMessage.ptt || false,
    };
  } else if (message.documentMessage) {
    msg.body = message.documentMessage.title || message.documentMessage.fileName || '';
    msg.messageType = 'document';
    msg.media = {
      mimetype: message.documentMessage.mimetype,
      url: message.documentMessage.url,
      fileName: message.documentMessage.fileName,
    };
  } else if (message.stickerMessage) {
    msg.body = '';
    msg.messageType = 'sticker';
    msg.media = {
      mimetype: message.stickerMessage.mimetype,
      url: message.stickerMessage.url,
    };
  } else if (message.contactMessage) {
    msg.body = message.contactMessage.displayName || '';
    msg.messageType = 'contact';
  } else if (message.locationMessage) {
    msg.body = message.locationMessage.name || '';
    msg.messageType = 'location';
    msg.location = {
      latitude: message.locationMessage.degreesLatitude,
      longitude: message.locationMessage.degreesLongitude,
    };
  }

  // ─── Command Parsing ────────────────────────────
  
  
// ─── Database Fetch & Auto-Register ───────────
  let groupData = null;
  if (msg.isGroup && global.mongoDB) {
    groupData = await global.mongoDB.getGroup(msg.from);
    // Auto-fetch group name if it's empty (newly registered in DB)
    if (groupData && !groupData.name) {
      try {
        const meta = await global.groupCache.get(msg.from, conn);
        if (meta) {
          const name = meta.Name || meta.GroupName || meta.Subject || 'Unknown Group';
          groupData.name = name;
          if (global.Mongo_System?.groups) {
            await global.mongoDB.updateGroup(msg.from, { name });
          }
        }
      } catch (err) {
        console.log(chalk.yellow(`[Handler] Failed to auto-fetch group name for ${msg.from}: ${err.message}`));
      }
    }
  }



  const prefix = groupData?.prefix || config.bot.prefix;
  msg.prefix = prefix;
  msg.groupData = groupData;

  const body = (msg.body || '').trim();
  msg.isCommand = body.startsWith(prefix) && body.length > prefix.length && !/\s/.test(body[prefix.length]);

  if (msg.isCommand) {
    const withoutPrefix = body.slice(prefix.length).trim();
    const parts = withoutPrefix.split(/\s+/);
    msg.command = parts[0].toLowerCase();
    msg.args = parts.slice(1);
    msg.text = parts.slice(1).join(' ');
  } else {
    msg.command = '';
    msg.args = [];
    msg.text = body;
  }

  // ─── Quoted Message ─────────────────────────────

  const contextInfo =
    message.extendedTextMessage?.contextInfo ||
    message.imageMessage?.contextInfo ||
    message.videoMessage?.contextInfo ||
    message.documentMessage?.contextInfo ||
    null;

  if (contextInfo?.quotedMessage) {
    msg.quoted = {
      id: contextInfo.stanzaId || contextInfo.stanzaID || contextInfo.StanzaId || contextInfo.StanzaID || '',
      isLeena: (contextInfo.stanzaId || contextInfo.stanzaID || contextInfo.StanzaId || contextInfo.StanzaID || '')?.startsWith('LEENA') || false,
      sender: contextInfo.participant || contextInfo.Participant || '',
      message: contextInfo.quotedMessage,
      body:
        contextInfo.quotedMessage.conversation ||
        contextInfo.quotedMessage.extendedTextMessage?.text ||
        contextInfo.quotedMessage.imageMessage?.caption ||
        contextInfo.quotedMessage.videoMessage?.caption ||
        contextInfo.quotedMessage.documentMessage?.caption ||
        '',
    };
  } else {
    msg.quoted = null;
  }

  // ─── Mentioned JIDs ─────────────────────────────

  msg.mentionedJids = contextInfo?.mentionedJID || [];

  // ─── Owner check ────────────────────────────────

  // config.bot.owner is now an array of numbers
  msg.isOwner = config.bot.owner.includes(msg.senderNumber) || msg.isFromMe;

  return msg;
}

module.exports = { serialize };
