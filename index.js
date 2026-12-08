require('dotenv').config();
const fs = require('fs');
const path = require('path');
const log = require('./src/log');
const wa = require('./src/whatsapp');
const { createServer } = require('./src/web');
const { cleanTemp } = require('./src/sticker');
const { startTelegram, stopTelegram } = require('./src/telegram');
const config = require('./config');

fs.mkdirSync(path.join(__dirname, 'temp'), { recursive: true });
cleanTemp();

const PORT = config.port;
const server = createServer();
server.listen(PORT, '0.0.0.0', () => log.info(`Veb səhifə: port ${PORT}`));

wa.start().catch((e) => log.error('WhatsApp başlamadı:', e.message));
startTelegram().catch((e) => log.error('Telegram başlamadı:', e.message));

function shutdown(sig) {
  log.info(`${sig} — bağlanır...`);
  wa.stop();
  stopTelegram();
  try { server.close(); } catch {}
  setTimeout(() => process.exit(0), 500);
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('uncaughtException', (e) => log.error('Uncaught:', e.message));
process.on('unhandledRejection', (r) => log.error('Unhandled:', r?.message || r));
