/* Clipper StikerKu — logika murni (diuji di tests/clipper.test.js). */
(function (root) {
  'use strict';
  var STYLES = [
    { key: 'karaoke', name: 'Karaoke Kuning' },
    { key: 'putih', name: 'Putih Tebal' },
    { key: 'kotak', name: 'Kotak Hitam' },
  ];
  var FONTS = [
    { key: 'anton', name: 'Anton (tebal rapat)', family: "'Anton',sans-serif" },
    { key: 'montserrat', name: 'Montserrat ExtraBold', family: "'Montserrat',sans-serif" },
    { key: 'poppins', name: 'Poppins ExtraBold (bulat)', family: "'Poppins',sans-serif" },
    { key: 'archivo', name: 'Archivo Black (super tebal)', family: "'Archivo Black',sans-serif" },
    { key: 'bebas', name: 'Bebas Neue (tinggi rapat)', family: "'Bebas Neue',sans-serif" },
    { key: 'jakarta', name: 'Plus Jakarta Sans', family: "'Plus Jakarta Sans',sans-serif" },
  ];
  var ANIMS = [
    { key: 'pop', name: 'Pop kata' },
    { key: 'karaoke', name: 'Karaoke highlight' },
    { key: 'slideup', name: 'Slide-up' },
    { key: 'zoom', name: 'Zoom hook' },
    { key: 'bounce', name: 'Bounce' },
    { key: 'tetap', name: 'Tetap (tanpa animasi)' },
  ];
  var DURATIONS = [15, 30, 60];
  /* Reframe 9:16: crop tengah, ikuti wajah, atau utuh + latar blur.
     Nilai lama 'utuh' dipetakan ke 'blur' biar job lama tetap jalan. */
  var REFRAMES = [
    { key: 'crop', name: 'Crop tengah (penuh)' },
    { key: 'face', name: 'Ikuti wajah (face tracking)' },
    { key: 'blur', name: 'Utuh + latar blur' },
  ];
  function normalizeReframe(v) {
    if (v === 'utuh') return 'blur';
    for (var i = 0; i < REFRAMES.length; i++) if (REFRAMES[i].key === v) return v;
    return 'crop';
  }
  /* Mode lama panel: blur = 'utuh', crop/face = 'crop' (face jatuh ke
     crop tengah bila panel belum mendukung pelacakan wajah). */
  function legacyMode(reframe) {
    return normalizeReframe(reframe) === 'blur' ? 'utuh' : 'crop';
  }
  function validateInput(o) {
    o = o || {};
    if (!o.hasFile && !/^https?:\/\/\S+$/i.test(String(o.url || '').trim())) {
      return 'Tempel tautan video yang valid atau upload berkas MP4.';
    }
    /* Pilihan manual 15/30/60; saran momen boleh durasi pas di antaranya. */
    var d = Number(o.duration);
    if (!(d >= 5 && d <= 60)) return 'Durasi clip pilih 15, 30, atau 60 detik.';
    if (!(Number(o.start) >= 0)) return 'Detik mulai tidak boleh negatif.';
    return null;
  }
  function formatTime(sec) {
    var s = Math.max(0, Math.round(Number(sec) || 0));
    var m = Math.floor(s / 60), r = s % 60;
    return (m < 10 ? '0' : '') + m + ':' + (r < 10 ? '0' : '') + r;
  }
  function normalizeHashtags(input) {
    var list = Array.isArray(input) ? input : String(input || '').split(/[\s,]+/);
    var seen = {}, out = [];
    list.forEach(function (h) {
      var tag = String(h || '').trim().replace(/^#+/, '').replace(/\s+/g, '');
      if (!tag) return;
      var key = tag.toLowerCase();
      if (seen[key]) return;
      seen[key] = true; out.push('#' + tag);
    });
    return out;
  }
  /* Saran momen dari status job: [{start,duration,score,reasons,hook,hashtags}].
     Dibersihkan + diurutkan skor tertinggi; entri rusak dibuang. */
  function normalizeMoments(list) {
    if (!Array.isArray(list)) return [];
    return list.map(function (m) {
      if (!m || typeof m !== 'object') return null;
      var start = Number(m.start), duration = Number(m.duration);
      if (!(start >= 0) || !(duration > 0)) return null;
      var reasons = Array.isArray(m.reasons) ? m.reasons : (m.reasons ? [m.reasons] : []);
      return {
        start: start,
        duration: duration,
        score: Math.max(0, Math.min(100, Math.round(Number(m.score) || 0))),
        reasons: reasons.map(function (r) { return String(r || '').trim(); }).filter(Boolean),
        hook: String(m.hook || '').trim(),
        hashtags: normalizeHashtags(m.hashtags),
      };
    }).filter(Boolean).sort(function (a, b) { return b.score - a.score; });
  }
  function momentRangeLabel(m) {
    return formatTime(m.start) + '–' + formatTime(m.start + m.duration) +
      ' (' + Math.round(m.duration) + ' detik)';
  }
  /* Teks siap salin: hook title, baris kosong, hashtag sebaris. */
  function hookCopyText(hookTitle, hashtags) {
    var title = String(hookTitle || '').trim();
    var tags = normalizeHashtags(hashtags).join(' ');
    return [title, tags].filter(Boolean).join('\n\n');
  }
  /* Platform tujuan upload: hasil Clipper MP4 9:16 untuk TikTok,
     YouTube Shorts, IG Reels, dan FB Reels — bukan stiker. */
  var PLATFORMS = [
    { key: 'tiktok', name: 'TikTok', maxHashtags: 5 },
    { key: 'shorts', name: 'YouTube Shorts', maxHashtags: 5, ensure: ['#Shorts'] },
    { key: 'reels', name: 'Instagram Reels', maxHashtags: 10 },
    { key: 'facebook', name: 'Facebook Reels', maxHashtags: 3 },
  ];
  function platformByKey(key) {
    for (var i = 0; i < PLATFORMS.length; i++) if (PLATFORMS[i].key === key) return PLATFORMS[i];
    return PLATFORMS[0];
  }
  /* Caption per platform: hook sama, hashtag dipangkas sesuai platform
     (TikTok maks 5, Shorts wajib #Shorts, FB ringkas, IG lebih longgar). */
  function platformCaption(platform, hookTitle, hashtags) {
    var p = platformByKey(platform);
    var tags = normalizeHashtags(hashtags);
    (p.ensure || []).forEach(function (t) {
      if (tags.map(function (x) { return x.toLowerCase(); }).indexOf(t.toLowerCase()) === -1) tags.unshift(t);
    });
    return hookCopyText(hookTitle, tags.slice(0, p.maxHashtags));
  }
  /* Payload render sesuai kontrak API: reframe + removeSilence selalu
     terkirim, mode lama ikut untuk panel yang belum kenal reframe. */
  function buildRenderPayload(o) {
    o = o || {};
    var reframe = normalizeReframe(o.reframe);
    return {
      words: o.words || [],
      style: o.style, mode: legacyMode(reframe), reframe: reframe,
      removeSilence: !!o.removeSilence,
      font: o.font, anim: o.anim,
      start: Number(o.start) || 0, duration: Number(o.duration) || 30,
      hookTitle: String(o.hookTitle || '').trim(),
      hashtags: normalizeHashtags(o.hashtags),
    };
  }
  function wordsToText(words) {
    return (words || []).map(function (w) { return w.w; }).join(' ');
  }
  /* Koreksi pengguna: jumlah kata sama → timestamp lama dipertahankan;
     beda → bagi rata durasi (jujur, sinkron kasar). */
  function applyCorrection(oldWords, text, duration) {
    var ws = String(text || '').trim().split(/\s+/).filter(Boolean);
    if (!ws.length) return [];
    if (oldWords && oldWords.length === ws.length) {
      return ws.map(function (w, i) { return { w: w, start: oldWords[i].start, end: oldWords[i].end }; });
    }
    var step = duration / ws.length;
    return ws.map(function (w, i) {
      return { w: w, start: +(i * step).toFixed(3), end: +((i + 1) * step).toFixed(3) };
    });
  }
  var api = { STYLES: STYLES, FONTS: FONTS, ANIMS: ANIMS, DURATIONS: DURATIONS, REFRAMES: REFRAMES, normalizeReframe: normalizeReframe, legacyMode: legacyMode, validateInput: validateInput, formatTime: formatTime, normalizeHashtags: normalizeHashtags, normalizeMoments: normalizeMoments, momentRangeLabel: momentRangeLabel, hookCopyText: hookCopyText, PLATFORMS: PLATFORMS, platformByKey: platformByKey, platformCaption: platformCaption, buildRenderPayload: buildRenderPayload, wordsToText: wordsToText, applyCorrection: applyCorrection };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.ClipperCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
