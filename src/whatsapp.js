/**
 * WhatsApp bağlantısı (Baileys) — QR ilə giriş, sessiyanın saxlanması,
 * avtomatik yenidən qoşulma. Köhnə layihənin davranışı qorunub:
 *  - sessiya diskdə saxlanılır, restartdan sonra QR tələb olunmur
 *  - QR skan olunandan sonrakı 515 "restartRequired" düzgün idarə olunur
 *  - şəbəkə qırılsa eksponensial backoff ilə yenidən qoşulur
 *  - telefondan "çıxış" (401) olarsa sessiya silinir və yeni QR yaradılır
 */
const {
  default: makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion,
  makeCacheableSignalKeyStore,
} = require('@whiskeysockets/baileys');
const pino = require('pino');
const fs = require('fs');
const path = require('path');
const QRCode = require('qrcode');
const log = require('./log');
const handler = require('./handler');
const config = require('../config');

const SESSIONS_ROOT = config.sessionsDir
  ? path.resolve(config.sessionsDir)
  : path.join(__dirname, '..', 'sessions');

/**
 * Köhnə layihənin sessiyası (sessions/<nömrə>/creds.json) varsa onu istifadə
 * edir ki, yenidən QR skan etmək lazım olmasın. Yoxdursa sessions/auth.
 */
function resolveAuthDir() {
  fs.mkdirSync(SESSIONS_ROOT, { recursive: true });
  const hasCreds = (d) => fs.existsSync(path.join(d, 'creds.json'));
  const own = path.join(SESSIONS_ROOT, 'auth');
  if (hasCreds(own)) return own;
  if (hasCreds(SESSIONS_ROOT)) return SESSIONS_ROOT;
  try {
    for (const name of fs.readdirSync(SESSIONS_ROOT)) {
      if (name.startsWith('.qr-')) {
        try { fs.rmSync(path.join(SESSIONS_ROOT, name), { recursive: true, force: true }); } catch {}
        continue;
      }
      const d = path.join(SESSIONS_ROOT, name);
      if (/^\d+$/.test(name) && fs.statSync(d).isDirectory() && hasCreds(d)) return d;
    }
  } catch {}
  return own;
}

const status = { state: 'starting', qr: null, qrImage: null, phone: null, name: null };

let sock = null;
let authDir = null;
let starting = false;
let stopped = false;
let attempts = 0;
let retryTimer = null;
let intentionalLogout = false;

const phoneOf = (jid) => String(jid || '').split('@')[0].split(':')[0].replace(/\D/g, '');

function scheduleStart(delay) {
  if (stopped) return;
  if (retryTimer) clearTimeout(retryTimer);
  retryTimer = setTimeout(() => {
    retryTimer = null;
    start().catch((e) => log.error('start xətası:', e.message));
  }, delay);
}

