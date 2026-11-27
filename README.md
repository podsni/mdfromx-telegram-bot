# Bot Telegram mdfromx

Bot Telegram yang mengubah tautan X (Twitter) menjadi Markdown dengan [x.md / mdfromx](https://mdfromx.com/docs).

Kirim tautan postingan, profil, atau pencarian. Bot memanggil API publik mdfromx, lalu mengirim hasilnya sebagai teks Markdown. Jika hasilnya lebih dari 4096 karakter (batas pesan Telegram), teks dipecah ke beberapa pesan dan juga dikirim sebagai berkas `.md`.

## Cara kerja API

x.md adalah layanan baca-saja, gratis, tanpa login. Aturan utamanya: ganti `x.com` menjadi `mdfromx.com` pada URL, atau panggil permukaan versi `/api/v1/*`.

| Jenis | Contoh pemanggilan |
| --- | --- |
| Postingan / thread | `GET /api/v1/posts?url=https://x.com/{handle}/status/{id}` |
| Profil | `GET /api/v1/profiles/{handle}` |
| Pencarian | `GET /api/v1/search?q={query}` |
| Pengikut / diikuti | `GET /api/v1/profiles/{handle}/followers` |

**API key tidak wajib.** Permintaan anonim sudah cukup untuk postingan dan profil. Key opsional (`Authorization: Bearer xmd_…`) hanya menaikkan kuota pencarian, dari 5 menjadi 30 permintaan uncached per menit. Key tidak bisa didaftar sendiri — ajukan lewat [issue di repositori x-md](https://github.com/pc-style/x-md/issues).

Batas umum: 600 permintaan per menit per IP. Hasil postingan di-cache sekitar satu jam. Konten privat, dilindungi, atau dihapus tidak tersedia. Bot selalu mengirim `Accept: text/markdown` agar tidak menerima pratinjau HTML (yang biasanya dikirim ke crawler Telegram).

## Persyaratan

- Node.js 20 atau lebih baru
- Token bot Telegram dari [@BotFather](https://t.me/BotFather) (`/newbot`)

## Instalasi

```bash
cd mdfromx-telegram-bot
cp .env.example .env
# isi TELEGRAM_BOT_TOKEN di .env
npm install
```

## Variabel lingkungan

| Nama | Wajib | Keterangan |
| --- | --- | --- |
| `TELEGRAM_BOT_TOKEN` | Ya | Token dari @BotFather |
| `TELEGRAM_WEBHOOK_SECRET` | Ya, jika di-deploy ke Workers | Token rahasia webhook Telegram (huruf, angka, `_`, `-`, 1–256 karakter). Jangan di-commit. |
| `MDFROMX_API_KEY` | Tidak | Key opsional `xmd_…` untuk kuota pencarian yang lebih tinggi |

## Menjalankan

```bash
npm start
```

Bot memakai long polling. Biarkan proses ini berjalan. Untuk menjalankannya di latar belakang:

```bash
nohup npm start > bot.log 2>&1 &
```

## Perintah bot

- `/start` — pengantar
- `/help` — panduan
- `/search <kata kunci>` — cari postingan publik
- `/profile <username>` — baca profil dan postingan terbaru
- atau kirim langsung tautan `x.com` / `twitter.com` / `t.co`, atau `@username`

## Pengujian (tanpa menjalankan bot)

Uji parser dan pemecahan pesan:

```bash
npm test
```

Uji pemanggilan mdfromx langsung (tidak perlu API key):

```bash
npm run extract -- "https://x.com/trq212/status/2052809885763747935"
```


## Deploy (Cloudflare Workers)

Bot produksi memakai webhook Telegram di Cloudflare Workers, supaya tetap jalan tanpa proses di komputer lokal. Worker yang sudah berjalan: <https://mdfromx-telegram-bot.podsni0.workers.dev>.

1. Login Wrangler ke akun Cloudflare yang sama (`account_id` ada di `wrangler.jsonc`):

```bash
npx wrangler login
```

2. Pasang dependensi: `npm install`

3. Set secret di Worker. Nilainya tidak boleh dicatat di git atau di `wrangler.jsonc`:

```bash
npx wrangler secret put TELEGRAM_BOT_TOKEN
npx wrangler secret put TELEGRAM_WEBHOOK_SECRET
# opsional:
# npx wrangler secret put MDFROMX_API_KEY
```

`TELEGRAM_WEBHOOK_SECRET` boleh string acak (huruf, angka, `_`, atau `-`, panjang 1–256). Simpan nilainya; dipakai lagi saat `setWebhook`.

4. Deploy:

```bash
npm run deploy
```

5. Pasang webhook Telegram ke Worker, dengan `secret_token` yang sama dengan `TELEGRAM_WEBHOOK_SECRET`:

```bash
curl -sS -X POST "https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/setWebhook" \
  --data-urlencode "url=https://mdfromx-telegram-bot.podsni0.workers.dev/webhook" \
  --data-urlencode "secret_token=${TELEGRAM_WEBHOOK_SECRET}" \
  --data-urlencode "allowed_updates=message"
```

Cek status webhook:

```bash
curl -sS "https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/getWebhookInfo"
```

`GET /` atau `GET /health` bisa dipakai untuk cek apakah Worker hidup. Telegram harus mengirim header `X-Telegram-Bot-Api-Secret-Token`.

## Lisensi

Kode bot ini bebas dipakai. Konten yang diekstrak tetap milik penulisnya dan X; mdfromx tidak memberikan hak atas konten tersebut. mdfromx sendiri berlisensi MIT.
