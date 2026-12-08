import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const TMP = '/workspace/bot/verify-tmp';
fs.mkdirSync(TMP, { recursive: true });
const run = (cmd, args) => new Promise((res, rej) => execFile(cmd, args, { maxBuffer: 64*1024*1024 }, (e, so, se) => e ? rej(new Error(String(se).slice(-400))) : res(so)));

const media = require('/workspace/bot/asticker-bot/src/media.js');
const cfg = require('/workspace/bot/asticker-bot/config.js');
const lib = await import('wa-sound-sticker');
const { probe, pickAudio, extractAudio } = media;

const out = {};
const video = path.join(TMP, 'sample.mp4');
await run('ffmpeg', ['-hide_banner','-loglevel','error','-y','-f','lavfi','-i','testsrc=size=640x480:rate=25','-f','lavfi','-i','sine=frequency=440:sample_rate=44100','-t','5','-c:v','libx264','-preset','ultrafast','-c:a','aac','-ac','2',video]);
out.step1_video_bytes = fs.statSync(video).size;

const info = await probe(video);
out.step2_probe = { duration: info.duration, hasVideo: info.hasVideo, audioStreams: info.audio.map(a => a.codec + '/' + a.channels + 'ch/' + a.sampleRate + 'Hz') };
const stream = pickAudio(info.audio);
out.step2_picked = stream.codec + '/' + stream.channels + 'ch';

const limit = Math.min(info.duration || 10, 10);
const audio = await extractAudio(video, stream, limit);
out.step3_audio = { bytes: audio.buffer.length, seconds: audio.seconds };

const audioFile = path.join(TMP, 'audio.ogg');
fs.writeFileSync(audioFile, audio.buffer);
const sticker = await lib.createSoundSticker({
  fit: 'cover', maxDurationSec: 10, emojis: ['🔊'], packName: cfg.sticker.packName, publisher: cfg.sticker.publisher,
  filePath: video, audioPath: audioFile, useVideoAudio: false,
});
out.step4_sticker = { webpBytes: sticker.webpBuffer.length, width: sticker.width, height: sticker.height, audioSeconds: sticker.audioSeconds };

const meta = lib.buildWhatsAppStickerMeta({ emojis: ['🔊'], packName: cfg.sticker.packName, publisher: cfg.sticker.publisher });
const webp = lib.injectWhatsAppExif(sticker.webpBuffer, meta);
const info5 = lib.parseWebpInfo(webp);
out.step5_exif = { webpBytes: webp.length, fourccs: lib.readWebpChunks(webp).map(c => c.fourcc), width: info5.width, height: info5.height, isAnimated: info5.isAnimated, hasAlpha: info5.hasAlpha, hasExif: info5.hasExif, exifMeta: info5.exifMeta };

const webpFile = path.join(TMP, 'out.webp');
fs.writeFileSync(webpFile, webp);
const probeJson = JSON.parse(await run('ffprobe', ['-v','error','-print_format','json','-show_streams','-show_format', webpFile]));
const v = probeJson.streams.find(s => s.codec_type === 'video');
out.step6_webp = { codec: v.codec_name, ffprobeWidth: v.width, ffprobeHeight: v.height, nbFrames: v.nb_frames, fileDuration: probeJson.format.duration };

const aProbe = JSON.parse(await run('ffprobe', ['-v','error','-print_format','json','-show_streams','-show_format', audioFile]));
const a = aProbe.streams[0];
out.step7_audio_format = { codec: a.codec_name, channels: a.channels, rate: a.sample_rate, duration: aProbe.format.duration };

const clean = path.join(TMP, 'clean.mp4');
await run('ffmpeg', ['-hide_banner','-loglevel','error','-nostdin','-y','-t','10','-i',video,'-map','0:v:0','-an','-sn','-dn','-vf','scale=trunc(iw/2)*2:trunc(ih/2)*2,format=yuv420p','-c:v','libx264','-preset','ultrafast','-crf','23','-movflags','+faststart',clean]);
const s2 = await lib.createSoundSticker({ fit:'cover', maxDurationSec:10, emojis:['🔊'], packName:cfg.sticker.packName, publisher:cfg.sticker.publisher, filePath: clean, audioPath: audioFile, useVideoAudio: false });
out.step8_fallback = { webpBytes: s2.webpBuffer.length, width: s2.width, height: s2.height };

console.log(JSON.stringify(out, null, 2));
