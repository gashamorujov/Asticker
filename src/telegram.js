const { Bot, InlineKeyboard, InputFile } = require('grammy');
const log = require('./log');
const wa = require('./whatsapp');
const config = require('../config');

const token = config.telegramBotToken;
const pendingPairChats = new Set();
let bot;

const menu = new InlineKeyboard()
  .text('📷 QR code', 'wa:qr').row()
  .text('🔢 Pair code', 'wa:pair').row()
  .text('🚪 Log out', 'wa:logout');

function isPrivate(ctx) {
  return ctx.chat?.type === 'private';
}

async function showMenu(ctx) {
  await ctx.reply(`WhatsApp Asticker bot\nStatus: ${wa.status.state}`, { reply_markup: menu });
}

async function sendQr(ctx) {
  const until = Date.now() + 25000;
  while (!wa.status.qrImage && wa.status.state !== 'open' && Date.now() < until) {
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  if (wa.status.state === 'open') {
    await ctx.reply('WhatsApp artıq qoşulub. QR tələb olunmur.', { reply_markup: menu });
    return;
  }
  if (!wa.status.qrImage) {
    await ctx.reply('QR kod hələ hazır deyil. Bir az sonra yenidən QR code düyməsinə basın.', { reply_markup: menu });
    return;
  }
  const base64 = wa.status.qrImage.split(',')[1];
  await ctx.replyWithPhoto(new InputFile(Buffer.from(base64, 'base64'), 'whatsapp-qr.png'), {
    caption: 'WhatsApp → Bağlı cihazlar → Cihaz bağla bölməsindən QR kodu skan edin. Kod tezliklə yenilənə bilər.',
    reply_markup: menu,
  });
}

/** Bütün sorğu idarəetmə funksiyaları (tək Bot instansı üçün). */
function registerHandlers(b) {
  b.command('start', async (ctx) => {
    if (!isPrivate(ctx)) return ctx.reply('Botu şəxsi çatda açın.');
    return showMenu(ctx);
  });

  b.callbackQuery(/^wa:(qr|pair|logout|logout-confirm|cancel)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    if (!isPrivate(ctx)) return ctx.reply('Botu şəxsi çatda açın.');
    const action = ctx.match[1];
    if (action === 'qr') return sendQr(ctx);
    if (action === 'pair') {
      pendingPairChats.add(String(ctx.chat.id));
      return ctx.reply('WhatsApp nömrənizi ölkə kodu ilə yalnız rəqəmlər şəkildə göndərin. Məsələn: 994501234567');
    }
    if (action === 'logout') {
      return ctx.reply('WhatsApp sessiyasından çıxış edilsin?', {
        reply_markup: new InlineKeyboard().text('Bəli, çıxış et', 'wa:logout-confirm').text('Ləğv et', 'wa:cancel'),
      });
    }
    if (action === 'cancel') return ctx.reply('Əməliyyat ləğv edildi.', { reply_markup: menu });
    await ctx.reply('WhatsApp sessiyası bağlanır və yeni giriş üçün QR hazırlanır…');
    try {
      await wa.logout();
      await ctx.reply('Sessiyadan çıxış edildi. QR code düyməsi ilə QR kodu, Pair code düyməsi ilə telefon nömrənizə uyğun kod alın.');
    } catch (e) {
      log.error('WhatsApp çıxış xətası:', e.message);
      await ctx.reply('Çıxış alınmadı. Bir az sonra yenidən cəhd edin.');
    }
  });

  b.on('message:text', async (ctx) => {
    if (!isPrivate(ctx)) return;
    const chatId = String(ctx.chat.id);
    if (!pendingPairChats.has(chatId)) return;
    pendingPairChats.delete(chatId);
    const phone = ctx.message.text.trim().replace(/[\s+()-]/g, '');
    if (!/^\d{8,15}$/.test(phone)) return ctx.reply('Nömrə düzgün deyil. Ölkə kodu ilə rəqəmləri göndərin (8–15 rəqəm).');
    await ctx.reply('Pair code hazırlanır…');
    try {
      const code = await wa.requestPairingCode(phone);
      await ctx.reply(`WhatsApp-da Bağlı cihazlar → Cihaz bağla → Telefon nömrəsi ilə bağla seçin və bu kodu daxil edin:\n\n${code}`);
    } catch (e) {
      log.error('Pair code xətası:', e.message);
      await ctx.reply(e.message || 'Pair code alınmadı. Bir az sonra yenidən cəhd edin.', { reply_markup: menu });
    }
  });

  b.catch((e) => log.error('Telegram bot xətası:', e.message));
}

async function startTelegram() {
  if (!token) {
    log.warn('Telegram tokeni yoxdur (config.js -> telegramBotToken); Telegram idarəetməsi başlamadı.');
    return;
  }

  // Polling dayananda: token xətası -> aydın mesaj + proses dayanır (platform yenidən başlatdır),
  // müvəqqəti şəbəkə problemi -> 10 saniyə sonra yenidən cəhd.
  const poll = async () => {
    const b = new Bot(token);
    bot = b;
    registerHandlers(b);
    try {
      await b.start({ onStart: (info) => log.info(`Telegram bot hazırdır: @${info.username}`) });
    } catch (e) {
      const msg = String(e?.message || e);
      log.error('Telegram polling dayandı:', msg);
      if (/401|Unauthorized|not found|token/i.test(msg)) {
        log.error('Telegram tokeni etibarsız görünür. config.js içindəki telegramBotToken dəyərini yoxlayın.');
        process.exitCode = 1;
        return;
      }
      log.warn('10 saniyə sonra yenidən cəhd ediləcək...');
      setTimeout(poll, 10000);
    }
  };

  await poll();
}

function stopTelegram() {
  if (bot) bot.stop();
}

module.exports = { startTelegram, stopTelegram };
