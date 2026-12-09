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

  var api = {
    FREE_DAILY_LIMIT: FREE_DAILY_LIMIT,
    MAX_FILE_SIZE: MAX_FILE_SIZE,
    classifyFile: classifyFile,
    validateMediaMeta: validateMediaMeta,
    canExport: canExport,
    resolveAudioPlan: resolveAudioPlan,
    limitReached: limitReached
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  global.StikerCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
