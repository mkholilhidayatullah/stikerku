/* ============================================================================
 * STIKERKU.ID — paket-core.js
 * Logika murni Paket Stiker Sekali Jadi: batas gratis/Premium, nama berkas,
 * dan pembuat ZIP (metode store, tanpa kompresi — WebP sudah terkompresi).
 * Tidak menyentuh DOM; bisa dipakai di browser (window.PaketCore) maupun
 * diuji di Node (module.exports).
 * ========================================================================== */
(function (global) {
  'use strict';

  var FREE_MAX = 5;      // maks stiker per paket untuk pengguna gratis
  var PREMIUM_MAX = 30;  // maks stiker per paket untuk Premium (batas WA)
  var MIN_STICKERS = 3;  // paket stiker WhatsApp minimal 3 stiker
  var STICKER_SIZE = 512;
  var STICKER_MAX_BYTES = 100000; // batas stiker statis WhatsApp (±100 KB)
  var TRAY_SIZE = 96;             // ikon tray paket stiker WhatsApp

  function maxFor(isPremium) { return isPremium ? PREMIUM_MAX : FREE_MAX; }

  /**
   * validateCount(count, isPremium) -> {ok, error}
   * error: 'too_few' | 'over_free' | 'over_premium' | null
   */
  function validateCount(count, isPremium) {
    var n = Math.floor(+count) || 0;
    if (n < MIN_STICKERS) return { ok: false, error: 'too_few' };
    if (n > maxFor(isPremium)) {
      return { ok: false, error: isPremium ? 'over_premium' : 'over_free' };
    }
    return { ok: true, error: null };
  }

  // Nama berkas aman dari nama paket: huruf kecil, angka, tanda hubung.
  function slugify(name) {
    var s = String(name || '').toLowerCase()
      .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
      .slice(0, 40).replace(/-+$/, '');
    return s || 'paket-stikerku';
  }

  // ID paket unik ala format metadata stiker WA (id.stikerku.web + acak).
  function makePackId(rand) {
    var r = typeof rand === 'function' ? rand : Math.random;
    var hex = '';
    for (var i = 0; i < 16; i++) hex += Math.floor(r() * 16).toString(16);
    return 'id.stikerku.web.' + hex;
  }

  function stickerFileName(index) {
    return 'stiker-' + ('0' + (index + 1)).slice(-2) + '.webp';
  }

  function zipFileName(packName) { return slugify(packName) + '-stikerku.zip'; }

  function readmeText(packName, publisher, count) {
    return [
      'Paket Stiker: ' + (packName || 'Paket StikerKu'),
      'Pembuat: ' + (publisher || 'StikerKu.id'),
      'Isi: ' + count + ' stiker WebP 512x512 + ikon tray (tray.png)',
      '',
      'CARA MEMASANG KE WHATSAPP',
      '1. Ekstrak ZIP ini di HP kamu.',
      '2. Buka aplikasi pembuat stiker (mis. Sticker Maker / Wemoji),',
      '   buat paket baru dengan nama di atas, lalu tambahkan semua',
      '   berkas stiker-*.webp dan jadikan tray.png ikon paketnya.',
      '3. Ketuk "Tambahkan ke WhatsApp" — paket langsung muncul di',
      '   papan stiker WhatsApp kamu.',
      '',
      'Catatan jujur: WhatsApp tidak menerima paket stiker langsung',
      'dari berkas ZIP, jadi langkah aplikasi pembuat stiker di atas',
      'memang diperlukan. Nama paket & pembuat sudah tertanam di',
      'metadata tiap stiker.',
      '',
      'Dibuat dengan StikerKu.id — https://stikerku.pages.dev'
    ].join('\n');
  }

  /* ---------- ZIP (store) ---------- */
  var CRC_TABLE = null;
  function crc32(bytes) {
    if (!CRC_TABLE) {
      CRC_TABLE = [];
      for (var n = 0; n < 256; n++) {
        var c = n;
        for (var k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
        CRC_TABLE[n] = c >>> 0;
      }
    }
    var crc = 0xffffffff;
    for (var i = 0; i < bytes.length; i++) {
      crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function utf8(str) {
    var out = [];
    for (var i = 0; i < str.length; i++) {
      var code = str.charCodeAt(i);
      if (code < 0x80) out.push(code);
      else if (code < 0x800) out.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
      else if (code >= 0xd800 && code <= 0xdbff && i + 1 < str.length) {
        var cp = 0x10000 + ((code - 0xd800) * 0x400) + (str.charCodeAt(i + 1) - 0xdc00);
        out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f),
                 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
        i++;
      } else {
        out.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
      }
    }
    return new Uint8Array(out);
  }

  /**
   * buildZip(files) -> Uint8Array
   * files: [{name: string, data: Uint8Array}] — ZIP metode store (0),
   * tanggal tetap agar hasil deterministik dan bisa diuji.
   */
  function buildZip(files) {
    var chunks = [];
    var central = [];
    var offset = 0;
    // Tanggal DOS tetap: 2026-12-12 00:00:00
    var dosTime = 0;
    var dosDate = ((2026 - 1980) << 9) | (12 << 5) | 12;

    function u16(v) { return [v & 0xff, (v >>> 8) & 0xff]; }
    function u32(v) {
      return [v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff];
    }

    files.forEach(function (f) {
      var nameBytes = utf8(f.name);
      var data = f.data instanceof Uint8Array ? f.data : new Uint8Array(f.data);
      var crc = crc32(data);
      var local = new Uint8Array([].concat(
        u32(0x04034b50), u16(20), u16(0x0800), u16(0), u16(dosTime), u16(dosDate),
        u32(crc), u32(data.length), u32(data.length),
        u16(nameBytes.length), u16(0)));
      chunks.push(local, nameBytes, data);
      central.push(new Uint8Array([].concat(
        u32(0x02014b50), u16(20), u16(20), u16(0x0800), u16(0),
        u16(dosTime), u16(dosDate), u32(crc), u32(data.length), u32(data.length),
        u16(nameBytes.length), u16(0), u16(0), u16(0), u16(0),
        u32(0), u32(offset))), nameBytes);
      offset += local.length + nameBytes.length + data.length;
    });

    var centralSize = central.reduce(function (a, c) { return a + c.length; }, 0);
    var end = new Uint8Array([].concat(
      u32(0x06054b50), u16(0), u16(0), u16(files.length), u16(files.length),
      u32(centralSize), u32(offset), u16(0)));

    var total = offset + centralSize + end.length;
    var out = new Uint8Array(total);
    var pos = 0;
    chunks.concat(central, [end]).forEach(function (c) {
      out.set(c, pos); pos += c.length;
    });
    return out;
  }

  // Berkas .wastickers (format aplikasi Sticker Maker): ZIP berisi
  // title.txt, author.txt, tray.png, dan stiker-*.webp. Dibuka dengan
  // aplikasi stiker -> "Add to WhatsApp" -> paket masuk daftar stiker WA.
  function wastickersFiles(packName, publisher, stickerFiles, trayData) {
    var enc = function (t) {
      return typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(t) : utf8(t);
    };
    return [
      { name: 'title.txt', data: enc(packName || 'Paket StikerKu') },
      { name: 'author.txt', data: enc(publisher || 'StikerKu.id') },
      { name: 'tray.png', data: trayData }
    ].concat(stickerFiles);
  }

  function wastickersFileName(packName) { return slugify(packName) + '.wastickers'; }

  // contents.json ala aplikasi contoh resmi WhatsApp (untuk ZIP cadangan).
  function contentsJson(packName, publisher, stickerFiles) {
    return JSON.stringify({
      android_play_store_link: '',
      ios_app_store_link: '',
      sticker_packs: [{
        identifier: '1',
        name: packName || 'Paket StikerKu',
        publisher: publisher || 'StikerKu.id',
        tray_image_file: 'tray.png',
        publisher_email: '',
        publisher_website: 'https://stikerku.pages.dev',
        privacy_policy_website: 'https://stikerku.pages.dev/pages/privasi.html',
        license_agreement_website: '',
        stickers: stickerFiles.map(function (f) {
          return { image_file: f.name, emojis: ['\u2764\uFE0F'] };
        })
      }]
    }, null, 2);
  }

  var api = {
    FREE_MAX: FREE_MAX,
    PREMIUM_MAX: PREMIUM_MAX,
    MIN_STICKERS: MIN_STICKERS,
    STICKER_SIZE: STICKER_SIZE,
    STICKER_MAX_BYTES: STICKER_MAX_BYTES,
    TRAY_SIZE: TRAY_SIZE,
    maxFor: maxFor,
    validateCount: validateCount,
    slugify: slugify,
    makePackId: makePackId,
    stickerFileName: stickerFileName,
    zipFileName: zipFileName,
    readmeText: readmeText,
    crc32: crc32,
    buildZip: buildZip,
    wastickersFiles: wastickersFiles,
    wastickersFileName: wastickersFileName,
    contentsJson: contentsJson
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.PaketCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
