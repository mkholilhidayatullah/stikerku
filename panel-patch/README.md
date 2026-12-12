# Panel Patch StikerKu — siap pasang sesudah bot hidup

Disiapkan 12 Des 2026 malam saat panel 661 mati (sesi WA kedaluwarsa,
pairing ulang ditangani terpisah). **Aturan Kholi: backup dulu via fitur
GitHub KiosPanel (repo PRIVAT, `session/` tidak ikut) sebelum mengubah
apa pun di panel.**

Sisi web yang berpasangan dengan patch ini SUDAH live: web mengirim
`settings.premiumToken`, header `Idempotency-Key`, dan permintaan
Downloader `quality:'720'`, serta menyaring pesan error di proxy tepi.

## 1. Premium akun di perangkat baru — `premium-verify.cjs`
Salin berkas ini ke folder API panel, lalu di titik validasi Premium
yang sekarang membaca `premiumCode` dari `premium-codes.json`:

```js
const { verifyPremiumToken } = require('./premium-verify.cjs');
const accountPremium = settings.premiumToken
  ? await verifyPremiumToken(settings.premiumToken) : false;
const isPremium = accountPremium || validPremiumCode(settings.premiumCode);
```

Terapkan di semua gerbang: prioritas antrean channel-jobs, durasi
60 dtk link, teks animasi, TTS, hapus latar, Emoji Mix, removebg
(`premiumToken` di form field untuk removebg).
Uji: login akun Premium di browser bersih → fitur Premium terbuka
tanpa memasukkan kode; akun Gratis tetap terkunci; token sampah ditolak.

## 2. Downloader YouTube format ringan
Di pemanggilan yt-dlp endpoint download, hormati `quality/maxHeight`
dari web (720) dan batasi format agar video panjang tidak ±160 MB:

```
-f "bv*[height<=720][ext=mp4]+ba[ext=m4a]/b[height<=720][ext=mp4]/b[height<=720]/b"
--merge-output-format mp4
```

Bila hasil gabungan tetap > 100 MB, turunkan ke 480p sekali lagi
sebelum menjawab. Sertakan `Content-Length` pada respons file.

## 3. Range/HEAD pada file hasil unduhan
Endpoint `/file/<token>`: dukung `HEAD` (header sama, tanpa body) dan
`Range: bytes=a-b` → balas `206` + `Content-Range` + `Accept-Ranges:
bytes` dengan potongan file yang diminta (fs.createReadStream
{start,end}). Proxy tepi web sudah meneruskan keduanya.

## 4. Saring error ffmpeg di server
Jangan pernah kembalikan stderr/banner ffmpeg ke klien. Log detailnya
di server saja; respons error cukup kode + pesan ramah, mis.
`{ ok:false, error:'Server gagal memproses berkasmu. Coba berkas lain ya.' }`.
(Proxy tepi web sudah menyaring sebagai lapis kedua.)

## 5. Idempotensi di server
Simpan peta `Idempotency-Key -> jobId` (TTL 15 menit, di memori cukup).
POST channel-jobs dengan kunci yang sudah ada → kembalikan jobId lama
dengan status 202, jangan buat job baru. Proxy tepi web sudah
melakukan ini juga; server adalah penegak terakhir bila proxy dilewati.

## 6. Tempel tautan YouTube segmen awal
Di job kind `link`: bila yt-dlp gagal mengunduh segmen (terutama
start=0), retry sekali otomatis di server dengan
`--download-sections` diganti unduh penuh terbatas durasi lalu potong
ffmpeg, sebelum menandai job failed. Web juga sudah retry sekali.
