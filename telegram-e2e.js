process.env.TELEGRAM_BOT_TOKEN = '8832436942:AAFM9Qb-G-FhU7kKBjx0p2b3qEE5at2ZvuI';
process.env.QR_TOKEN = '';
const nf = require('node-fetch');
const calls = [];
const chat = { id: 55512345, type: 'private', first_name: 'Test' };
const from = { id: 55512345, is_bot: false, first_name: 'Test' };
const START_UPDATE = { update_id: 1, message: { message_id: 10, date: 1700000000, chat, from, text: '/start', entities: [{ type: 'bot_command', offset: 0, length: 6 }] } };
const PAIR_CB = { update_id: 2, callback_query: { id: 'cb1', from, chat_instance: 'ci', data: 'wa:pair', message: { message_id: 10, date: 1700000000, chat, from, text: 'menu' } } };
const PHONE_MSG = { update_id: 3, message: { message_id: 11, date: 1700000001, chat, from, text: '994501234567' } };
const QR_CB = { update_id: 4, callback_query: { id: 'cb2', from, chat_instance: 'ci', data: 'wa:qr', message: { message_id: 10, date: 1700000000, chat, from, text: 'menu' } } };
const BATCH = [START_UPDATE, PAIR_CB, PHONE_MSG, QR_CB];

nf.default = async (url, options) => {
  const method = String(url).split('/').pop().split('?')[0];
  let body = null;
  if (typeof options?.body === 'string') { try { body = JSON.parse(options.body); } catch { body = options.body.slice(0, 120); } }
  calls.push({ method, body });
  if (method === 'getMe') return { json: async () => ({ ok: true, result: { id: 8832436942, is_bot: true, first_name: 'OG', username: 'downog_bot' } }) };
  if (method === 'getUpdates') {
    if (!global.__sent) { global.__sent = true; return { json: async () => ({ ok: true, result: BATCH }) }; }
    return new Promise(() => {});
  }
  if (method === 'sendMessage') return { json: async () => ({ ok: true, result: { message_id: 1, chat: { id: body?.chat_id }, text: body?.text } }) };
  if (method === 'sendPhoto') return { json: async () => ({ ok: true, result: { message_id: 2 } }) };
  if (method === 'answerCallbackQuery') return { json: async () => ({ ok: true, result: true }) };
  return { json: async () => ({ ok: true, result: true }) };
};

const wa = require('/workspace/bot/asticker-bot/src/whatsapp.js');
wa.status.state = 'qr';
wa.status.qrImage = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const { startTelegram } = require('/workspace/bot/asticker-bot/src/telegram.js');
startTelegram();

setTimeout(() => {
  const out = { totalCalls: calls.length, calls: calls.map(c => ({ method: c.method, chatId: c.body?.chat_id, text: c.body?.text, data: c.body?.data, photo: c.body?.photo ? 'yes' : undefined, replyMarkup: c.body?.reply_markup ? JSON.stringify(c.body.reply_markup) : undefined })) };
  console.log(JSON.stringify(out, null, 2));
  process.exit(0);
}, 30000);
