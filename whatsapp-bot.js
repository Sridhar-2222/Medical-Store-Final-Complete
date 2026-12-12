// =====================================================================
// whatsapp-bot.js — Medical Store bill bot (WhatsApp + web).
// Bill photo -> Gemini 2.5 Flash -> catalog gate -> stock ledger.
// See README.md for setup and the command list.
// =====================================================================

'use strict';

require('dotenv').config();
const crypto = require('crypto');
const path = require('path');
const express = require('express');
const cors = require('cors');
const multer = require('multer');
const pino = require('pino');
const qrcode = require('qrcode-terminal');
const {
  default: makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  downloadMediaMessage,
  fetchLatestBaileysVersion,
} = require('@whiskeysockets/baileys');
const { createClient } = require('@supabase/supabase-js');
const { createBillService, BillReadError } = require('./lib/billService');

// ---------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------
const PORT = Number(process.env.PORT) || 10000;
const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY;
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
const ALLOWED_NUMBERS = new Set(
  (process.env.ALLOWED_NUMBERS || '')
    .split(',')
    .map((s) => s.replace(/\D/g, ''))
    .filter(Boolean),
);
const WEB_PIN = process.env.WEB_PIN || '';
const WA_AUTH_DIR = process.env.WA_AUTH_DIR || 'auth_info_final';
const ENABLE_WHATSAPP = process.env.ENABLE_WHATSAPP !== 'false';

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_MESSAGE_AGE_SECONDS = 600;
const SUPPORTED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf']);

const missing = [
  ['SUPABASE_URL', SUPABASE_URL],
  ['SUPABASE_SERVICE_ROLE_KEY', SUPABASE_SERVICE_KEY],
  ['GEMINI_API_KEY', GEMINI_API_KEY],
].filter(([, v]) => !v);
if (missing.length) {
  console.error(`Missing environment variables: ${missing.map(([k]) => k).join(', ')}. See .env.example.`);
  process.exit(1);
}

const logger = pino({ level: process.env.LOG_LEVEL || 'warn' });
const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const bills = createBillService({ supabase, geminiApiKey: GEMINI_API_KEY });

function userErrorText(err) {
  if (err instanceof BillReadError) return `❌ ${err.userMessage}`;
  return '⚠️ Something went wrong on the server. Try again in a minute.';
}

// ---------------------------------------------------------------------
// Web app + API
// ---------------------------------------------------------------------
const app = express();
app.use(cors());
app.use(express.json({ limit: '100kb' }));

function safeEqual(a, b) {
  const ab = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  return ab.length === bb.length && crypto.timingSafeEqual(ab, bb);
}

function requirePin(req, res, next) {
  if (!WEB_PIN || safeEqual(req.get('x-pin') || '', WEB_PIN)) return next();
  return res.status(401).json({ success: false, error: 'Wrong or missing PIN.' });
}

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_FILE_BYTES, files: 1 } });

app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'index.html')));
app.get('/health', (req, res) => res.send('Medical Bot Running ✅'));
app.get('/api/config', (req, res) => res.json({ pinRequired: Boolean(WEB_PIN) }));

app.post('/api/upload-bill', requirePin, (req, res) => {
  upload.single('bill')(req, res, async (uploadErr) => {
    if (uploadErr) {
      const tooBig = uploadErr.code === 'LIMIT_FILE_SIZE';
      return res.status(tooBig ? 413 : 400).json({ success: false, error: tooBig ? 'File is larger than 10 MB.' : uploadErr.message });
    }
    if (!req.file) return res.status(400).json({ success: false, error: 'Choose a bill photo or PDF.' });
    const mimeType = (req.file.mimetype || '').toLowerCase();
    if (!SUPPORTED_MIME.has(mimeType)) {
      return res.status(415).json({ success: false, error: 'Use a JPG, PNG, WebP, HEIC photo or a PDF.' });
    }
    try {
      const result = await bills.processBill({
        source: 'web',
        chatKey: 'web',
        base64: req.file.buffer.toString('base64'),
        mimeType,
        caption: typeof req.body.type === 'string' ? req.body.type : '',
      });
      res.json({ success: true, ...result });
    } catch (err) {
      console.error(`web upload failed: ${err.message}`);
      res.status(err instanceof BillReadError ? 422 : 500).json({ success: false, error: userErrorText(err) });
    }
  });
});

