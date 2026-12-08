const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');
const { run, probe, pickAudio, extractAudio, MAX_AUDIO_BYTES } = require('../src/media');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'asticker-test-'));
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));

const VIDEO = ['-f', 'lavfi', '-i', 'testsrc=size=320x240:rate=15'];
const tone = (hz, rate = 44100) => ['-f', 'lavfi', '-i', `sine=frequency=${hz}:sample_rate=${rate}`];

async function make(name, args) {
  const out = path.join(dir, name);
  await run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args, out], { timeout: 60000 });
  return out;
}

/** Ogg/Opus buferinin həqiqətən mono 48k opus olduğunu və səs daşıdığını yoxlayır. */
async function inspect(buffer) {
  const f = path.join(dir, `out-${Math.random().toString(36).slice(2)}.ogg`);
  fs.writeFileSync(f, buffer);
  const info = JSON.parse(
    await run('ffprobe', ['-v', 'error', '-print_format', 'json', '-show_streams', '-show_format', f])
  );
  const s = info.streams[0];
  // volumedetect nəticəni stderr-ə yazır
  const stderr = await new Promise((resolve) =>
    execFile(
      'ffmpeg',
      ['-hide_banner', '-nostdin', '-i', f, '-af', 'volumedetect', '-f', 'null', '-'],
      (e, so, se) => resolve(String(se))
    )
  );
  const m = /mean_volume:\s*(-?[\d.]+|-inf) dB/.exec(stderr);
  return {
    codec: s.codec_name,
    channels: s.channels,
    rate: Number(s.sample_rate),
    duration: Number(info.format.duration),
    mean: m ? (m[1] === '-inf' ? -Infinity : Number(m[1])) : null,
  };
}

const cases = [
  ['aac stereo (mp4)', 'aac.mp4', [...VIDEO, ...tone(440), '-t', '3', '-c:v', 'libx264', '-c:a', 'aac', '-ac', '2']],
  ['mp3 (mp4)', 'mp3.mp4', [...VIDEO, ...tone(440), '-t', '3', '-c:v', 'libx264', '-c:a', 'libmp3lame']],
  ['opus (webm)', 'opus.webm', [...VIDEO, ...tone(440, 48000), '-t', '3', '-c:v', 'libvpx', '-c:a', 'libopus']],
  ['vorbis (webm)', 'vorbis.webm', [...VIDEO, ...tone(440), '-t', '3', '-c:v', 'libvpx', '-c:a', 'libvorbis']],
  ['ac3 (mkv)', 'ac3.mkv', [...VIDEO, ...tone(440, 48000), '-t', '3', '-c:v', 'libx264', '-c:a', 'ac3']],
  ['flac (mkv)', 'flac.mkv', [...VIDEO, ...tone(440), '-t', '3', '-c:v', 'libx264', '-c:a', 'flac']],
  ['pcm (mov)', 'pcm.mov', [...VIDEO, ...tone(440), '-t', '3', '-c:v', 'libx264', '-c:a', 'pcm_s16le']],
  ['5.1 aac', 'surround.mp4', [...VIDEO, ...tone(440), '-t', '3', '-c:v', 'libx264', '-c:a', 'aac', '-ac', '6']],
  ['8 kHz mono (telefon keyfiyyəti)', 'lowrate.mp4', [...VIDEO, ...tone(440, 8000), '-t', '3', '-c:v', 'libx264', '-c:a', 'aac', '-ar', '8000']],
  ['96 kHz', 'hirate.mkv', [...VIDEO, ...tone(440, 96000), '-t', '3', '-c:v', 'libx264', '-c:a', 'flac']],
];

for (const [label, file, args] of cases) {
  test(`səs çevrilir: ${label}`, async () => {
    const f = await make(file, args);
    const info = await probe(f);
    const a = pickAudio(info.audio);
    assert.ok(a, 'audio izi tapılmalıdır');
    const { buffer, seconds } = await extractAudio(f, a, 10);
    assert.ok(buffer.length > 0 && buffer.length <= MAX_AUDIO_BYTES, `ölçü: ${buffer.length}`);
    const r = await inspect(buffer);
    assert.strictEqual(r.codec, 'opus');
    assert.strictEqual(r.channels, 1);
    assert.strictEqual(r.rate, 48000);
    assert.ok(r.duration > 2.5 && r.duration <= 3.2, `müddət: ${r.duration}`);
    assert.ok(r.mean !== null && r.mean > -40, `səs eşidilməlidir, mean=${r.mean}`);
    assert.ok(seconds >= 1 && seconds <= 10);
  });
}

test('uzun video 10 saniyəyə kəsilir', async () => {
  const f = await make('long.mp4', [...VIDEO, ...tone(440), '-t', '40', '-c:v', 'libx264', '-preset', 'ultrafast', '-c:a', 'aac']);
  const info = await probe(f);
  const { buffer, seconds } = await extractAudio(f, pickAudio(info.audio), 10);
  const r = await inspect(buffer);
  assert.ok(r.duration <= 10.1, `müddət: ${r.duration}`);
  assert.strictEqual(seconds, 10);
  assert.ok(buffer.length <= MAX_AUDIO_BYTES);
});

test('ilk iz səssiz, ikinci iz default → default iz seçilir', async () => {
  const f = await make('twotracks.mkv', [
    ...VIDEO,
    '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=stereo',
    ...tone(880),
    '-t', '3',
    '-map', '0:v', '-map', '1:a', '-map', '2:a',
    '-c:v', 'libx264', '-c:a', 'aac',
    '-disposition:a:0', '0', '-disposition:a:1', 'default',
  ]);
  const info = await probe(f);
  assert.strictEqual(info.audio.length, 2);
  const a = pickAudio(info.audio);
  assert.strictEqual(a.isDefault, true);
  const { buffer } = await extractAudio(f, a, 10);
  const r = await inspect(buffer);
  assert.ok(r.mean > -40, `default (səsli) iz götürülməlidir, mean=${r.mean}`);
});

test('səssiz video: audio izi yoxdur', async () => {
  const f = await make('silent.mp4', [...VIDEO, '-t', '2', '-c:v', 'libx264', '-an']);
  const info = await probe(f);
  assert.strictEqual(info.hasVideo, true);
  assert.strictEqual(pickAudio(info.audio), null);
});

test('zədəli fayl: probe xəta verir', async () => {
  const f = path.join(dir, 'broken.mp4');
  fs.writeFileSync(f, Buffer.from('bu video deyil'));
  await assert.rejects(() => probe(f));
});

test('sıçrayışlı başlanğıc (audio gec başlayır) → sinxron qalır', async () => {
  const f = await make('offset.mkv', [
    ...VIDEO, '-itsoffset', '0.5', ...tone(440),
    '-t', '3', '-c:v', 'libx264', '-c:a', 'aac',
  ]);
  const info = await probe(f);
  const { buffer } = await extractAudio(f, pickAudio(info.audio), 10);
  const r = await inspect(buffer);
  assert.ok(r.duration > 2.5 && r.duration <= 3.6, `müddət: ${r.duration}`);
});
