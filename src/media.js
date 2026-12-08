/**
 * ffprobe / ffmpeg ilə işləyən köməkçilər.
 *
 * Məqsəd: videonun səsi hansı formatda olursa olsun (AAC, MP3, Opus, Vorbis, AMR,
 * AC3, FLAC, PCM, 5.1, çoxlu audio izi, qəribə nümunə tezliyi...) WhatsApp-ın
 * Voice Sticker-i üçün tələb olunan mono 48 kHz Ogg/Opus səsə çevirmək.
 */
const { execFile } = require('child_process');

const MAX_AUDIO_BYTES = 900 * 1024; // WhatsApp limiti ~1 MB; ehtiyat payı ilə
const BITRATES_KBPS = [96, 64, 40, 24];

function run(cmd, args, { timeout = 30000, buffer = false, maxBuffer = 32 * 1024 * 1024 } = {}) {
  return new Promise((resolve, reject) => {
    execFile(
      cmd,
      args,
      { timeout, maxBuffer, encoding: buffer ? 'buffer' : 'utf8', killSignal: 'SIGKILL', windowsHide: true },
      (err, stdout, stderr) => {
        if (err) {
          err.stderr = String(stderr || '').slice(-500);
          return reject(err);
        }
        resolve(stdout);
      }
    );
  });
}

const positive = (v) => {
  const n = parseFloat(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

/** Faylı bir ffprobe çağırışı ilə analiz edir. */
async function probe(file) {
  const out = await run(
    'ffprobe',
    ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', file],
    { timeout: 20000 }
  );
  const data = JSON.parse(out);
  const streams = data.streams || [];
  const video = streams.find((s) => s.codec_type === 'video' && !s.disposition?.attached_pic);
  const audio = streams
    .filter((s) => s.codec_type === 'audio')
    .map((s) => ({
      index: s.index,
      codec: s.codec_name || null,
      channels: Number(s.channels) || 0,
      sampleRate: positive(s.sample_rate),
      duration: positive(s.duration),
      isDefault: !!s.disposition?.default,
    }));
  const duration = positive(data.format?.duration) || positive(video?.duration);
  return { duration, hasVideo: !!video, audio };
}

/**
 * Çoxlu audio izi varsa: əvvəlcə "default" işarəli, sonra birinci düzgün iz.
 * Codec-i tanınmayan və ya kanalı/tezliyi olmayan izlər atılır.
 */
function pickAudio(audio) {
  const usable = audio.filter((a) => a.codec && a.channels > 0 && a.sampleRate > 0);
  return usable.find((a) => a.isDefault) || usable[0] || null;
}

/**
 * Seçilmiş audio izini mono 48 kHz Ogg/Opus buferinə çevirir.
 * @returns {Promise<{ buffer: Buffer, seconds: number }>}
 */
async function extractAudio(file, stream, maxSec = 10) {
  const limit = Math.max(0.5, maxSec);
  let lastSize = 0;
  for (const kbps of BITRATES_KBPS) {
    const buffer = await run(
      'ffmpeg',
      [
        '-hide_banner', '-loglevel', 'error', '-nostdin',
        '-t', String(limit),
        '-i', file,
        '-map', `0:${stream.index}`,
        '-vn', '-sn', '-dn', '-map_metadata', '-1',
        // başlanğıc/ara boşluqları düzəldir; çoxkanallı səsin cırıltısını önləyir
        '-af', 'aresample=async=1:first_pts=0,alimiter=limit=0.95:level=disabled',
        '-ac', '1', '-ar', '48000',
        '-c:a', 'libopus', '-b:a', `${kbps}k`, '-vbr', 'on', '-application', 'audio',
        '-t', String(limit),
        '-f', 'ogg', 'pipe:1',
      ],
      { buffer: true, timeout: 40000 }
    );
    lastSize = buffer.length;
    if (buffer.length > 0 && buffer.length <= MAX_AUDIO_BYTES) {
      const natural = stream.duration || 0;
      const seconds = Math.max(1, Math.round(Math.min(natural || limit, limit)));
      return { buffer, seconds };
    }
    if (buffer.length === 0) break; // bitrate azaltmaq kömək etməz
  }
  throw new Error(`audio çevrilmədi (ölçü: ${lastSize})`);
}

module.exports = { run, probe, pickAudio, extractAudio, MAX_AUDIO_BYTES };