async function start() {
  if (stopped || starting) return;
  starting = true;
  try {
    authDir = authDir || resolveAuthDir();
    const { state, saveCreds } = await useMultiFileAuthState(authDir);

    let version;
    try { ({ version } = await fetchLatestBaileysVersion()); } catch { version = undefined; }

    // Köhnə soketi təmiz bağla
    if (sock) {
      try { sock.__old = true; sock.ev.removeAllListeners(); sock.end(undefined); } catch {}
    }

    status.state = 'connecting';
    const s = makeWASocket({
      version,
      logger: pino({ level: 'silent' }),
      printQRInTerminal: false,
      browser: ['Android', 'Chrome', '20.0.04'],
      auth: {
        creds: state.creds,
        keys: makeCacheableSignalKeyStore(state.keys, pino({ level: 'fatal' })),
      },
      markOnlineOnConnect: false, // telefonda bildirişlər kəsilməsin
      defaultQueryTimeoutMs: 60000,
      connectTimeoutMs: 60000,
      keepAliveIntervalMs: 10000,
      syncFullHistory: false,
    });
    sock = s;

    s.ev.on('creds.update', saveCreds);
    handler.attach(s);

    s.ev.on('connection.update', async (u) => {
      if (s !== sock || s.__old) return;
      const { connection, lastDisconnect, qr } = u;

      if (qr) {
        status.state = 'qr';
        status.qr = qr;
        try { status.qrImage = await QRCode.toDataURL(qr, { margin: 2, scale: 8 }); } catch { status.qrImage = null; }
        try {
          const term = await QRCode.toString(qr, { type: 'terminal', small: true });
          console.log('\nWhatsApp → Bağlı cihazlar → Cihaz bağla → bu QR-ı skan edin:\n' + term);
        } catch {}
      }

      if (connection === 'open') {
        attempts = 0;
        status.state = 'open';
        status.qr = null;
        status.qrImage = null;
        status.phone = phoneOf(s.user?.id);
        status.name = s.user?.name || null;
        log.info(`WhatsApp qoşuldu (+${status.phone})`);
      }

      if (connection === 'close') {
        const code = lastDisconnect?.error?.output?.statusCode;
        log.info('Bağlantı bağlandı, kod:', code, lastDisconnect?.error?.message || '');
        status.qr = null;
        status.qrImage = null;
        if (intentionalLogout) return;
        if (stopped) return;

        if (code === DisconnectReason.loggedOut || code === 401) {
          // Telefondan çıxış edilib — sessiyanı sil, yeni QR yarat
          log.warn('Hesabdan çıxış edildi. Sessiya silinir, yeni QR yaradılır.');
          status.state = 'closed';
          status.phone = null;
          status.name = null;
          try { fs.rmSync(authDir, { recursive: true, force: true }); } catch {}
          authDir = path.join(SESSIONS_ROOT, 'auth');
          attempts = 0;
          scheduleStart(1000);
          return;
        }

        status.state = 'closed';
        let delay;
        if (code === DisconnectReason.restartRequired || code === 515) {
          delay = 500; // QR skan olunandan sonra normal addım
        } else if (!state.creds?.me) {
          delay = 2000; // hələ qoşulmayıb — QR vaxtı bitdi, yenisini yarat
        } else {
          delay = Math.min(3000 * Math.pow(2, attempts), 60000);
          attempts++;
        }
        log.info(`Yenidən qoşulma ${Math.round(delay / 1000)} san sonra...`);
        scheduleStart(delay);
      }
    });
  } finally {
    starting = false;
  }
}

function stop() {
  stopped = true;
  if (retryTimer) clearTimeout(retryTimer);
  try { sock?.end(undefined); } catch {}
}

async function requestPairingCode(phoneNumber) {
  if (!/^\d{8,15}$/.test(String(phoneNumber))) throw new Error('Nömrə ölkə kodu ilə, yalnız rəqəmlərdən ibarət olmalıdır.');
  const deadline = Date.now() + 20000;
  while ((!sock || !['qr', 'connecting'].includes(status.state)) && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  if (!sock || !['qr', 'connecting'].includes(status.state)) throw new Error('WhatsApp bağlantısı hazır deyil. Bir az sonra yenidən cəhd edin.');
  return sock.requestPairingCode(String(phoneNumber));
}

async function logout() {
  intentionalLogout = true;
  stopped = true;
  if (retryTimer) clearTimeout(retryTimer);
  retryTimer = null;
  const oldSock = sock;
  sock = null;
  try { await oldSock?.logout(); } catch {}
  try { if (authDir) fs.rmSync(authDir, { recursive: true, force: true }); } catch {}
  authDir = path.join(SESSIONS_ROOT, 'auth');
  status.state = 'starting';
  status.qr = null;
  status.qrImage = null;
  status.phone = null;
  status.name = null;
  attempts = 0;
  stopped = false;
  intentionalLogout = false;
  await start();
}

module.exports = { start, stop, logout, requestPairingCode, status };
