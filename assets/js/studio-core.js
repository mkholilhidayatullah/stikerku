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
  var STICKER_MAX_BYTES = 512000;   // ±500 KB — batas aman ukuran stiker WA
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
   * decideFps(durationSec) -> 15 | 10
   * Klip pendek (<= 6 detik) dapat 15 fps supaya gerakannya halus; klip
   * lebih panjang turun ke 10 fps agar ukuran file tetap terkendali.
   * Durasi tidak valid dianggap kasus terburuk (10 detik -> 10 fps).
   */
  function decideFps(durationSec) {
    return clampStickerDuration(durationSec) <= 6 ? 15 : 10;
  }

  // Rantai filter penyesuai bingkai 512x512. Dipilih PAD TRANSPARAN, bukan
  // crop: tidak ada isi gambar yang terpotong (konsisten dengan mode
  // "contain" pada stiker foto), dan libwebp/libwebp_anim di core wasm
  // mempertahankan kanal alfa sehingga area pad tampil transparan di WA.
  var FRAME_FILTER =
    'scale=' + STICKER_SIZE + ':' + STICKER_SIZE +
    ':force_original_aspect_ratio=decrease,format=rgba,pad=' +
    STICKER_SIZE + ':' + STICKER_SIZE +
    ':(ow-iw)/2:(oh-ih)/2:color=0x00000000';

  /**
   * buildStickerArgs({kind, input, output, durationSec, retry}) -> string[]
   * - kind 'photo': satu bingkai WebP statis (libwebp).
   * - kind 'video': WebP bergerak (libwebp_anim), loop tak hingga, tanpa
   *   audio (-an), durasi dibatasi STICKER_MAX_DURATION.
   * - retry=true (percobaan kedua saat hasil > STICKER_MAX_BYTES): fps
   *   diturunkan ke maks 10 dan kualitas diturunkan 75 -> 45.
   */
  function buildStickerArgs(opts) {
    opts = opts || {};
    var input = opts.input || 'input';
    var output = opts.output || 'sticker.webp';
    if (opts.kind === 'photo') {
      return ['-i', input,
        '-vf', FRAME_FILTER,
        '-frames:v', '1',
        '-c:v', 'libwebp',
        '-quality', '90',
        output];
    }
    var dur = clampStickerDuration(opts.durationSec);
    var fps = decideFps(dur);
    var quality = 75;
    if (opts.retry) {
      fps = Math.min(fps, 10);
      quality = 45;
    }
    return ['-i', input,
      '-vf', 'fps=' + fps + ',' + FRAME_FILTER,
      '-t', fmtSec(dur),
      '-an',
      '-c:v', 'libwebp_anim',
      '-loop', '0',
      '-quality', String(quality),
      '-compression_level', '4',
      output];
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
  var VIDEO_FRAME_FILTER = FRAME_FILTER + ',format=yuv420p';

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
      filterParts.push('[0:v]' + VIDEO_FRAME_FILTER + '[vout]');
      filterParts.push(extraChain(1, '[aout]'));
      var audioLen = hasTrimRange ? (te - ts)
        : (typeof opts.durationSec === 'number' ? opts.durationSec : 0);
      dur = clampVideoDuration(audioLen);
    } else {
      if (!opts.videoInput) return null;
      args.push('-i', opts.videoInput);
      var extraIdx = -1;
      if (opts.extraInput) { extraIdx = 1; args.push('-i', opts.extraInput); }
      filterParts.push('[0:v]' + VIDEO_FRAME_FILTER + '[vout]');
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
    STICKER_MAX_BYTES: STICKER_MAX_BYTES,
    STICKER_MAX_DURATION: STICKER_MAX_DURATION,
    decideFps: decideFps,
    buildStickerArgs: buildStickerArgs,
    buildVoiceNoteArgs: buildVoiceNoteArgs,
    VIDEO_MAX_DURATION: VIDEO_MAX_DURATION,
    buildVideoArgs: buildVideoArgs
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  global.StikerCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
