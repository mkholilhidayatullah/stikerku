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

  // Mode tampilan stiker (18 Des 2026), sama seperti panel:
  // - 'utuh' (bawaan Studio sejak awal): konten UTUH masuk 512
  //   (decrease) + pad TRANSPARAN; tidak ada isi terpotong, piksel
  //   isi lebih sedikit sehingga fps/kualitas lebih tinggi di batas
  //   880 KB yang sama (video potret tampil lebih sempit).
  // - 'crop': isi memenuhi 512x512 (increase + crop tengah), tepi
  //   terpotong seperti stiker saluran lama.
  function normalizeFitMode(v) {
    return v === 'crop' ? 'crop' : 'utuh';
  }

  // Rantai filter penyesuai bingkai 512x512 sesuai mode tampilan.
  // libwebp di core wasm mempertahankan kanal alfa sehingga area pad
  // mode utuh tampil transparan di WA.
  // Skala != 1: bingkai persegi yang sudah jadi diskalakan ke
  // 512*skala lalu di-crop (skala > 1) / di-pad transparan (skala < 1)
  // kembali ke 512x512 dari tengah — persis pratinjau di Studio.
  function frameFilter(scale, fit) {
    var base = normalizeFitMode(fit) === 'crop'
      ? 'scale=' + STICKER_SIZE + ':' + STICKER_SIZE +
        ':force_original_aspect_ratio=increase,format=rgba,crop=' +
        STICKER_SIZE + ':' + STICKER_SIZE
      : 'scale=' + STICKER_SIZE + ':' + STICKER_SIZE +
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

  // ======================================================================
  // STIKER BERGERAK HQ — ENCODE PER-FRAME + MUX (tanpa libwebp_anim)
  // ----------------------------------------------------------------------
  // libwebp_anim (ffmpeg/ffmpeg.wasm) TIDAK mengekspos keyframe berkala
  // (kmin/kmax ala img2webp di panel/bot). Terbukti 17 Des 2026 pada
  // video ramai 18 dtk: jalur lama Studio menghasilkan blok hitam rusak
  // (kelebihan piksel hitam s.d. +39 poin persen vs sumber, 40 frame
  // >5pp) dan tangga lama jatuh ke q35/10 dtk. Menaikkan kualitas delta
  // hanya mengurangi, tidak menghilangkan (q80 masih +1pp di video itu,
  // +26pp di uji fade-in sintetis) — jadi delta tidak dipakai lagi.
  //
  // Jalur baru, selaras profil HQ panel (24 fps, kualitas dulu, loop
  // dipendekkan sebelum kualitas jatuh):
  //   1. ffmpeg meng-encode frame sebagai WebP STILL terpisah
  //      (libwebp, frame%03d.webp) — setiap frame keyframe penuh.
  //   2. muxAnimatedWebP() di bawah merakitnya jadi WebP animasi
  //      (VP8X+ANIM+ANMF full-canvas, no-blend) murni di JS.
  //   3. Karena frame berdiri sendiri, loop bisa dipotong SETELAH
  //      encode: mux mengambil prefix frame terpanjang yang muat
  //      STICKER_MAX_BYTES. Satu encode q62 biasanya cukup; kualitas
  //      hanya turun (62 -> 55 -> 45 -> fps turun) bila loop hasil
  //      prefix terlalu pendek (< 2 dtk) padahal klipnya lebih panjang.
  // Terukur video 18 dtk itu: q62/24fps/2,5 dtk = 833.176 B, frame
  // bersih (kelebihan hitam maks -0,02pp, MAE 3,02 vs sumber).
  // ======================================================================
  // FULL DURASI (pilihan Kholi 18 Des 2026): durasi dipertahankan,
  // kualitas lalu fps turun; loop hanya terpotong prefix-mux di
  // tingkat terakhir bila mustahil. Selaras tangga panel/bot.
  var STICKER_QUALITIES = [
    { fps: 24, quality: 62 }, { fps: 24, quality: 50 },
    { fps: 24, quality: 38 }, { fps: 20, quality: 38 },
    { fps: 20, quality: 28 }, { fps: 15, quality: 38 },
    { fps: 15, quality: 28 }, { fps: 12, quality: 28 },
    { fps: 12, quality: 18 }, { fps: 10, quality: 20 },
    { fps: 10, quality: 12 }, { fps: 8, quality: 25 },
    { fps: 8, quality: 15 }, { fps: 6, quality: 35 },
    { fps: 5, quality: 35 }, { fps: 4, quality: 25 }
  ];

/* ======================================================================
 * ENCODER PROFESIONAL (prompt Kholi 18 Des 2026): multi-konfigurasi
 * 12/15/20/24 fps dipilih skor visual, estimasi ukuran dari sampel,
 * validasi WebP 512, opsi potong >10 dtk jadi stiker berurutan.
 * Batas SALURAN tetap 880 KB (terbukti terbit); batas resmi paket
 * stiker 500 KB/10 dtk hanya DITANDAI di validasi, tidak diturunkan.
 * ====================================================================== */
var PACK_MAX_BYTES = 500 * 1024;
var PACK_MAX_SEC = 10;

/* Estimasi byte: sampel = byte 1 dtk pada 24 fps q55 (panel) — basis
 * dikalibrasi ulang lewat sampleQuality. Model (q/55)^0,6 dari tangga
 * full-durasi terukur video ramai 18 dtk Kholi. */
function estimateStickerBytes(sampleBytesPerSec, fps, quality, durationSec, sampleQuality) {
  const sq = sampleQuality || 55;
  if (!(sampleBytesPerSec > 0) || !(durationSec > 0)) return 0;
  // Koreksi q rendah terukur 18 Des 2026 (video ramai 18 dtk):
  // estimasi polos meleset +28% di q6, +15% di q8, +2% di q12 —
  // tanpa koreksi kandidat teratas gagal muat dan render mengulang.
  const lowQ = quality < 15 ? 1 + (15 - quality) * 0.03 : 1;
  return Math.round(sampleBytesPerSec * durationSec * (fps / 24) *
    Math.pow(quality / sq, 0.6) * lowQ);
}

/* Skor visual 0-100: kehalusan gerakan (fps, jenuh di ~24) +
 * ketajaman (SSIM bila ada, selain itu proksi kualitas) + ruang
 * ukuran. FPS tertinggi tidak otomatis menang: q sangat rendah
 * kalah dari fps sedikit lebih rendah tapi jauh lebih tajam. */
function scoreStickerConfig(cfg) {
  const fps = Math.max(1, cfg.fps || 1);
  const smooth = 50 * (1 - Math.exp(-fps / 10));
  const sharp = (typeof cfg.ssim === 'number' && cfg.ssim > 0)
    ? 45 * Math.pow(Math.min(1, cfg.ssim), 6)
    : 45 * ((cfg.quality || 0) / ((cfg.quality || 0) + 6)) /* proksi dikalibrasi SSIM uji 18 Des: q12~0,951 q28~0,955, beda tajam kecil */;
  const head = cfg.bytes && cfg.targetBytes
    ? 5 * Math.max(0, 1 - cfg.bytes / cfg.targetBytes) : 0;
  return Math.round((smooth + sharp + head) * 10) / 10;
}

/* Kandidat multi-konfigurasi: untuk tiap fps target, kualitas
 * tertinggi yang estimasinya muat, lalu urut skor visual menurun.
 * Hanya kandidat yang estimasinya muat yang dikembalikan. */
function planStickerCandidates(sampleBytesPerSec, durationSec, opts) {
  opts = opts || {};
  const target = opts.targetBytes || (880 * 1024 - 8 * 1024);
  const sq = opts.sampleQuality || 55;
  const fpsList = opts.fpsList || [24, 20, 15, 12, 10, 8, 6];
  const out = [];
  for (const fps of fpsList) {
    if (!(sampleBytesPerSec > 0) || !(durationSec > 0)) break;
    // Balik model estimasi: q maks agar estimasi <= target*0,98.
    const ratio = (target * 0.98) / (sampleBytesPerSec * durationSec * (fps / 24));
    let q = Math.floor(sq * Math.pow(ratio, 1 / 0.6));
    q = Math.max(0, Math.min(85, q));
    while (q >= 5 && estimateStickerBytes(sampleBytesPerSec, fps, q, durationSec, sq) > target * 0.98) q--;
    if (q < 5) continue; // fps ini mustahil muat walau q minimum
    const est = estimateStickerBytes(sampleBytesPerSec, fps, q, durationSec, sq);
    out.push({ fps, quality: q, estBytes: est, durationSec,
      score: scoreStickerConfig({ fps, quality: q, bytes: est, targetBytes: target }) });
  }
  return out.sort((a, b) => b.score - a.score);
}

/* Potong video >10 dtk jadi bagian berurutan seimbang, tiap bagian
 * <=10 dtk (batas resmi paket) dan mandiri sebagai stiker. */
function planSplitParts(durationSec, maxPartSec) {
  const maxP = maxPartSec || PACK_MAX_SEC;
  if (!(durationSec > 0)) return [];
  const n = Math.max(1, Math.ceil(durationSec / maxP));
  const each = durationSec / n;
  const parts = [];
  for (let i = 0; i < n; i++) {
    const start = Math.round(i * each * 100) / 100;
    const end = Math.round(Math.min(durationSec, (i + 1) * each) * 100) / 100;
    parts.push({ index: i + 1, total: n, start, end, duration: Math.round((end - start) * 100) / 100 });
  }
  return parts;
}

/* Validasi WebP animasi dari byte-nya (tanpa decoder): RIFF/WEBP,
 * canvas VP8X, jumlah frame ANMF + durasi total. channelOk memakai
 * batas saluran 880 KB; packOk menandai batas resmi paket
 * 500 KB/10 dtk. issues[] bahasa manusia untuk log/UI. */
function validateStickerWebP(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
  const res = { bytes: b.length, isWebP: false, animated: false, width: 0, height: 0,
    frames: 0, durationMs: 0, channelOk: false, packOk: false, issues: [] };
  const tag = (o) => String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]);
  const u32 = (o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
  const u24 = (o) => b[o] | (b[o + 1] << 8) | (b[o + 2] << 16);
  if (b.length < 20 || tag(0) !== 'RIFF' || tag(8) !== 'WEBP') {
    res.issues.push('bukan berkas WebP'); return res;
  }
  res.isWebP = true;
  let o = 12;
  while (o + 8 <= b.length) {
    const type = tag(o); const size = u32(o + 4); const data = o + 8;
    if (type === 'VP8X' && size >= 10) {
      res.animated = !!(b[data] & 0x02);
      res.width = u24(data + 4) + 1; res.height = u24(data + 7) + 1;
    } else if (type === 'ANMF' && size >= 16) {
      res.frames++; res.durationMs += u24(data + 12);
      if (!res.width) { res.width = u24(data + 6) + 1; res.height = u24(data + 9) + 1; }
    } else if (type === 'VP8 ' || type === 'VP8L') {
      res.frames = Math.max(res.frames, 1);
    }
    o = data + size + (size % 2);
  }
  if (res.frames > 1) res.animated = true;
  if (res.width !== 512 || res.height !== 512) res.issues.push(`canvas ${res.width}x${res.height}, wajib 512x512`);
  if (!res.frames) res.issues.push('tidak ada frame');
  if (b.length > 880 * 1024) res.issues.push(`ukuran ${b.length} B melewati batas saluran 880 KB`);
  res.channelOk = res.isWebP && res.width === 512 && res.height === 512 &&
    res.frames > 0 && b.length <= 880 * 1024;
  res.packOk = res.channelOk && b.length <= PACK_MAX_BYTES && res.durationMs <= PACK_MAX_SEC * 1000;
  if (res.channelOk && !res.packOk) {
    res.issues.push('lolos saluran 880 KB, di atas batas resmi paket 500 KB/10 dtk');
  }
  return res;
}

  function stickerQuality(idx) {
    var i = (typeof idx === 'number' && isFinite(idx)) ? Math.floor(idx) : 0;
    if (i < 0) i = 0;
    if (i > STICKER_QUALITIES.length - 1) i = STICKER_QUALITIES.length - 1;
    return STICKER_QUALITIES[i];
  }

  function pickStickerQualityIndex(sampleBytesPerSec, durationSec) {
    var effDur = clampStickerDuration(durationSec);
    var rate = sampleBytesPerSec;
    if (!(typeof rate === 'number' && isFinite(rate) && rate > 0)) return 0;
    for (var i = 0; i < STICKER_QUALITIES.length; i++) {
      var q = STICKER_QUALITIES[i];
      var pred = rate * effDur * (q.fps / 24) * Math.pow(q.quality / 62, 0.6);
      if (pred <= STICKER_MAX_BYTES * 0.97) return i;
    }
    return STICKER_QUALITIES.length - 1;
  }

  /**
   * planStickerEncode({sampleBytesPerSec, durationSec, qualityIndex})
   *   -> {fps, quality, encodeSec, effDur}
   * Berapa detik frame yang perlu di-encode pada tingkat kualitas ini.
   * Sampel 1 detik q62 (studio.js) memberi laju byte/detik; encodeSec
   * diberi margin 1,35x dari target loop agar prefix-mux bisa memakai
   * anggaran 880 KB hampir penuh walau sampel melebih-lebihkan laju.
   * Tanpa sampel / klip pendek (<= 3 dtk): encode seluruh klip.
   */
  function planStickerEncode(opts) {
    opts = opts || {};
    var effDur = clampStickerDuration(opts.durationSec);
    var q = stickerQuality(opts.qualityIndex);
    var encodeSec = effDur; // full durasi
    var est = estimateStickerBytes(opts.sampleBytesPerSec, q.fps, q.quality, effDur, 62);
    return { fps: q.fps, quality: q.quality, encodeSec: encodeSec, effDur: effDur,
      estBytes: est,
      score: scoreStickerConfig({ fps: q.fps, quality: q.quality, bytes: est, targetBytes: STICKER_MAX_BYTES }),
      candidates: planStickerCandidates(opts.sampleBytesPerSec, effDur,
        { targetBytes: STICKER_MAX_BYTES, sampleQuality: 62 }),
      splitParts: planSplitParts(opts.durationSec) };
  }

  // Bila semua frame hasil encode muat tetapi totalnya jauh di bawah
  // anggaran dan klip sebenarnya lebih panjang (sampel melebih-lebihkan
  // laju), encode sekali lagi lebih panjang. -> encodeSec berikutnya
  // atau 0 bila tidak perlu.
  function stickerExtendEncodeSec(res) {
    if (!res || res.framesUsed < res.totalFrames) return 0;
    if (!(res.encodeSec < res.effDur - 0.01)) return 0;
    if (!(res.totalBytes > 0 && res.totalBytes < STICKER_MAX_BYTES * 0.72)) return 0;
    var next = Math.min(res.effDur,
      Math.max(res.encodeSec * 1.3, res.encodeSec * STICKER_MAX_BYTES * 0.95 / res.totalBytes));
    return Math.round(next * 100) / 100;
  }

  // Turun kualitas hanya bila loop prefix terlalu pendek (< 2 dtk)
  // padahal klipnya lebih panjang dari itu. Hasil kualitas lebih rendah
  // hanya diterima studio.js bila loopnya >= 1,25x lebih panjang
  // (atau loop sekarang < 1 dtk, tidak layak pakai).
  function stickerQualityFallback(res) {
    if (!res || res.qualityIndex >= STICKER_QUALITIES.length - 1) return false;
    return res.loopSec < res.effDur - 0.05;
  }

  /**
   * buildStickerFrameArgs({input, outputPattern, encodeSec, fps,
   *                        quality, scale, startSec}) -> string[]
   * Encode urutan frame WebP still 512x512 (libwebp, BUKAN
   * libwebp_anim). outputPattern mis. 'frame%03d.webp'. startSec > 0
   * memakai -ss sebelum -i (sampel laju byte dari tengah klip).
   */
  function buildStickerFrameArgs(opts) {
    opts = opts || {};
    var args = [];
    if (typeof opts.startSec === 'number' && opts.startSec > 0) {
      args.push('-ss', fmtSec(opts.startSec));
    }
    args.push('-i', opts.input || 'input');
    var fps = (typeof opts.fps === 'number' && opts.fps > 0) ? opts.fps : 24;
    var quality = (typeof opts.quality === 'number' && isFinite(opts.quality))
      ? opts.quality : 62;
    var encodeSec = (typeof opts.encodeSec === 'number' && opts.encodeSec > 0)
      ? Math.min(opts.encodeSec, STICKER_MAX_DURATION) : STICKER_MAX_DURATION;
    return args.concat([
      '-vf', 'fps=' + fps + ',' + frameFilter(opts.scale, opts.fit),
      '-t', fmtSec(encodeSec),
      '-an',
      '-c:v', 'libwebp',
      '-quality', String(quality),
      '-compression_level', '4',
      opts.outputPattern || 'frame%03d.webp'
    ]);
  }

  function readU32LE(bytes, off) {
    return (bytes[off] | (bytes[off + 1] << 8) |
      (bytes[off + 2] << 16) | (bytes[off + 3] << 24)) >>> 0;
  }
  function fourccAt(bytes, off) {
    return String.fromCharCode(bytes[off], bytes[off + 1], bytes[off + 2], bytes[off + 3]);
  }
  // Subchunk gambar dari satu WebP still: ALPH (bila ada) + VP8 /VP8L,
  // persis byte aslinya termasuk header & padding. null bila bukan
  // WebP still yang sah / tidak ada bitstream gambar.
  function stillImageChunks(bytes) {
    if (!bytes || bytes.length < 20) return null;
    if (fourccAt(bytes, 0) !== 'RIFF' || fourccAt(bytes, 8) !== 'WEBP') return null;
    var parts = [];
    var hasImage = false;
    var hasAlpha = false;
    var off = 12;
    while (off + 8 <= bytes.length) {
      var cc = fourccAt(bytes, off);
      var size = readU32LE(bytes, off + 4);
      var total = 8 + size + (size % 2);
      if (off + total > bytes.length) return null;
      if (cc === 'ALPH' || cc === 'VP8 ' || cc === 'VP8L') {
        parts.push(bytes.subarray(off, off + total));
        if (cc === 'ALPH') hasAlpha = true; else hasImage = true;
      }
      off += total;
    }
    if (!hasImage) return null;
    var len = 0;
    parts.forEach(function (p) { len += p.length; });
    var out = new Uint8Array(len);
    var pos = 0;
    parts.forEach(function (p) { out.set(p, pos); pos += p.length; });
    return { data: out, hasAlpha: hasAlpha };
  }

  /**
   * muxAnimatedWebP(frameBytesList, {fps, maxBytes})
   *   -> {bytes, frameCount, totalFrames, durationMs} | null
   * Merakit WebP still 512x512 menjadi WebP animasi loop tak hingga:
   * VP8X (flag animasi + alfa) + ANIM (latar transparan, loop 0) +
   * ANMF full-canvas per frame (x/y 0, 512x512, flags no-blend agar
   * alfa pad transparan ikut diganti tiap frame — tidak ada sisa
   * frame sebelumnya, tidak ada delta, tidak ada blok hitam).
   * Durasi frame dari fps dengan pembulatan kumulatif (24 fps ->
   * 42/41/42... ms, total tepat). Bila maxBytes diberikan, hanya
   * prefix frame terpanjang yang muat yang diambil (loop dipendekkan,
   * kualitas tidak dikorbankan); frame pertama saja yang melewati
   * maxBytes -> null. Frame tidak sah menghentikan prefix.
   */
  function muxAnimatedWebP(frameBytesList, opts) {
    opts = opts || {};
    if (!frameBytesList || !frameBytesList.length) return null;
    var fps = (typeof opts.fps === 'number' && opts.fps > 0) ? opts.fps : 24;
    var maxBytes = (typeof opts.maxBytes === 'number' && opts.maxBytes > 0)
      ? opts.maxBytes : Infinity;
    var overhead = 12 + (8 + 10) + (8 + 6); // RIFF/WEBP + VP8X + ANIM
    var frames = [];
    var total = overhead;
    for (var i = 0; i < frameBytesList.length; i++) {
      var still = stillImageChunks(frameBytesList[i]);
      if (!still) break;
      var anmfTotal = 8 + 16 + still.data.length;
      if (total + anmfTotal > maxBytes) break;
      total += anmfTotal;
      frames.push(still);
    }
    if (!frames.length) return null;
    var hasAlpha = frames.some(function (f) { return f.hasAlpha; });
    var out = new Uint8Array(total);
    var pos = 0;
    function putAscii(s) { for (var k = 0; k < s.length; k++) out[pos++] = s.charCodeAt(k); }
    function putU32(v) { writeU32LE(out, pos, v); pos += 4; }
    function putU24(v) {
      out[pos++] = v & 0xff; out[pos++] = (v >>> 8) & 0xff; out[pos++] = (v >>> 16) & 0xff;
    }
    putAscii('RIFF'); putU32(total - 8); putAscii('WEBP');
    putAscii('VP8X'); putU32(10);
    out[pos++] = 0x02 | (hasAlpha ? 0x10 : 0); // animasi (+ alfa)
    out[pos++] = 0; out[pos++] = 0; out[pos++] = 0;
    putU24(STICKER_SIZE - 1); putU24(STICKER_SIZE - 1);
    putAscii('ANIM'); putU32(6);
    out[pos++] = 0; out[pos++] = 0; out[pos++] = 0; out[pos++] = 0; // latar BGRA transparan
    out[pos++] = 0; out[pos++] = 0; // loop tak hingga
    var durationMs = 0;
    frames.forEach(function (still, idx) {
      var dur = Math.round((idx + 1) * 1000 / fps) - Math.round(idx * 1000 / fps);
      durationMs += dur;
      putAscii('ANMF'); putU32(16 + still.data.length);
      putU24(0); putU24(0); // x, y (dalam satuan 2 piksel)
      putU24(STICKER_SIZE - 1); putU24(STICKER_SIZE - 1);
      putU24(dur);
      out[pos++] = 2; // no-blend, tanpa dispose: frame mengganti kanvas penuh
      out.set(still.data, pos); pos += still.data.length;
    });
    return {
      bytes: out,
      frameCount: frames.length,
      totalFrames: frameBytesList.length,
      durationMs: durationMs
    };
  }

  /**
   * buildStickerArgs({kind, input, output, durationSec, scale}) -> string[]
   * - kind 'photo': satu bingkai WebP statis (libwebp), kualitas 82 —
   *   angka resep stiker foto si bot.
   * - kind 'video': urutan frame WebP still (output = pola nama frame,
   *   mis. 'frame%03d.webp') kualitas HQ 62/24fps untuk di-mux
   *   muxAnimatedWebP. libwebp_anim SENGAJA tidak dipakai lagi
   *   (korupsi blok hitam, lihat catatan di atas); untuk rencana
   *   encode adaptif pakai planStickerEncode + buildStickerFrameArgs.
   */
  function buildStickerArgs(opts) {
    opts = opts || {};
    var input = opts.input || 'input';
    var output = opts.output || 'sticker.webp';
    if (opts.kind === 'photo') {
      return ['-i', input,
        '-vf', frameFilter(opts.scale, opts.fit),
        '-frames:v', '1',
        '-c:v', 'libwebp',
        '-quality', '82',
        output];
    }
    return buildStickerFrameArgs({
      input: input,
      outputPattern: output,
      encodeSec: clampStickerDuration(opts.durationSec),
      fps: decideFps(opts.durationSec),
      quality: STICKER_QUALITIES[0].quality,
      scale: opts.scale, fit: opts.fit
    });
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
   * windowStart/windowEnd (opsional, potong jadi beberapa stiker):
   * jendela detik bagian ini pada garis waktu keluaran — audio asli
   * di-atrim jendela itu, audio tambahan digeser trimStart+jendela.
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
    var ws = (typeof opts.windowStart === 'number' && opts.windowStart > 0) ? opts.windowStart : 0;
    var we = (typeof opts.windowEnd === 'number' && isFinite(opts.windowEnd)) ? opts.windowEnd : 0;
    var hasWindow = we > ws;
    if (hasWindow) cap = Math.min(cap, we - ws);

    var args = [];
    var nIn = 0;
    var videoIdx = -1;
    var extraIdx = -1;
    if (opts.videoInput) { videoIdx = nIn++; args.push('-i', opts.videoInput); }
    if (opts.extraInput) { extraIdx = nIn++; args.push('-i', opts.extraInput); }

    function extraChain(label) {
      var chain = '[' + extraIdx + ':a]';
      if (hasWindow) {
        var eStart = ts + ws;
        var eEnd = hasTrimRange ? Math.min(te, ts + we) : ts + we;
        chain += 'atrim=start=' + fmtSec(eStart) + ':end=' + fmtSec(eEnd) + ',asetpts=PTS-STARTPTS,';
      } else if (hasTrimRange) {
        chain += 'atrim=start=' + fmtSec(ts) + ':end=' + fmtSec(te) + ',asetpts=PTS-STARTPTS,';
      } else if (ts > 0) {
        chain += 'atrim=start=' + fmtSec(ts) + ',asetpts=PTS-STARTPTS,';
      }
      return chain + 'volume=' + fmtSec(gExtra) + label;
    }
    function originalChain(label) {
      var chain = '[' + videoIdx + ':a]';
      if (hasWindow) {
        chain += 'atrim=start=' + fmtSec(ws) + ':end=' + fmtSec(we) + ',asetpts=PTS-STARTPTS,';
      }
      return chain + 'volume=' + fmtSec(gOrig) + label;
    }

    var filter;
    if (plan === 'original') {
      if (videoIdx < 0) return null;
      filter = originalChain('[aout]');
    } else if (plan === 'extra') {
      if (extraIdx < 0) return null;
      filter = extraChain('[aout]');
    } else if (plan === 'mix') {
      if (videoIdx < 0 || extraIdx < 0) return null;
      filter = originalChain('[o]') + ';' +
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
  function videoFrameFilter(scale, fit) { return frameFilter(scale, fit) + ',format=yuv420p'; }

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
      filterParts.push('[0:v]' + videoFrameFilter(opts.scale, opts.fit) + '[vout]');
      filterParts.push(extraChain(1, '[aout]'));
      var audioLen = hasTrimRange ? (te - ts)
        : (typeof opts.durationSec === 'number' ? opts.durationSec : 0);
      dur = clampVideoDuration(audioLen);
    } else {
      if (!opts.videoInput) return null;
      args.push('-i', opts.videoInput);
      var extraIdx = -1;
      if (opts.extraInput) { extraIdx = 1; args.push('-i', opts.extraInput); }
      filterParts.push('[0:v]' + videoFrameFilter(opts.scale, opts.fit) + '[vout]');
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
    normalizeFitMode: normalizeFitMode,
    frameFilter: frameFilter,
    STICKER_MAX_BYTES: STICKER_MAX_BYTES,
    STICKER_MAX_DURATION: STICKER_MAX_DURATION,
    decideFps: decideFps,
    buildStickerArgs: buildStickerArgs,
    STICKER_QUALITIES: STICKER_QUALITIES,
    stickerQuality: stickerQuality,
    planStickerEncode: planStickerEncode,
    pickStickerQualityIndex: pickStickerQualityIndex,
    stickerExtendEncodeSec: stickerExtendEncodeSec,
    stickerQualityFallback: stickerQualityFallback,
    PACK_MAX_BYTES: PACK_MAX_BYTES,
    PACK_MAX_SEC: PACK_MAX_SEC,
    estimateStickerBytes: estimateStickerBytes,
    scoreStickerConfig: scoreStickerConfig,
    planStickerCandidates: planStickerCandidates,
    planSplitParts: planSplitParts,
    validateStickerWebP: validateStickerWebP,
    buildStickerFrameArgs: buildStickerFrameArgs,
    muxAnimatedWebP: muxAnimatedWebP,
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
