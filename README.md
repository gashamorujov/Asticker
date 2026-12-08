# Telegram idarəetməli WhatsApp Asticker Bot

Videoya **Reply** edib `.asticker` yazın → bot videonu WhatsApp-ın native **Voice Sticker** formatına çevirib həmin çata tək səsli sticker mesajı kimi göndərir. Animasiya və səs eyni WhatsApp mesajının içində olur.

## İşə salma
```bash
# ffmpeg quraşdırılmalıdır (Docker istifadə etsəniz avtomatikdir)
npm install
npm start
```
**Heç bir `.env` faylı lazım deyil** — bütün konfiqurasiya `config.js` faylındadır
(bot tokeni daxil). Faylı redaktə edib istədiyiniz platformada deploy edə bilərsiniz.
Əlavə `.env` yaratmaq istəsəniz, onda yazan dəyərlər `config.js`-i override edir.

Telegram botuna `/start` yazın; QR code, Pair code və Log out düymələri dərhal görünəcək. İdarəetmə Telegram şəxsi çatında hər kəs üçün açıqdır. QR kod terminalda və `http://localhost:3000` səhifəsində də görünür.
Sessiya `sessions/` qovluğunda saxlanılır; restartdan sonra yenidən QR tələb olunmur.

## Konfiqurasiya (`config.js`)
| Açar | Default | İzah |
|---|---|---|
| `telegramBotToken` | `8832436942:AAFM9Qb-…` | BotFather tokeni |
| `port` | `3000` | Veb panel portu (platform öz PORT-unu verə bilər) |
| `sessionsDir` | `''` → `sessions/` | Sessiya qovluğu (volume üçün) |
| `maxParallel` | `0` → CPU-ya görə 2–4 | Eyni anda icra olunan sticker sayı |
| `reactions` | `true` | ⏳/✅/❌ reaksiyaları |
| `qrToken` | `''` | QR səhifəsi parolu (`?token=`) |
| `sticker.packName` | `OG creator` | WhatsApp-da paket adı |
| `sticker.publisher` | `Micro` | WhatsApp-da paket yazısı |
| `sticker.emojis` | `['🔊']` | Sticker emojisi |

## Qaydalar
- Həm şəxsi, həm qrup çatlarında işləyir.
- İstənilən iştirakçı şəxsi və qrup çatında əmri işlədə bilər.
- Yalnız videoya reply olunan `.asticker` emal olunur; digər mesajlara toxunulmur.
- Səs izi olmayan video (və ya səssiz GIF) üçün xəta mesajı göndərilir, səssiz sticker göndərilmir.
- Video ilk 10 saniyə ilə məhdudlaşır, maks. 25 MB.
- Xəta olsa çata qısa məlumat göndərilir; əmr mesajına ⏳ (işlənir), ✅ (hazırdır) və ya ❌ (xəta) reaksiyası qoyulur.
- Reply oluna bilən mənbələr: adi video, dairəvi video (video mesaj), video faylı (sənəd kimi göndərilmiş), bir dəfə baxılan video.

## Səs dəstəyi
Videonun səsi hansı formatda olursa olsun (AAC, MP3, Opus, Vorbis, AC3, FLAC, PCM, AMR, 5.1, 8–96 kHz) `ffmpeg` ilə
mono 48 kHz Ogg/Opus səsə çevrilir (`src/media.js`). Çoxlu audio izi varsa "default" işarəli iz seçilir.
Səs və sticker kadrları paralel hazırlanır; kitabxananın öz səs çıxarışı alınmasa avtomatik ehtiyat variantlar işləyir.

## Testlər
`npm test` — səs çevirmə (15 hal) və əmr aşkarlama (10 hal) testləri. `ffmpeg` və `ffprobe` lazımdır (WhatsApp-a qoşulmadan işləyir).

## İstəyə bağlı env (bütünü `config.js`-də, `.env` OPTIONAL)
`TELEGRAM_BOT_TOKEN`, `PORT`, `SESSIONS_DIR` (volume üçün), `MAX_PARALLEL`, `REACTIONS=off` (⏳/✅/❌ reaksiyalarını söndürür), `QR_TOKEN` (QR səhifəsini `?token=` ilə qorumaq üçün), `WA_PACK_NAME`, `WA_PACK_PUBLISHER`. Pair code üçün nömrəni ölkə kodu ilə rəqəmlər şəklində göndərin. Bax: `.env.example`.

## Deploy
Docker/Railway/Render üçün hazır: `Dockerfile`, `railway.toml`, `DEPLOY.md`. Sessiya qovluğunu volume-a qoyun (`/app/sessions`) ki, yenidən QR skan etməyə ehtiyac olmasın.
