const test = require('node:test');
const assert = require('node:assert');
const { parse, unwrap } = require('../src/parse');

const reply = (quotedMessage, text = '.asticker') => ({
  key: { remoteJid: '1@s.whatsapp.net', id: 'X' },
  message: { extendedTextMessage: { text, contextInfo: { stanzaId: 'Q', quotedMessage } } },
});

test('videoya reply + .asticker → qəbul', () => {
  const p = parse(reply({ videoMessage: { mimetype: 'video/mp4' } }));
  assert.ok(p);
  assert.strictEqual(p.media.kind, 'videoMessage');
});

test('böyük hərf və boşluq → qəbul', () => {
  assert.ok(parse(reply({ videoMessage: {} }, '  .ASticker ')));
});

test('dairəvi video (ptv) → videoMessage kimi', () => {
  const p = parse(reply({ ptvMessage: { mimetype: 'video/mp4' } }));
  assert.strictEqual(p.media.kind, 'videoMessage');
});

test('video faylı (document) → documentMessage', () => {
  const p = parse(reply({ documentMessage: { mimetype: 'video/webm' } }));
  assert.strictEqual(p.media.kind, 'documentMessage');
});

test('video olmayan document → rədd', () => {
  assert.strictEqual(parse(reply({ documentMessage: { mimetype: 'application/pdf' } })), null);
});

test('view-once və ephemeral zərf açılır', () => {
  const q = { ephemeralMessage: { message: { viewOnceMessageV2: { message: { videoMessage: {} } } } } };
  assert.ok(parse(reply(q)));
});

test('şəkilə, mətnə və ya səsə reply → rədd', () => {
  assert.strictEqual(parse(reply({ imageMessage: {} })), null);
  assert.strictEqual(parse(reply({ conversation: 'salam' })), null);
  assert.strictEqual(parse(reply({ audioMessage: {} })), null);
});

test('reply olmayan .asticker → rədd', () => {
  assert.strictEqual(parse({ key: {}, message: { conversation: '.asticker' } }), null);
});

test('başqa mətn → rədd', () => {
  assert.strictEqual(parse(reply({ videoMessage: {} }, '.asticker 5')), null);
  assert.strictEqual(parse(reply({ videoMessage: {} }, 'salam')), null);
});

test('unwrap boş girişdə null qaytarır', () => {
  assert.strictEqual(unwrap(null), null);
});