app.post('/api/command', requirePin, async (req, res) => {
  try {
    const text = typeof req.body.text === 'string' ? req.body.text : '';
    const reply = await bills.handleCommand('web', text);
    res.json({ success: true, reply: reply || 'Unknown command. Send HELP to see the commands.' });
  } catch (err) {
    console.error(`web command failed: ${err.message}`);
    res.status(500).json({ success: false, error: userErrorText(err) });
  }
});

app.get('/api/medicines', requirePin, async (req, res) => {
  const { data, error } = await supabase.from('medicines').select('*').order('updated_at', { ascending: false });
  if (error) return res.status(500).json({ success: false, error: error.message });
  res.json(data || []);
});

app.get('/api/low-stock', requirePin, async (req, res) => {
  const { data, error } = await supabase.from('medicines').select('*').lt('quantity', 10);
  if (error) return res.status(500).json({ success: false, error: error.message });
  res.json(data || []);
});

app.get('/api/top-sellers', requirePin, async (req, res) => {
  try {
    res.json(await bills.topSellers(20));
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ---------------------------------------------------------------------
// WhatsApp
// ---------------------------------------------------------------------
const recentIds = new Map(); // message id -> timestamp (bot's own sends + already handled)
function remember(id) {
  if (!id) return;
  recentIds.set(id, Date.now());
  if (recentIds.size > 2000) {
    const cutoff = Date.now() - 3600 * 1000;
    for (const [k, t] of recentIds) if (t < cutoff) recentIds.delete(k);
  }
}

function digits(jid) {
  return String(jid || '').split('@')[0].split(':')[0].replace(/\D/g, '');
}

function maskNumber(d) {
  return d.length > 4 ? `${'*'.repeat(d.length - 4)}${d.slice(-4)}` : d;
}

function unwrapMessage(message) {
  let m = message;
  for (let i = 0; i < 5 && m; i++) {
    const inner =
      (m.ephemeralMessage && m.ephemeralMessage.message) ||
      (m.viewOnceMessage && m.viewOnceMessage.message) ||
      (m.viewOnceMessageV2 && m.viewOnceMessageV2.message) ||
      (m.documentWithCaptionMessage && m.documentWithCaptionMessage.message);
    if (!inner) break;
    m = inner;
  }
  return m || {};
}

/** Phone-number identity of the sender, used as the chat key and for the allowlist. */
function senderIds(msg) {
  const k = msg.key;
  return [k.senderPn, k.participantPn, k.remoteJidAlt, k.remoteJid, k.participant].map(digits).filter(Boolean);
}

function isAuthorized(sock, msg) {
  const jid = msg.key.remoteJid || '';
  if (jid.endsWith('@g.us') || jid.endsWith('@broadcast') || jid.endsWith('@newsletter')) return false;
  if (msg.key.fromMe) {
    // Only the owner's own "Message yourself" chat, never chats with customers.
    const self = [sock.user && sock.user.id, sock.user && sock.user.lid].map(digits).filter(Boolean);
    return self.includes(digits(jid));
  }
  return senderIds(msg).some((d) => ALLOWED_NUMBERS.has(d));
}

function chatKeyFor(msg) {
  const id = senderIds(msg)[0] || msg.key.remoteJid;
  return `wa:${crypto.createHash('sha256').update(id).digest('hex').slice(0, 24)}`;
}

async function sendText(sock, jid, text, quoted) {
  const sent = await sock.sendMessage(jid, { text }, quoted ? { quoted } : undefined);
  if (sent && sent.key) remember(sent.key.id);
}

async function handleMessage(sock, msg) {
  if (!msg.message || !msg.key || !msg.key.id) return;
  if (recentIds.has(msg.key.id)) return;
  remember(msg.key.id);

  const ts = Number(msg.messageTimestamp || 0);
  if (ts && Date.now() / 1000 - ts > MAX_MESSAGE_AGE_SECONDS) return;

  const content = unwrapMessage(msg.message);
  const media = content.imageMessage || content.documentMessage;
  const text = content.conversation || (content.extendedTextMessage && content.extendedTextMessage.text) || '';

  if (!isAuthorized(sock, msg)) {
    if (media && !msg.key.fromMe) {
      console.warn(`Ignored bill from ${maskNumber(senderIds(msg)[0] || '')}: add the full number to ALLOWED_NUMBERS to allow it.`);
    }
    return;
  }

  const jid = msg.key.remoteJid;
  const chatKey = chatKeyFor(msg);

  try {
    if (media) {
      const mimeType = String(media.mimetype || '').split(';')[0].trim().toLowerCase();
      if (!SUPPORTED_MIME.has(mimeType)) {
        await sendText(sock, jid, 'Send the bill as a photo or PDF.', msg);
        return;
      }
      if (Number(media.fileLength || 0) > MAX_FILE_BYTES) {
        await sendText(sock, jid, 'File is larger than 10 MB. Send a photo instead.', msg);
        return;
      }
      await sendText(sock, jid, '📄 Reading bill…', msg);
      const buffer = await downloadMediaMessage(msg, 'buffer', {}, { logger, reuploadRequest: sock.updateMediaMessage });
      const result = await bills.processBill({
        source: 'whatsapp',
        chatKey,
        base64: buffer.toString('base64'),
        mimeType,
        caption: media.caption || '',
      });
      await sendText(sock, jid, result.reply, msg);
      return;
    }

    if (text) {
      const answer = await bills.handleCommand(chatKey, text);
      if (answer) await sendText(sock, jid, answer, msg);
    }
  } catch (err) {
    console.error(`message handling failed: ${err.message}`);
    await sendText(sock, jid, userErrorText(err), msg).catch(() => {});
  }
}

async function startBot() {
  const { state, saveCreds } = await useMultiFileAuthState(WA_AUTH_DIR);
  let version;
  try {
    ({ version } = await fetchLatestBaileysVersion());
  } catch {
    version = undefined;
  }

  const sock = makeWASocket({
    auth: state,
    version,
    logger,
    browser: ['Medical Store', 'Chrome', '1.0'],
    markOnlineOnConnect: false,
    syncFullHistory: false,
  });

  sock.ev.on('creds.update', saveCreds);
  sock.ev.on('connection.update', ({ connection, lastDisconnect, qr }) => {
    if (qr) {
      console.log('\n🔳 SCAN THIS QR: WhatsApp > Settings > Linked Devices > Link a Device\n');
      qrcode.generate(qr, { small: true });
    }
    if (connection === 'open') {
      console.log(
        `✅ WHATSAPP CONNECTED. Allowed staff numbers: ${ALLOWED_NUMBERS.size}. Owner can also use "Message yourself".`,
      );
    }
    if (connection === 'close') {
      const code = lastDisconnect && lastDisconnect.error && lastDisconnect.error.output
        ? lastDisconnect.error.output.statusCode
        : undefined;
      if (code === DisconnectReason.loggedOut) {
        console.error(`WhatsApp logged out. Delete the "${WA_AUTH_DIR}" folder and restart to scan a new QR.`);
        return;
      }
      console.warn(`WhatsApp connection closed (${code ?? 'unknown'}). Reconnecting in 3 s…`);
      setTimeout(() => startBot().catch((e) => console.error(`reconnect failed: ${e.message}`)), 3000);
    }
  });

  sock.ev.on('messages.upsert', async ({ messages }) => {
    for (const msg of messages || []) {
      await handleMessage(sock, msg);
    }
  });
}

app.listen(PORT, () => console.log(`Web app: http://localhost:${PORT}`));
if (ENABLE_WHATSAPP) {
  startBot().catch((err) => console.error(`WhatsApp start failed: ${err.message}`));
}
