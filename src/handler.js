/**
 * Yalnız bir hal işləyir: videoya Reply + mətn `.asticker`.
 * Qalan bütün mesajlara toxunulmur.
 *
 * Axın:
 *   1. əmr aşkarlanır → dərhal ⏳ reaksiyası (istifadəçi botun işlədiyini görür)
 *   2. video yüklənir, tək ffprobe ilə analiz olunur
 *   3. səs (ffmpeg → mono 48 kHz Ogg/Opus) və sticker kadrları PARALEL hazırlanır
 *   4. Voice Sticker həmin çata göndərilir, reaksiya ✅ olur
 *
 * Səs hansı formatda olursa olsun src/media.js-dəki öz çevirməmiz istifadə olunur;
 * kitabxananın öz səs çıxarışı uğursuz olarsa ehtiyat variantlar işə düşür.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const log = require('./log');
const { parse, unwrap } = require('./parse');
const { probe, pickAudio, extractAudio, run } = require('./media');
const config = require('../config');

const TEMP_DIR = path.join(__dirname, '..', 'temp');

const MAX_VIDEO_BYTES = 25 * 1024 * 1024;
const MAX_SECONDS = 10;                 // sticker/səs maksimum müddəti
const MAX_AGE_SEC = 120;                // köhnə/tarixçə mesajlarını emal etmə
const MAX_PARALLEL = Math.max(1, config.maxParallel || Math.min(4, Math.max(2, os.cpus().length)));
const OVERALL_TIMEOUT_MS = 120000;      // heç bir iş əbədi asılı qalmasın
const REACTIONS = config.reactions;
const SIGN = {
  emojis: config.sticker.emojis,
  packName: config.sticker.packName,
  publisher: config.sticker.publisher,
};

const seen = new Map();                 // msgId -> ts (təkrar emalın qarşısı)
let running = 0;
const waiting = [];

// --- yüngül yardımçılar -----------------------------------------------------

/** İstifadəçiyə göstərilən xəta. */
function userError(userMessage, cause) {
  const e = new Error(cause || userMessage);
  e.userMessage = userMessage;
  return e;
}

function withTimeout(promise, ms, userMessage) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(userError(userMessage, 'timeout')), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

// Kitabxana və baileys bir dəfə yüklənir (ilk sticker gecikməsin deyə başlanğıcda "qızdırılır")
let libPromise = null;
function getLib() {
  if (!libPromise) {
    libPromise = import('wa-sound-sticker').catch((e) => { libPromise = null; throw e; });
  }
  return libPromise;
}
let baileysPromise = null;
function getBaileys() {
  if (!baileysPromise) {
    baileysPromise = Promise.resolve()
      .then(() => require('@whiskeysockets/baileys'))
      .catch((e) => { baileysPromise = null; throw e; });
  }
  return baileysPromise;
}
getLib().catch(() => {});
getBaileys().catch(() => {});

function isFresh(msg) {
  const t = Number(msg.messageTimestamp?.toString?.() ?? msg.messageTimestamp ?? 0);
  if (!t) return true;
  return Math.abs(Date.now() / 1000 - t) <= MAX_AGE_SEC;
}

function dedupe(id) {
  const now = Date.now();
  if (seen.has(id)) return false;
  seen.set(id, now);
  if (seen.size > 2000) {
    for (const [k, ts] of seen) if (now - ts > 10 * 60 * 1000) seen.delete(k);
  }
  return true;
}

async function slot() {
  if (running < MAX_PARALLEL) { running++; return; }
  await new Promise((r) => waiting.push(r));
  running++;
}
function release() {
  running--;
  const next = waiting.shift();
  if (next) next();
}

function react(sock, msg, text) {
  if (!REACTIONS) return Promise.resolve();
  return sock.sendMessage(msg.key.remoteJid, { react: { text, key: msg.key } }).catch(() => {});
}

const EXT_BY_MIME = {
  'video/mp4': 'mp4',
  'video/3gpp': '3gp',
  'video/3gpp2': '3g2',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
  'video/x-matroska': 'mkv',
  'video/x-msvideo': 'avi',
  'video/mpeg': 'mpg',
  'video/x-flv': 'flv',
};

const NO_AUDIO_MSG = '❌ Bu videoda səs yoxdur. Voice Sticker yaratmaq üçün səsli video göndərin.';

// --- sticker kadrlarının hazırlanması (ehtiyat variantlarla) ----------------

