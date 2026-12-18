/* Clipper StikerKu — logika murni (diuji di tests/clipper.test.js). */
(function (root) {
  'use strict';
  /* 13 gaya caption (carousel ala Opus): fg = warna kata aktif di pratinjau. */
  var STYLES = [
    { key: 'karaoke', name: 'Karaoke Kuning', fg: '#E5B800' },
    { key: 'putih', name: 'Putih Tebal', fg: '#ffffff' },
    { key: 'kotak', name: 'Kotak Hitam', fg: '#E5B800', bg: '#111' },
    { key: 'neon', name: 'Neon Hijau', fg: '#00e65c' },
    { key: 'merah', name: 'Merah Viral', fg: '#ff2b2b', bg: '#7a0000' },
    { key: 'biru', name: 'Biru Listrik', fg: '#33ccff' },
    { key: 'ungu', name: 'Ungu StikerKu', fg: '#ff66cc' },
    { key: 'oranye', name: 'Oranye Panas', fg: '#ff7a00' },
    { key: 'pink', name: 'Pink Pop', fg: '#ff66cc', bg: '#5c004d' },
    { key: 'emas', name: 'Emas Mewah', fg: '#ffd700' },
    { key: 'mint', name: 'Mint Segar', fg: '#7dffb0' },
    { key: 'mono', name: 'Mono Editorial', fg: '#111', bg: '#fff' },
    { key: 'api', name: 'Api Menyala', fg: '#ff3d00' },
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
    { key: 'glitch', name: 'Glitch geser' },
    { key: 'wave', name: 'Gelombang miring' },
    { key: 'fade', name: 'Fade lembut' },
    { key: 'ketik', name: 'Ketik / sapu' },
    { key: 'tetap', name: 'Tetap (tanpa animasi)' },
  ];
  var DURATIONS = [15, 30, 60];
  var RATIOS = [
    { key: '9:16', name: '9:16 Vertikal', w: 720, h: 1280 },
    { key: '4:5', name: '4:5 Feed', w: 720, h: 900 },
    { key: '1:1', name: '1:1 Persegi', w: 720, h: 720 },
    { key: '16:9', name: '16:9 Lebar', w: 1280, h: 720 },
  ];
  var LAYOUTS = [
    { key: 'isi', name: 'Isi (crop penuh)' },
    { key: 'wajah', name: 'Ikuti wajah' },
    { key: 'sesuaikan', name: 'Sesuaikan (utuh + blur)' },
    { key: 'terpisah', name: 'Terpisah (2 pembicara)' },
    { key: 'gameplay', name: 'Gameplay (layar + wajah)' },
    { key: 'tiga', name: 'Tiga panel' },
    { key: 'empat', name: 'Empat panel' },
  ];
  var GENRES = [
    ['otomatis', 'Otomatis'], ['tanya-jawab', 'Tanya Jawab'], ['komentar', 'Komentar'],
    ['pemasaran', 'Pemasaran'], ['webinar', 'Webinar'], ['motivasi', 'Pidato Motivasi'],
    ['podcast', 'Podcast'], ['akademik', 'Akademik'], ['listicle', 'Listicle'],
    ['ulasan-produk', 'Ulasan Produk'], ['cara', 'Cara / Tutorial'], ['komedi', 'Komedi'],
    ['olahraga', 'Komentar Olahraga'], ['khotbah', 'Khotbah / Gereja'], ['gaming', 'Streaming Game'],
  ].map(function (g) { return { key: g[0], name: g[1] }; });
  var LANGUAGES = [
    ['id', 'Bahasa Indonesia'], ['en', 'English'], ['auto', 'Otomatis'],
    ['ms', 'Melayu'], ['ar', 'Arab'], ['ja', 'Jepang'], ['ko', 'Korea'],
    ['es', 'Spanyol'], ['pt', 'Portugis'], ['hi', 'Hindi'],
  ].map(function (g) { return { key: g[0], name: g[1] }; });
  var HOOK_STYLES = [
    { key: 'klasik', name: 'Klasik', bg: '#fff', fg: '#111' },
    { key: 'editorial', name: 'Editorial', bg: '#fff', fg: '#111' },
    { key: 'pernyataan', name: 'Pernyataan', bg: '#ff0099', fg: '#fff' },
    { key: 'matahari', name: 'Matahari Terbit', bg: '#ffcc00', fg: '#111' },
    { key: 'neon', name: 'Neon', bg: '#111', fg: '#00ff66' },
    { key: 'tanpa', name: 'Tanpa hook', bg: '#333', fg: '#aaa' },
  ];
  /* Resep bawaan ala Opus: satu ketuk mengisi semua pengaturan. */
  var RECIPES = [
    { key: 'panjang', name: 'Klip video panjang', desc: 'Momen terbaik + caption karaoke + hook klasik',
      set: { genre: 'otomatis', ratio: '9:16', layout: 'wajah', style: 'karaoke', font: 'anton', anim: 'pop', hookStyle: 'klasik', removeSilence: true, audioEnhance: true, emojiAuto: false, colorFix: false, autoZoom: false, fadeFx: true, captions: true } },
    { key: 'gaming', name: 'Klip streaming game', desc: 'Layout gameplay, caption neon glitch',
      set: { genre: 'gaming', ratio: '9:16', layout: 'gameplay', style: 'neon', font: 'archivo', anim: 'glitch', hookStyle: 'neon', removeSilence: false, audioEnhance: false, emojiAuto: true, colorFix: true, autoZoom: false, fadeFx: false, captions: true } },
    { key: 'podcast', name: 'Podcast 2 pembicara', desc: 'Layout terpisah, caption putih bersih',
      set: { genre: 'podcast', ratio: '9:16', layout: 'terpisah', style: 'putih', font: 'montserrat', anim: 'karaoke', hookStyle: 'editorial', removeSilence: true, audioEnhance: true, emojiAuto: false, colorFix: false, autoZoom: false, fadeFx: true, captions: true } },
    { key: 'jualan', name: 'Jualan / ulasan produk', desc: 'Hook pernyataan, caption merah viral + emoji',
      set: { genre: 'ulasan-produk', ratio: '9:16', layout: 'isi', style: 'merah', font: 'poppins', anim: 'bounce', hookStyle: 'pernyataan', removeSilence: true, audioEnhance: true, emojiAuto: true, colorFix: true, autoZoom: true, fadeFx: true, captions: true } },
    { key: 'motivasi', name: 'Motivasi / khotbah', desc: 'Caption emas, hook matahari, zoom pelan',
      set: { genre: 'motivasi', ratio: '9:16', layout: 'sesuaikan', style: 'emas', font: 'jakarta', anim: 'fade', hookStyle: 'matahari', removeSilence: true, audioEnhance: true, emojiAuto: false, colorFix: true, autoZoom: true, fadeFx: true, captions: true } },
    { key: 'keterangan', name: 'Tambahkan keterangan saja', desc: 'Video utuh, caption besar tanpa potong jeda',
      set: { genre: 'otomatis', ratio: '9:16', layout: 'sesuaikan', style: 'kotak', font: 'jakarta', anim: 'tetap', hookStyle: 'tanpa', removeSilence: false, audioEnhance: false, emojiAuto: false, colorFix: false, autoZoom: false, fadeFx: false, captions: true } },
  ];
  function recipeByKey(key) {
    for (var i = 0; i < RECIPES.length; i++) if (RECIPES[i].key === key) return RECIPES[i];
    return RECIPES[0];
  }
  function layoutToReframe(layout) {
    return layout === 'sesuaikan' ? 'blur' : layout === 'wajah' ? 'face' : 'crop';
  }
  /* Ringkasan kredit ala Opus sebelum Buat. */
  function creditSummary(o) {
    o = o || {};
    return (o.premium ? 'Premium' : 'Gratis') + ' · ' + Math.round(o.duration || 0) + ' detik · ' +
      (o.ratio || '9:16') + ' · ' + (o.premium ? 'tanpa watermark' : 'watermark kecil') +
      ' · kuota ' + (o.premium ? '5' : '1') + ' clip/hari';
  }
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
      ratio: o.ratio || '9:16', layout: o.layout || 'isi',
      genre: o.genre || 'otomatis', prompt: String(o.prompt || ''),
      hookStyle: o.hookStyle || 'klasik', hookText: String(o.hookText || ''),
      brandText: String(o.brandText || ''), brandPos: o.brandPos || 'kanan-atas',
      censorWords: String(o.censorWords || ''), vocab: String(o.vocab || ''),
      captions: o.captions !== false, emojiAuto: !!o.emojiAuto,
      audioEnhance: !!o.audioEnhance, autoZoom: !!o.autoZoom,
      colorFix: !!o.colorFix, fadeFx: !!o.fadeFx,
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
  var api = { STYLES: STYLES, FONTS: FONTS, ANIMS: ANIMS, DURATIONS: DURATIONS, REFRAMES: REFRAMES, RATIOS: RATIOS, LAYOUTS: LAYOUTS, GENRES: GENRES, LANGUAGES: LANGUAGES, HOOK_STYLES: HOOK_STYLES, RECIPES: RECIPES, recipeByKey: recipeByKey, layoutToReframe: layoutToReframe, creditSummary: creditSummary, normalizeReframe: normalizeReframe, legacyMode: legacyMode, validateInput: validateInput, formatTime: formatTime, normalizeHashtags: normalizeHashtags, normalizeMoments: normalizeMoments, momentRangeLabel: momentRangeLabel, hookCopyText: hookCopyText, PLATFORMS: PLATFORMS, platformByKey: platformByKey, platformCaption: platformCaption, buildRenderPayload: buildRenderPayload, wordsToText: wordsToText, applyCorrection: applyCorrection };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.ClipperCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
