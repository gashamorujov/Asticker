/**
 * Bütün konfiqurasiya bir yerdə — layihə .env faylı OLMADAN da tam işləyir.
 *
 * Qayda:
 *   1) .env varsa onun dəyərləri buradakıları override edir (dotenv).
 *   2) .env yoxdursa config.js-in içindəki dəyərlər işlədir.
 *   3) İstənilən platformada (Railway / Render / VPS / Docker) deploy etmək üçün
 *      yalnız bu faylı redaktə etmək kifayətdir.
 */

require('dotenv').config();

const env = process.env;

const str = (v, fallback) => {
  const s = String(v ?? '').trim();
  return s || fallback;
};

const int = (v, fallback) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
};

module.exports = {
  // Telegram bot tokeni (BotFather). .env-də TELEGRAM_BOT_TOKEN varsa o üstünlük qazanır.
  telegramBotToken: str(env.TELEGRAM_BOT_TOKEN, '8832436942:AAFM9Qb-G-FhU7kKBjx0p2b3qEE5at2ZvuI'),

  // Veb panelin portu (boşdursa platform öz PORT-unu verir)
  port: int(env.PORT, 3000),

  // Sessiyanın saxlanacağı qovluq (boşdursa: <layihə>/sessions)
  sessionsDir: str(env.SESSIONS_DIR, ''),

  // Eyni anda icra olunan sticker sayı (0 = CPU-ya görə avtomatik 2–4)
  maxParallel: int(env.MAX_PARALLEL, 0),

  // ⏳/✅/❌ reaksiyaları (off = söndür)
  reactions: String(env.REACTIONS ?? 'on').toLowerCase() !== 'off',

  // QR səhifəsini parolla qorumaq (boşdursa açıqdır)
  qrToken: str(env.QR_TOKEN, ''),

  // Voice Sticker paketinin metadatası (WhatsApp-da görünən ad)
  sticker: {
    packName: str(env.WA_PACK_NAME, 'OG creator'),
    publisher: str(env.WA_PACK_PUBLISHER, 'Micro'),
    emojis: ['🔊'],
  },
};