/**
 * 1) kitabxananın öz səs çıxarışı ilə (ən sürətli yol);
 * 2) uğursuz olarsa — bizim çevirdiyimiz səs faylı (audioPath) ilə;
 * 3) yenə uğursuz olarsa — video təmiz bir MP4-ə yenidən kodlanır (qırıq/qəribə konteynerlər üçün).
 */
async function buildSticker(lib, inputFile, getAudioFile, cleanup) {
  const base = { fit: 'cover', maxDurationSec: MAX_SECONDS, ...SIGN };

  try {
    return await lib.createSoundSticker({ ...base, filePath: inputFile, useVideoAudio: true });
  } catch (e1) {
    log.warn('Sticker (1-ci cəhd) alınmadı:', e1.message);
  }

  const audioPath = await getAudioFile();
  if (audioPath) {
    try {
      return await lib.createSoundSticker({ ...base, filePath: inputFile, audioPath, useVideoAudio: false });
    } catch (e2) {
      log.warn('Sticker (2-ci cəhd) alınmadı:', e2.message);
    }
  }

  const clean = path.join(TEMP_DIR, `${crypto.randomBytes(8).toString('hex')}-clean.mp4`);
  cleanup.push(clean);
  await run('ffmpeg', [
    '-hide_banner', '-loglevel', 'error', '-nostdin', '-y',
    '-t', String(MAX_SECONDS), '-i', inputFile,
    '-map', '0:v:0', '-an', '-sn', '-dn',
    '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2,format=yuv420p',
    '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '23', '-movflags', '+faststart',
    clean,
  ], { timeout: 60000 });
  return lib.createSoundSticker({
    ...base,
    filePath: clean,
    ...(audioPath ? { audioPath, useVideoAudio: false } : { useVideoAudio: true }),
  });
}

// --- əsas emal ----------------------------------------------------------------

