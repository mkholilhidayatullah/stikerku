/* ============================================================================
 * STIKERKU.ID — studio-core.js
 * Seluruh logika keputusan Audio Sticker Studio dalam bentuk fungsi murni.
 * Tidak menyentuh DOM, tidak menyentuh browser API — bisa dipakai di browser
 * (window.StikerCore) maupun diuji di Node (module.exports).
 *
 * Bentuk "state" yang dipakai fungsi-fungsi di bawah:
 * {
 *   mediaKind:      'photo' | 'video' | null   // media utama yang dipilih
 *   hasExtraAudio:  boolean                    // audio tambahan sudah ada
 *   extraSource:    'upload' | 'record' | null // asal audio tambahan
 *   videoHasAudio:  boolean | null             // null = belum diketahui
 *   audioMode:      'original' | 'extra' | 'mix' // pilihan mode audio video
 *   originalVolume: number 0..1
 *   extraVolume:    number 0..1
 *   isPremium:      boolean
 *   exportCountToday: number                   // ekspor sukses hari ini
 *   dailyLimit:     number                     // batas ekspor gratis per hari
 * }
 * ========================================================================== */
(function (global) {
  'use strict';

  var FREE_DAILY_LIMIT = 3;
  var MAX_FILE_SIZE = 100 * 1024 * 1024; // 100 MB

  var PHOTO_EXTS = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'avif', 'svg', 'heic', 'heif'];
  var VIDEO_EXTS = ['mp4', 'webm', 'mov', 'mkv', 'avi', 'm4v', '3gp', 'ogv'];
  var AUDIO_EXTS = ['mp3', 'wav', 'ogg', 'oga', 'm4a', 'aac', 'opus', 'flac', 'weba'];

  function extOf(name) {
    if (!name || typeof name !== 'string') return '';
    var clean = name.split('?')[0].split('#')[0];
    var dot = clean.lastIndexOf('.');
    if (dot < 0 || dot === clean.length - 1) return '';
    return clean.slice(dot + 1).toLowerCase();
  }

  /**
   * classifyFile({type, name}) -> 'photo' | 'video' | 'audio' | 'invalid'
   * MIME type didahulukan; bila kosong/tidak dikenal, pakai ekstensi nama file.
   */
  function classifyFile(file) {
    if (!file) return 'invalid';
    var type = (file.type || '').toLowerCase();
    if (type.indexOf('image/') === 0) return 'photo';
    if (type.indexOf('video/') === 0) return 'video';
    if (type.indexOf('audio/') === 0) return 'audio';
    // Beberapa browser memberi type generik untuk mkv dll.
    if (type === 'video/x-matroska') return 'video';

    var ext = extOf(file.name);
    if (!ext) return 'invalid';
    if (PHOTO_EXTS.indexOf(ext) >= 0) return 'photo';
    if (VIDEO_EXTS.indexOf(ext) >= 0) return 'video';
    if (AUDIO_EXTS.indexOf(ext) >= 0) return 'audio';
    return 'invalid';
  }

  /**
   * validateMediaMeta({duration, size}) -> string[]
   * Mengembalikan daftar pesan kesalahan (Bahasa Indonesia). Array kosong = valid.
   */
  function validateMediaMeta(meta) {
    var errors = [];
    if (!meta || typeof meta !== 'object') {
      errors.push('Informasi file tidak dapat dibaca. File mungkin rusak.');
      return errors;
    }
    var duration = meta.duration;
    if (typeof duration !== 'number' || !isFinite(duration) || duration <= 0) {
      errors.push('Durasi media tidak valid. File mungkin rusak atau formatnya tidak didukung.');
    }
    var size = meta.size;
    if (typeof size !== 'number' || !isFinite(size) || size <= 0) {
      errors.push('Ukuran file tidak dapat dibaca. File mungkin rusak.');
    } else if (size > MAX_FILE_SIZE) {
      errors.push('Ukuran file terlalu besar. Batas maksimum adalah 100 MB.');
    }
    return errors;
  }

  function limitReached(state) {
    if (state.isPremium) return false;
    var limit = typeof state.dailyLimit === 'number' ? state.dailyLimit : FREE_DAILY_LIMIT;
    return (state.exportCountToday || 0) >= limit;
  }

  /**
   * canExport(state) -> { ok:boolean, reasons:string[] }
   * Aturan wajib:
   *  - Tanpa media            -> terblokir.
   *  - FOTO tanpa audio       -> terblokir (audio WAJIB untuk foto).
   *  - FOTO dengan audio      -> boleh (upload maupun rekaman).
   *  - VIDEO selalu boleh     -> dengan/tanpa audio tambahan, dengan/tanpa
   *                              trek audio asli.
   *  - Batas ekspor harian pengguna gratis tercapai -> terblokir.
   */
  function canExport(state) {
    var reasons = [];
    if (!state || !state.mediaKind) {
      reasons.push('Pilih foto atau video dulu untuk mulai membuat stiker.');
      return { ok: false, reasons: reasons };
    }
    if (state.mediaKind === 'photo' && !state.hasExtraAudio) {
      reasons.push('Foto belum punya suara. Tambahkan audio (upload atau rekam) agar foto bisa menjadi audio sticker.');
    }
    if (limitReached(state)) {
      reasons.push('Batas ekspor gratis hari ini sudah tercapai (maks ' +
        (typeof state.dailyLimit === 'number' ? state.dailyLimit : FREE_DAILY_LIMIT) +
        ' ekspor/hari). Aktifkan Premium untuk ekspor tanpa batas.');
    }
    return { ok: reasons.length === 0, reasons: reasons };
  }

  /**
   * resolveAudioPlan(state) -> { plan, gains:{original, extra} }
   * plan: 'original' | 'extra' | 'mix' | 'none'
   * gains berisi volume efektif tiap sumber (0 bila sumber tidak dipakai).
   */
  function resolveAudioPlan(state) {
    var volOriginal = typeof state.originalVolume === 'number' ? state.originalVolume : 1;
    var volExtra = typeof state.extraVolume === 'number' ? state.extraVolume : 1;
    var none = { plan: 'none', gains: { original: 0, extra: 0 } };

    if (!state || !state.mediaKind) return none;

    if (state.mediaKind === 'photo') {
      // Foto hanya punya satu sumber suara: audio tambahan.
      if (state.hasExtraAudio) {
        return { plan: 'extra', gains: { original: 0, extra: volExtra } };
      }
      return none;
    }

    // VIDEO
    var hasOriginal = state.videoHasAudio === true;
    var hasExtra = !!state.hasExtraAudio;
    var mode = state.audioMode || 'original';

    if (mode === 'mix') {
      if (hasOriginal && hasExtra) {
        return { plan: 'mix', gains: { original: volOriginal, extra: volExtra } };
      }
      if (hasExtra) return { plan: 'extra', gains: { original: 0, extra: volExtra } };
      if (hasOriginal) return { plan: 'original', gains: { original: volOriginal, extra: 0 } };
      return none;
    }
    if (mode === 'extra') {
      if (hasExtra) return { plan: 'extra', gains: { original: 0, extra: volExtra } };
      // Audio tambahan tidak ada -> jatuh ke audio asli bila tersedia.
      if (hasOriginal) return { plan: 'original', gains: { original: volOriginal, extra: 0 } };
      return none;
    }
    // mode 'original' (default)
    if (hasOriginal) return { plan: 'original', gains: { original: volOriginal, extra: 0 } };
    if (hasExtra) return { plan: 'extra', gains: { original: 0, extra: volExtra } };
    return none;
  }

  /* ========================================================================
   * EKSPOR STIKER WEBP & VOICE NOTE (dipakai ffmpeg.wasm lewat bridge)
   * Stiker WhatsApp WAJIB WebP 512x512 dan selalu TANPA suara; "audio
   * sticker" = stiker WebP + voice note OGG Opus terpisah. Fungsi-fungsi di
   * bawah hanya MEMBANGUN argumen ffmpeg (murni, bisa diuji di Node) —
   * eksekusinya dilakukan ffmpeg-bridge.js + studio.js.
   * ====================================================================== */
  var STICKER_SIZE = 512;
  var STICKER_MAX_BYTES = 880000;   // 880 KB — batas ukuran stiker WA ala bot
  var STICKER_MAX_DURATION = 10;    // detik — batas durasi stiker bergerak WA

  function fmtSec(n) {
    return String(Math.round((+n || 0) * 100) / 100);
  }

  function clampStickerDuration(durationSec) {
    var d = (typeof durationSec === 'number' && isFinite(durationSec) && durationSec > 0)
      ? durationSec : STICKER_MAX_DURATION;
    return Math.min(d, STICKER_MAX_DURATION);
  }

  /**
   * decideFps(durationSec) -> 20 | 15
   * Plafon fps stiker bergerak. Dulu 15/10 fps: gerakan terasa
   * patah-patah padahal hasil ukur video uji 30 fps menunjukkan ruang
   * ukuran 880 KB masih longgar (klip halus 4 dtk di 15 fps hanya
   * 137 KB, klip detail 4 dtk 639 KB). Sekarang klip pendek
   * (<= 6 detik) boleh 20 fps dan klip panjang 15 fps; tangga profil
   * di bawah yang menjaga ukuran tetap <= STICKER_MAX_BYTES dengan
   * menurunkan KUALITAS lebih dulu sebelum fps. Durasi tidak valid
   * dianggap kasus terburuk (10 detik -> 15 fps).
   */
  function decideFps(durationSec) {
    return 24; // plafon 24 fps; tangga profil yang menjaga 880 KB
  }

  // Skala ukuran stiker pilihan pengguna (fitur perbesar/perkecil):
  // 0,5 = isi stiker separuh bingkai (sisanya transparan), 1 = normal,
  // 2 = isi diperbesar 2x dari tengah (tepi terpotong). Bingkai hasil
  // SELALU 512x512 seperti syarat stiker WhatsApp.
  var STICKER_SCALE_MIN = 0.5;
  var STICKER_SCALE_MAX = 2;

  function clampStickerScale(scale) {
    var s = (typeof scale === 'number' && isFinite(scale) && scale > 0) ? scale : 1;
    return Math.min(STICKER_SCALE_MAX, Math.max(STICKER_SCALE_MIN, s));
  }

  // Rantai filter penyesuai bingkai 512x512. Dipilih PAD TRANSPARAN, bukan
  // crop: tidak ada isi gambar yang terpotong (konsisten dengan mode
  // "contain" pada stiker foto), dan libwebp/libwebp_anim di core wasm
  // mempertahankan kanal alfa sehingga area pad tampil transparan di WA.
  // Skala != 1: bingkai persegi yang sudah jadi diskalakan ke
  // 512*skala lalu di-crop (skala > 1) / di-pad transparan (skala < 1)
  // kembali ke 512x512 dari tengah — persis pratinjau di Studio.
  function frameFilter(scale) {
    var base =
      'scale=' + STICKER_SIZE + ':' + STICKER_SIZE +
      ':force_original_aspect_ratio=decrease,format=rgba,pad=' +
      STICKER_SIZE + ':' + STICKER_SIZE +
      ':(ow-iw)/2:(oh-ih)/2:color=0x00000000';
    var s = clampStickerScale(scale);
    if (s === 1) return base;
    var px = Math.max(2, Math.round(STICKER_SIZE * s / 2) * 2);
    return base +
      ',scale=' + px + ':' + px +
      ',crop=min(iw\\,' + STICKER_SIZE + '):min(ih\\,' + STICKER_SIZE + ')' +
      ',pad=' + STICKER_SIZE + ':' + STICKER_SIZE +
      ':(ow-iw)/2:(oh-ih)/2:color=0x00000000';
  }
  var FRAME_FILTER = frameFilter(1);

  // Tangga profil stiker bergerak. Tangga lama (15/75 -> 10/50 -> 8/36
  // -> 6/24 -> 5/16) menurunkan fps DAN kualitas sekaligus dalam langkah
  // kasar: sekali hasil melewati 880 KB, fps langsung anjlok (mis. klip
  // 8 dtk detail: 885 KB di profil 0, lalu jatuh ke 10 fps q50 702 KB —
  // gerakan patah-patah padahal masih ada ruang). Tangga baru
  // mengutamakan kehalusan: fps ditahan setinggi mungkin dan kualitas
  // diturunkan lebih dulu dalam langkah rapat; fps baru turun setelah
  // kualitas rendah pun tidak muat. Dua tangga karena anggaran byte per
  // frame klip panjang jauh lebih sempit daripada klip pendek — satu
  // tangga bersama membuat langkahnya tidak monoton untuk salah satu
  // kelompok durasi. Angka awal dipilih dari hasil ukur video uji
  // 30 fps (512x512, libwebp_anim): klip detail 4 dtk muat di
  // 20 fps q68 (785 KB), klip bernoise 4 dtk muat di 20 fps q52
  // (743 KB), klip detail 8 dtk butuh sekitar 15 fps q36.
  var STICKER_PROFILES = [          // klip pendek (<= 6 detik)
    { fps: 24, quality: 62 },
    { fps: 24, quality: 45 },
    { fps: 24, quality: 32 },
    { fps: 20, quality: 35 },
    { fps: 20, quality: 24 },
    { fps: 15, quality: 28 },
    { fps: 15, quality: 18 },
    { fps: 12, quality: 20 },
    { fps: 24, quality: 22, maxSec: 3 },
    { fps: 20, quality: 22, maxSec: 2 },
    { fps: 8, quality: 16 },
    { fps: 5, quality: 12 }
  ];
  var STICKER_PROFILES_LONG = [     // klip panjang (> 6 detik, maks 10)
    // Terkalibrasi libwebp_anim: video ramai 18 dtk muat 8 dtk q45
    // 850 KB; kualitas lama q18-25 membuang ruang yang sebenarnya ada.
    { fps: 24, quality: 55 },
    { fps: 24, quality: 45 },
    { fps: 24, quality: 35 },
    { fps: 24, quality: 50, maxSec: 8 },
    { fps: 24, quality: 45, maxSec: 8 },
    { fps: 24, quality: 55, maxSec: 6 },
    { fps: 24, quality: 50, maxSec: 5 },
    { fps: 24, quality: 55, maxSec: 4 },
    { fps: 24, quality: 55, maxSec: 3 },
    { fps: 20, quality: 45, maxSec: 3 },
    { fps: 15, quality: 35, maxSec: 3 },
    { fps: 8, quality: 22 },
    { fps: 5, quality: 15 }
  ];

  function stickerLadder(durationSec) {
    if (typeof durationSec !== 'number' || !isFinite(durationSec) || durationSec <= 0) {
      return STICKER_PROFILES;
    }
    return clampStickerDuration(durationSec) <= 6
      ? STICKER_PROFILES : STICKER_PROFILES_LONG;
  }

  // stickerProfileCount(durationSec) -> jumlah profil pada tangga
  // durasi tersebut (dipakai studio.js untuk batas pengulangan ekspor).
  function stickerProfileCount(durationSec) {
    return stickerLadder(durationSec).length;
  }

  // stickerProfile(idx, durationSec) -> {fps, quality}; indeks di luar
  // rentang dijepit ke profil terdekat (negatif -> 0, berlebih ->
  // profil terakhir). Tanpa durationSec dipakai tangga klip pendek.
  function stickerProfile(idx, durationSec) {
    var ladder = stickerLadder(durationSec);
    var i = (typeof idx === 'number' && isFinite(idx)) ? Math.floor(idx) : 0;
    if (i < 0) i = 0;
    if (i > ladder.length - 1) i = ladder.length - 1;
    return ladder[i];
  }

  // Prediksi profil awal dari sampel 1 detik q45 (encode murah) agar
  // tidak mencoba tangga satu-satu di ffmpeg.wasm yang lambat:
  // ukuran ~ sampel x detik x 0,5 x sqrt(q/45) x fps/24.
  function stickerStartProfile(sampleBytes, durationSec) {
    var ladder = stickerLadder(durationSec);
    var dur = clampStickerDuration(durationSec);
    if (!sampleBytes || sampleBytes <= 0) return 0;
    for (var i = 0; i < ladder.length; i++) {
      var prof = ladder[i];
      var eff = prof.maxSec ? Math.min(dur, prof.maxSec) : dur;
      var pred = sampleBytes * eff * 0.5 * Math.sqrt(prof.quality / 45) * (prof.fps / 24);
      if (pred <= STICKER_MAX_BYTES * 0.98) return i;
    }
    return ladder.length - 1;
  }

  // Profil berikutnya bila hasil masih kegedean: lompat adaptif
  // berdasarkan rasio kelebihan, bukan +1 tiap percobaan mahal.
  function stickerNextProfile(idx, sizeBytes, durationSec) {
    var last = stickerLadder(durationSec).length - 1;
    if (idx >= last) return last;
    var ratio = sizeBytes / STICKER_MAX_BYTES;
    var jump = ratio > 3 ? 4 : ratio > 2 ? 3 : ratio > 1.5 ? 2 : 1;
    return Math.min(idx + jump, last);
  }

  /**
   * buildStickerArgs({kind, input, output, durationSec, profile}) -> string[]
   * - kind 'photo': satu bingkai WebP statis (libwebp), kualitas 82 —
   *   angka resep stiker foto si bot.
   * - kind 'video': WebP bergerak (libwebp_anim), loop tak hingga, tanpa
   *   audio (-an), durasi dibatasi STICKER_MAX_DURATION. Profil tangga
   *   (indeks pada tangga durasi klip ini, lihat stickerProfile)
   *   menentukan fps & kualitas: fps efektif adalah yang lebih kecil
   *   antara plafon durasi decideFps() dan fps profil.
   */
  function buildStickerArgs(opts) {
    opts = opts || {};
    var input = opts.input || 'input';
    var output = opts.output || 'sticker.webp';
    if (opts.kind === 'photo') {
      return ['-i', input,
        '-vf', frameFilter(opts.scale),
        '-frames:v', '1',
        '-c:v', 'libwebp',
        '-quality', '82',
        output];
    }
    var dur = clampStickerDuration(opts.durationSec);
    var prof = stickerProfile(opts.profile, dur);
    var fps = Math.min(decideFps(dur), prof.fps);
    if (prof.maxSec) dur = Math.min(dur, prof.maxSec); // korbankan durasi loop demi fps
    if (opts.sampleSec) { dur = Math.min(dur, opts.sampleSec); fps = 24; prof = { fps: 24, quality: 45 }; }
    return ['-i', input,
      '-vf', 'fps=' + fps + ',' + frameFilter(opts.scale),
      '-t', fmtSec(dur),
      '-an',
      '-c:v', 'libwebp_anim',
      '-loop', '0',
      '-quality', String(prof.quality),
      '-compression_level', '4',
      output];
  }

  /* ========================================================================
   * METADATA PAKET STIKER (EXIF WebP)
   * WhatsApp membaca nama paket & penerbit stiker dari chunk EXIF di
   * dalam file WebP. Bot WA pemilik menyuntikkan metadata ini lewat
   * wa-sticker-formatter; fungsi murni di bawah melakukan hal yang sama
   * untuk keluaran web: payload JSON di dalam chunk 'EXIF'.
   * ====================================================================== */

  // Pengkode UTF-8 manual (termasuk pasangan surrogate / emoji) agar
  // fungsi ini identik di browser dan Node tanpa bergantung TextEncoder.
  function utf8Bytes(str) {
    var out = [];
    for (var i = 0; i < str.length; i++) {
      var code = str.charCodeAt(i);
      if (code < 0x80) {
        out.push(code);
      } else if (code < 0x800) {
        out.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
      } else if (code >= 0xd800 && code <= 0xdbff && i + 1 < str.length &&
                 str.charCodeAt(i + 1) >= 0xdc00 && str.charCodeAt(i + 1) <= 0xdfff) {
        var cp = 0x10000 + ((code - 0xd800) * 0x400) + (str.charCodeAt(i + 1) - 0xdc00);
        out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f),
                 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
        i++;
      } else if (code >= 0xd800 && code <= 0xdfff) {
        out.push(0xef, 0xbf, 0xbd); // surrogate yatim -> karakter pengganti
      } else {
        out.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f),
                 0x80 | (code & 0x3f));
      }
    }
    return out;
  }

  function writeU32LE(arr, off, val) {
    arr[off] = val & 0xff;
    arr[off + 1] = (val >>> 8) & 0xff;
    arr[off + 2] = (val >>> 16) & 0xff;
    arr[off + 3] = (val >>> 24) & 0xff;
  }

  /**
   * injectStickerExif(webpBytes, {packId, packName, publisher}) -> Uint8Array
   * Menyisipkan chunk EXIF berisi JSON metadata paket stiker WhatsApp
   * ({"sticker-pack-id", "sticker-pack-name", "sticker-pack-publisher",
   * "emojis":["🔊"]}) ke dalam RIFF WebP:
   * - chunk EXIF ditambahkan di akhir file (dengan byte padding bila
   *   ukuran payload ganjil) dan field ukuran RIFF diperbarui;
   * - bila ada chunk VP8X (format extended — semua WebP animasi),
   *   bit flag EXIF (0x08) dinyalakan pada byte flag VP8X;
   * - file sederhana VP8/VP8L tanpa VP8X tetap dibaca WhatsApp walau
   *   chunk EXIF-nya hanya menempel di akhir.
   * Input yang bukan WebP RIFF dikembalikan apa adanya (tidak diubah).
   */
  function injectStickerExif(webpBytes, meta) {
    if (!webpBytes || typeof webpBytes.length !== 'number' || webpBytes.length < 12) {
      return webpBytes;
    }
    var isRiff = webpBytes[0] === 0x52 && webpBytes[1] === 0x49 &&
                 webpBytes[2] === 0x46 && webpBytes[3] === 0x46;   // 'RIFF'
    var isWebp = webpBytes[8] === 0x57 && webpBytes[9] === 0x45 &&
                 webpBytes[10] === 0x42 && webpBytes[11] === 0x50; // 'WEBP'
    if (!isRiff || !isWebp) return webpBytes;

    meta = meta || {};
    var payload = utf8Bytes(JSON.stringify({
      'sticker-pack-id': meta.packId || '',
      'sticker-pack-name': meta.packName || '',
      'sticker-pack-publisher': meta.publisher || '',
      'emojis': ['🔊']
    }));
    var chunkTotal = 8 + payload.length + (payload.length % 2);
    var out = new Uint8Array(webpBytes.length + chunkTotal);
    out.set(webpBytes, 0);
    var off = webpBytes.length;
    out[off] = 0x45; out[off + 1] = 0x58; out[off + 2] = 0x49; out[off + 3] = 0x46; // 'EXIF'
    writeU32LE(out, off + 4, payload.length);
    out.set(payload, off + 8);
    // Byte padding (bila payload ganjil) sudah 0 pada array baru.
    writeU32LE(out, 4, out.length - 8); // ukuran RIFF = total - 8
    // VP8X selalu chunk pertama bila ada; byte flag-nya di offset 20.
    if (out[12] === 0x56 && out[13] === 0x50 && out[14] === 0x38 && out[15] === 0x58) { // 'VP8X'
      out[20] = out[20] | 0x08;
    }
    return out;
  }

  /**
   * buildVoiceNoteArgs({plan, videoInput, extraInput, output, gains,
   *                     trimStart, trimEnd, durationCapSec}) -> string[]|null
   * Membangun perintah konversi voice note OGG Opus mono 48 kHz (gaya
   * voice note WA, sejajar vn-audio.js di bot: libopus).
   * - plan 'original': audio dari videoInput saja + volumenya.
   * - plan 'extra'   : audio dari extraInput saja, dipotong trimStart..trimEnd
   *                    (indeks input menyesuaikan: 0 bila hanya ada extraInput
   *                    seperti mode foto, 1 bila videoInput juga diberikan).
   * - plan 'mix'     : keduanya digabung (amix) dengan volume masing-masing.
   * Mengembalikan null bila plan 'none'/tidak dikenal atau input wajib
   * untuk plan itu tidak tersedia.
   */
  function buildVoiceNoteArgs(opts) {
    opts = opts || {};
    var plan = opts.plan;
    if (!plan || plan === 'none') return null;
    var gains = opts.gains || {};
    var gOrig = typeof gains.original === 'number' ? gains.original : 1;
    var gExtra = typeof gains.extra === 'number' ? gains.extra : 1;
    var cap = clampStickerDuration(
      typeof opts.durationCapSec === 'number' ? opts.durationCapSec : STICKER_MAX_DURATION);
    var ts = (typeof opts.trimStart === 'number' && opts.trimStart > 0) ? opts.trimStart : 0;
    var te = (typeof opts.trimEnd === 'number' && isFinite(opts.trimEnd)) ? opts.trimEnd : 0;
    var hasTrimRange = te > ts;
    if (hasTrimRange) cap = Math.min(cap, te - ts);

    var args = [];
    var nIn = 0;
    var videoIdx = -1;
    var extraIdx = -1;
    if (opts.videoInput) { videoIdx = nIn++; args.push('-i', opts.videoInput); }
    if (opts.extraInput) { extraIdx = nIn++; args.push('-i', opts.extraInput); }

    function extraChain(label) {
      var chain = '[' + extraIdx + ':a]';
      if (hasTrimRange) {
        chain += 'atrim=start=' + fmtSec(ts) + ':end=' + fmtSec(te) + ',asetpts=PTS-STARTPTS,';
      } else if (ts > 0) {
        chain += 'atrim=start=' + fmtSec(ts) + ',asetpts=PTS-STARTPTS,';
      }
      return chain + 'volume=' + fmtSec(gExtra) + label;
    }

    var filter;
    if (plan === 'original') {
      if (videoIdx < 0) return null;
      filter = '[' + videoIdx + ':a]volume=' + fmtSec(gOrig) + '[aout]';
    } else if (plan === 'extra') {
      if (extraIdx < 0) return null;
      filter = extraChain('[aout]');
    } else if (plan === 'mix') {
      if (videoIdx < 0 || extraIdx < 0) return null;
      filter = '[' + videoIdx + ':a]volume=' + fmtSec(gOrig) + '[o];' +
        extraChain('[e]') +
        ';[o][e]amix=inputs=2:duration=first:dropout_transition=0[aout]';
    } else {
      return null;
    }

    return args.concat([
      '-filter_complex', filter,
      '-map', '[aout]',
      '-c:a', 'libopus', '-b:a', '64k', '-ar', '48000', '-ac', '1',
      '-t', fmtSec(cap),
      opts.output || 'voice-note.ogg'
    ]);
  }

  /* ========================================================================
   * EKSPOR VIDEO MP4 MENYATU (ffmpeg.wasm)
   * Satu file MP4 tempat gambar/video dan suara pilihan BENAR-BENAR jadi
   * satu — beda dengan stiker WhatsApp yang selalu senyap. Bingkai tetap
   * 512x512 pad seperti stiker, tetapi keluaran video memakai yuv420p
   * (format piksel MP4) dengan codec H.264 + AAC. libx264 TERSEDIA di
   * @ffmpeg/core 0.12.10: terverifikasi dari string biner ffmpeg-core.wasm
   * (opsi build "--enable-libx264", encoder "libx264" terdaftar).
   * Durasi keluaran dibatasi VIDEO_MAX_DURATION detik.
   * ====================================================================== */
  var VIDEO_MAX_DURATION = 30; // detik — batas durasi video MP4 menyatu

  // Varian rantai bingkai untuk MP4: rantai yang sama dengan stiker
  // (skala + pad 512x512), diakhiri format=yuv420p. Area pad yang tadinya
  // transparan (rgba) menjadi hitam saat alfa dibuang — wajar untuk video.
  function videoFrameFilter(scale) { return frameFilter(scale) + ',format=yuv420p'; }

  function clampVideoDuration(durationSec) {
    var d = (typeof durationSec === 'number' && isFinite(durationSec) && durationSec > 0)
      ? durationSec : VIDEO_MAX_DURATION;
    return Math.min(d, VIDEO_MAX_DURATION);
  }

  /**
   * buildVideoArgs({kind, plan, photoInput, videoInput, extraInput, output,
   *                 gains, trimStart, trimEnd, durationSec}) -> string[]|null
   * - kind 'photo': gambar diloop (-loop 1) menjadi video; suaranya WAJIB
   *   audio tambahan (dipotong trimStart..trimEnd + volume), durasi video
   *   mengikuti panjang audio setelah dipotong. Tanpa extraInput -> null.
   * - kind 'video': bingkai video dienkode ulang 512x512; audio mengikuti
   *   plan dari resolveAudioPlan: 'original' (audio video + volumenya),
   *   'extra' (audio tambahan yang dipotong menggantikan), 'mix' (amix
   *   keduanya), 'none' (tanpa trek audio — MP4 senyap, tetap sah).
   *   Durasi dibatasi VIDEO_MAX_DURATION.
   */
  function buildVideoArgs(opts) {
    opts = opts || {};
    var output = opts.output || 'video.mp4';
    var gains = opts.gains || {};
    var gOrig = typeof gains.original === 'number' ? gains.original : 1;
    var gExtra = typeof gains.extra === 'number' ? gains.extra : 1;
    var ts = (typeof opts.trimStart === 'number' && opts.trimStart > 0) ? opts.trimStart : 0;
    var te = (typeof opts.trimEnd === 'number' && isFinite(opts.trimEnd)) ? opts.trimEnd : 0;
    var hasTrimRange = te > ts;

    function extraChain(idx, label) {
      var chain = '[' + idx + ':a]';
      if (hasTrimRange) {
        chain += 'atrim=start=' + fmtSec(ts) + ':end=' + fmtSec(te) + ',asetpts=PTS-STARTPTS,';
      } else if (ts > 0) {
        chain += 'atrim=start=' + fmtSec(ts) + ',asetpts=PTS-STARTPTS,';
      }
      return chain + 'volume=' + fmtSec(gExtra) + label;
    }

    var args = [];
    var filterParts = [];
    var dur;

    if (opts.kind === 'photo') {
      if (!opts.photoInput || !opts.extraInput) return null;
      args.push('-loop', '1', '-i', opts.photoInput, '-i', opts.extraInput);
      filterParts.push('[0:v]' + videoFrameFilter(opts.scale) + '[vout]');
      filterParts.push(extraChain(1, '[aout]'));
      var audioLen = hasTrimRange ? (te - ts)
        : (typeof opts.durationSec === 'number' ? opts.durationSec : 0);
      dur = clampVideoDuration(audioLen);
    } else {
      if (!opts.videoInput) return null;
      args.push('-i', opts.videoInput);
      var extraIdx = -1;
      if (opts.extraInput) { extraIdx = 1; args.push('-i', opts.extraInput); }
      filterParts.push('[0:v]' + videoFrameFilter(opts.scale) + '[vout]');
      var plan = opts.plan || 'none';
      if (plan === 'original') {
        filterParts.push('[0:a]volume=' + fmtSec(gOrig) + '[aout]');
      } else if (plan === 'extra') {
        if (extraIdx < 0) return null;
        filterParts.push(extraChain(extraIdx, '[aout]'));
      } else if (plan === 'mix') {
        if (extraIdx < 0) return null;
        filterParts.push('[0:a]volume=' + fmtSec(gOrig) + '[o]');
        filterParts.push(extraChain(extraIdx, '[e]'));
        filterParts.push('[o][e]amix=inputs=2:duration=first:dropout_transition=0[aout]');
      } else if (plan !== 'none') {
        return null;
      }
      dur = clampVideoDuration(opts.durationSec);
    }

    var hasAudio = filterParts.length > 1;
    args.push('-filter_complex', filterParts.join(';'));
    args.push('-map', '[vout]');
    if (hasAudio) args.push('-map', '[aout]');
    args.push('-c:v', 'libx264', '-pix_fmt', 'yuv420p');
    if (hasAudio) args.push('-c:a', 'aac', '-b:a', '128k');
    args.push('-movflags', '+faststart', '-t', fmtSec(dur), output);
    return args;
  }

  var api = {
    FREE_DAILY_LIMIT: FREE_DAILY_LIMIT,
    MAX_FILE_SIZE: MAX_FILE_SIZE,
    classifyFile: classifyFile,
    validateMediaMeta: validateMediaMeta,
    canExport: canExport,
    resolveAudioPlan: resolveAudioPlan,
    limitReached: limitReached,
    STICKER_SIZE: STICKER_SIZE,
    STICKER_SCALE_MIN: STICKER_SCALE_MIN,
    STICKER_SCALE_MAX: STICKER_SCALE_MAX,
    clampStickerScale: clampStickerScale,
    frameFilter: frameFilter,
    STICKER_MAX_BYTES: STICKER_MAX_BYTES,
    STICKER_MAX_DURATION: STICKER_MAX_DURATION,
    decideFps: decideFps,
    buildStickerArgs: buildStickerArgs,
    STICKER_PROFILES: STICKER_PROFILES,
    STICKER_PROFILES_LONG: STICKER_PROFILES_LONG,
    stickerProfile: stickerProfile,
    stickerProfileCount: stickerProfileCount,
    stickerStartProfile: stickerStartProfile,
    stickerNextProfile: stickerNextProfile,
    injectStickerExif: injectStickerExif,
    buildVoiceNoteArgs: buildVoiceNoteArgs,
    VIDEO_MAX_DURATION: VIDEO_MAX_DURATION,
    buildVideoArgs: buildVideoArgs
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  global.StikerCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
