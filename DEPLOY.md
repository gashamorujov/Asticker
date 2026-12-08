# Asticker Bot — İşə salma & deploy

Bot: **@downog_bot** (Telegram) → WhatsApp **+994773971756** ilə qoşulub.
Sticker paketi: **OG creator** / **Micro**.

## Əsas qayda: `.env` lazim deyil
Bütün konfiqurasiya **`config.js`** faylındadır (bot tokeni daxil).
Layihəni hər hansı yerdə (Railway, Render, VPS, Docker, ev kompüteri) deploy etsəniz
**problemsiz işləyir** — heç bir environment variable tələb olunmur.

`config.js`-də dəyişə biləcəyiniz açarlar:

| Açar | Default | İzah |
|---|---|---|
| `telegramBotToken` | `8832436942:AAFM9Qb-G-FhU7kKBjx0p2b3qEE5at2ZvuI` | BotFather tokeni |
| `port` | `3000` | Veb panel portu |
| `sessionsDir` | `''` → `<layihə>/sessions` | Sessiya qovluğu |
| `maxParallel` | `0` → CPU-ya görə 2–4 | Paralel sticker sayı |
| `reactions` | `true` | ⏳/✅/❌ reaksiyaları |
| `qrToken` | `''` | QR səhifəsinin parolu |
| `sticker.packName` | `OG creator` | WhatsApp paket adı |
| `sticker.publisher` | `Micro` | WhatsApp paket yazısı |

**İstəyə bağlı:** `.env` yaratmaq istəsəniz, onda yazan dəyərlər `config.js`-i override edir
(`TELEGRAM_BOT_TOKEN`, `PORT`, `SESSIONS_DIR`, `MAX_PARALLEL`, `REACTIONS=off`,
`QR_TOKEN`, `WA_PACK_NAME`, `WA_PACK_PUBLISHER`). Fayl lazım deyil.

## Necə işləyir
1. Telegram: `@downog_bot` → `/start` → menyu: 📷 QR code / 🔢 Pair code / 🚪 Log out.
2. WhatsApp: videoya **Reply** + `.asticker`.
3. Bot videonu mono 48 kHz Opus səs + 512×512 animasiyalı WebP-ye çevirib
   Voice Sticker (paket: OG creator / Micro) kimi göndərir.

Məhdudiyyətlər: video ≤ 25 MB, ≤ 10 saniyə, səs olmalıdır.

## Lokal
```bash
npm install
node index.js
```
Veb panel: http://localhost:3000 · `/health` → `{"ok":true,"whatsapp":"open"}`

## Docker
```bash
docker build -t asticker-bot .
docker run -d --name asticker -p 3000:3000 \
  -v asticker-sessions:/app/sessions \
  --restart unless-stopped asticker-bot
```
Token üçün heç bir `-e` lazım deyil (config.js-da var).

## Railway
`railway.toml` (Dockerfile builder + `/health` healthcheck + `restartPolicyType=always`) repoda var.
1. **New Project → Deploy from GitHub repo** (bu qovluğu repoya atın).
2. **Variables** — boş buraxın; lazım olsa `SESSIONS_DIR=/app/sessions` yazın.
3. **Volumes → `/app/sessions`** (mütləq — sessiya itməsin, yeni QR skan etməyə ehtiyac olmasın).
4. Deploy. Telegram-da `/start` → 📷 QR code → WhatsApp → **Bağlı cihazlar → Cihaz bağla** (yalnız ilk dəfə).

## Render
Web Service → Dockerfile → Disk `/app/sessions` → Deploy. Variables boş.

## VPS
```bash
git clone <repo> && cd asticker-bot
npm install --omit=dev
node index.js     # systemd/pm2 ilə daimi işə salın
```
`ffmpeg` və `ffprobe` sistemdə olmalıdır (`apt install ffmpeg`).

## Sessiya
`sessions/auth` **artıq qoşulmuş** vəziyyətdədir (registered + paired). Bu qovluğu
deploy etdiyiniz yerdə daşısanız, WhatsApp dərhal qoşulur — yeni QR skan etməyə ehtiyac yoxdur.
Telefondan "çıxış" olarsa sessiya silinir və bot özü yeni QR yaradır (QR düyməsi ilə alın).

## Təhlükəsizlik
Token `config.js` içindədir (repoya `commit` edəndə diqqət).
Token `@BotFather` vasitəsilə yaradıldı və chatda açıq gönərilib — şübhə varsa
`/revoke` ilə ləğv edib yenisini alın, sonra `config.js`-i yeniləyin.