async function process_(sock, msg, parsed) {
  const t0 = Date.now();
  const chat = msg.key.remoteJid;
  const { ctx, media } = parsed;
  const node = media.node;

  const size = Number(node.fileLength?.toString?.() ?? node.fileLength ?? 0);
  if (size > MAX_VIDEO_BYTES) throw userError('❌ Video çox böyükdür (maks. 25 MB).');

  const fakeMsg = {
    key: {
      remoteJid: chat,
      id: ctx.stanzaId,
      participant: ctx.participant || undefined,
      fromMe: false,
    },
    message: { [media.kind]: node },
  };

  const { downloadMediaMessage } = await getBaileys();
  const silent = require('pino')({ level: 'silent' });

  let buffer;
  try {
    buffer = await withTimeout(
      downloadMediaMessage(fakeMsg, 'buffer', {}, { logger: silent, reuploadRequest: sock.updateMediaMessage }),
      60000,
      '❌ Video yüklənmədi (vaxt bitdi). Bir az sonra yenidən cəhd edin.'
    );
  } catch (e) {
    if (e.userMessage) throw e;
    throw userError(
      '❌ Videonu yükləmək alınmadı (müddəti bitmiş ola bilər). Videonu yenidən göndərib cəhd edin.',
      `download: ${e.message}`
    );
  }
  if (!buffer?.length) throw userError('❌ Videonu yükləmək alınmadı. Yenidən cəhd edin.', 'boş bufer');
  const tDownload = Date.now();

  const ext = EXT_BY_MIME[String(node.mimetype || '').split(';')[0].toLowerCase()] || 'mp4';
  fs.mkdirSync(TEMP_DIR, { recursive: true });
  const id = crypto.randomBytes(8).toString('hex');
  const inputFile = path.join(TEMP_DIR, `${id}.${ext}`);
  const cleanup = [inputFile];

  try {
    fs.writeFileSync(inputFile, buffer);

    let info;
    try {
      info = await probe(inputFile);
    } catch (e) {
      throw userError('❌ Video faylı oxuna bilmədi. Başqa video ilə yoxlayın.', `probe: ${e.message}`);
    }
    if (!info.hasVideo) throw userError('❌ Faylda video görüntüsü tapılmadı.');
    const audioStream = pickAudio(info.audio);
    if (!audioStream) {
      throw userError(
        node.gifPlayback ? '❌ Bu GIF-dir və səsi yoxdur. Voice Sticker üçün səsli video göndərin.' : NO_AUDIO_MSG,
        'audio izi yoxdur'
      );
    }

    const limit = Math.min(info.duration || MAX_SECONDS, MAX_SECONDS);

    // Səs çevirməsi sticker kadrları ilə PARALEL gedir
    const audioJob = extractAudio(inputFile, audioStream, limit).catch((e) => {
      log.warn('Öz audio çevirməmiz alınmadı:', e.message);
      return null;
    });

    // 2-ci/3-cü ehtiyat cəhdlər üçün səs faylı lazım ola bilər
    const getAudioFile = async () => {
      const a = await audioJob;
      if (!a) return null;
      const f = path.join(TEMP_DIR, `${id}-audio.ogg`);
      fs.writeFileSync(f, a.buffer);
      cleanup.push(f);
      return f;
    };

    const lib = await getLib();
    const [sticker, ownAudio] = await Promise.all([
      buildSticker(lib, inputFile, getAudioFile, cleanup),
      audioJob,
    ]);
    const tBuild = Date.now();

    // Bizim çevirdiyimiz səs üstünlük təşkil edir; yoxdursa kitabxananınkı
    const audioBuffer = ownAudio?.buffer?.length ? ownAudio.buffer : sticker.audioBuffer;
    const audioSeconds = ownAudio?.buffer?.length ? ownAudio.seconds : sticker.audioSeconds;
    if (!audioBuffer?.length) {
      throw userError('❌ Videonun səsini Voice Sticker üçün hazırlamaq alınmadı. Başqa video ilə yenidən yoxlayın.', 'audio yoxdur');
    }

    // iOS müştəriləri isteğe bağlı sound-sha256 EXIF dəyərini rədd edə bilər; native protobuf
    // audio əlavəsi əsasdır, standart WA EXIF saxlanılır.
    const exifMeta = lib.buildWhatsAppStickerMeta(SIGN);
    const webpBuffer = lib.injectWhatsAppExif(sticker.webpBuffer, exifMeta);

    const result = await withTimeout(
      lib.sendSoundSticker(sock, chat, {
        webpBuffer,
        width: sticker.width,
        height: sticker.height,
        isAnimated: true,
        emojis: SIGN.emojis,
        audioBuffer,
        audioSeconds,
        audioMimetype: 'audio/ogg; codecs=opus',
        quoted: msg,
        logger: silent,
      }),
      45000,
      '❌ Sticker göndərilmədi (vaxt bitdi). Yenidən cəhd edin.'
    );
    if (!result?.hasAudio) throw new Error('WhatsApp sound-sticker payload was not created.');

    const t1 = Date.now();
    log.info(
      `Sticker göndərildi: ${t1 - t0} ms (yükləmə ${tDownload - t0}, emal ${tBuild - tDownload}, göndərmə ${t1 - tBuild}; ` +
      `səs: ${audioStream.codec}/${audioStream.channels}ch)`
    );
  } finally {
    for (const f of cleanup) { try { fs.unlinkSync(f); } catch {} }
  }
}

async function onMessage(sock, msg) {
  let parsed = null;
  try {
    if (!msg?.message || !msg.key?.remoteJid) return;
    const jid = msg.key.remoteJid;
    if (jid.endsWith('@broadcast') || jid.endsWith('@newsletter')) return;

    parsed = parse(msg);
    if (!parsed) return;
    if (!isFresh(msg)) return;
    if (!dedupe(msg.key.id)) return;
  } catch {
    return; // əmr deyilsə heç nə etmə
  }

  // Buradan sonra mesaj həqiqətən `.asticker` əmridir
  react(sock, msg, '⏳');
  await slot();
  try {
    await withTimeout(process_(sock, msg, parsed), OVERALL_TIMEOUT_MS, '❌ Əməliyyat çox uzun çəkdi. Daha qısa video ilə yenidən cəhd edin.');
    react(sock, msg, '✅');
  } catch (e) {
    log.error('asticker xətası:', e.message);
    react(sock, msg, '❌');
    try {
      await sock.sendMessage(msg.key.remoteJid, {
        text: e.userMessage || '❌ WhatsApp Voice Sticker hazırlana bilmədi. Videonu yoxlayıb bir az sonra yenidən cəhd edin.',
      }, { quoted: msg });
    } catch {}
  } finally {
    release();
  }
}

function attach(sock) {
  sock.ev.on('messages.upsert', ({ messages }) => {
    for (const msg of messages || []) onMessage(sock, msg);
  });
}

module.exports = { attach, parse, unwrap };
