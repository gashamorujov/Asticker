/**
 * Kiçik veb server: QR səhifəsi (hosting üçün) + /health.
 * QR_TOKEN təyin olunubsa səhifə ?token=... tələb edir.
 */
const http = require('http');
const { status } = require('./whatsapp');
const config = require('../config');

const page = (body) => `<!doctype html><html lang="az"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="refresh" content="5"><title>WhatsApp Asticker Bot</title>
<style>body{font-family:system-ui,sans-serif;background:#0b141a;color:#e9edef;display:flex;min-height:100vh;
align-items:center;justify-content:center;margin:0;text-align:center;padding:16px}
.c{background:#111b21;border-radius:16px;padding:24px;max-width:360px}img{width:100%;background:#fff;border-radius:8px}
h1{font-size:18px;margin:0 0 12px}p{color:#8696a0;font-size:14px}</style></head><body><div class="c">${body}</div></body></html>`;

function createServer() {
  const token = config.qrToken;
  return http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');

    if (url.pathname === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, whatsapp: status.state }));
      return;
    }

    if (token && url.searchParams.get('token') !== token) {
      res.writeHead(401, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Giriş qadağandır');
      return;
    }

    let body;
    if (status.state === 'open') {
      body = '<h1>✅ WhatsApp qoşulub</h1><p>Videoya reply edib <b>.asticker</b> yazın.</p>';
    } else if (status.qrImage) {
      body = `<h1>QR kodu skan edin</h1><img src="${status.qrImage}" alt="QR"><p>WhatsApp → Bağlı cihazlar → Cihaz bağla</p>`;
    } else {
      body = '<h1>⏳ Hazırlanır...</h1><p>QR kod yaradılır, səhifə avtomatik yenilənir.</p>';
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(page(body));
  });
}

module.exports = { createServer };
