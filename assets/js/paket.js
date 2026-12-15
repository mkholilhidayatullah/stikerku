/* ============================================================================
 * STIKERKU.ID — paket.js
 * Paket Stiker Sekali Jadi: unggah banyak foto, tiap foto jadi stiker
 * WebP 512×512 bermetadata nama paket + pembuat, diunduh sebagai satu
 * ZIP berisi stiker + ikon tray 96×96 + README cara pasang.
 * Stiker digambar di perangkat (canvas). Tombol WhatsApp mengunggah
 * stiker jadi ke server untuk diterbitkan ke Saluran publik;
 * .wastickers/ZIP tetap lokal tanpa unggahan.
 * Gratis maks 5 stiker per paket, Premium maks 30 (batas WhatsApp).
 * ========================================================================== */
(function () {
  'use strict';

  var Core = window.PaketCore;
  var items = []; // {file, url, bitmap}
  var mode = 'contain'; // 'contain' (utuh, pad transparan) | 'crop' (penuh)
  var lastZip = null;   // {blob, name, count}
  var lastPack = null;  // {stickers:[{name,data}], tray, packName, publisher}
  var resume = null;    // {pack, sent} — lanjut kirim tanpa duplikat
  var isBusy = false;   // tombol aksi sedang memproses
  var opBusy = false;   // satu operasi utuh (kirim/unduh/bagikan) berjalan
  var API_BASE = 'https://stikerku.pages.dev';
  var CHANNEL_LINK = 'https://whatsapp.com/channel/0029VbEXd3HIyPtKRtCuNe3U';
  // Audio senyap 0,5 dtk: jalur saluran mewajibkan foto disertai audio;
  // stiker paket memang senyap, jadi audionya dibuat tidak berbunyi.
  var SILENT_OGG_B64 = 'T2dnUwACAAAAAAAAAAAYX0wCAAAAAF5K+5QBE09wdXNIZWFkAQE4AYC7AAAAAABPZ2dTAAAAAAAAAAAAABhfTAIBAAAAua8q8AE+T3B1c1RhZ3MNAAAATGF2ZjYyLjEyLjEwMgEAAAAdAAAAZW5jb2Rlcj1MYXZjNjIuMjguMTAyIGxpYm9wdXNPZ2dTAAT4XgAAAAAAABhfTAICAAAA2pfhVBoDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDA/j//vj//vj//vj//vj//vj//vj//vj//vj//vj//vj//vj//vj//vj//vj//vj//vj//vj//vj//vj//vj//vj//vj//vj//vj//vj//g==';

  function $(id) { return document.getElementById(id); }
  function isPremium() {
    return !!(window.StikerPremium && window.StikerPremium.isPremium());
  }
  function toast(type, msg) {
    if (window.StikerUI && window.StikerUI.toast) window.StikerUI.toast(type, msg);
  }
  // fetch dengan batas waktu per permintaan (pola sama channel-send.js).
  function fetchWithTimeout(url, opts, ms) {
    opts = opts || {};
    if (window.AbortController) {
      var ctrl = new AbortController();
      var timer = setTimeout(function () { try { ctrl.abort(); } catch (e) { /* abaikan */ } }, ms);
      opts.signal = ctrl.signal;
      return fetch(url, opts).then(function (r) {
        clearTimeout(timer); return r;
      }, function (err) { clearTimeout(timer); throw err; });
    }
    return Promise.race([
      fetch(url, opts),
      new Promise(function (_res, rej) {
        setTimeout(function () { rej(new Error('timeout')); }, ms);
      })
    ]);
  }

  function renderLimit() {
    var prem = isPremium();
    var max = Core.maxFor(prem);
    $('pk-limit-note').innerHTML = prem
      ? '⭐ <strong>Premium aktif</strong> — paketmu boleh sampai <strong>' + max + ' stiker</strong>, bebas iklan.'
      : 'Gratis: maks <strong>' + Core.FREE_MAX + ' stiker</strong> per paket. ' +
        '<a href="premium.html">Premium</a> membuka sampai <strong>' + Core.PREMIUM_MAX + ' stiker</strong> + bebas iklan ⭐';
    $('pk-count').textContent = items.length + ' / ' + max + ' foto dipilih' +
      (items.length < Core.MIN_STICKERS ? ' (minimal ' + Core.MIN_STICKERS + ' untuk satu paket)' : '');
    ['pk-send-wa', 'pk-wastickers', 'pk-build'].forEach(function (id) {
      var b = $(id); if (b) b.disabled = isBusy || opBusy || items.length < Core.MIN_STICKERS;
    });
    $('pk-result').hidden = items.length < Core.MIN_STICKERS;
  }

  function renderGrid() {
    var grid = $('pk-grid');
    grid.innerHTML = '';
    items.forEach(function (it, i) {
      var cell = document.createElement('div');
      cell.className = 'pk-cell';
      var img = document.createElement('img');
      img.src = it.url;
      img.alt = 'Foto ' + (i + 1);
      var num = document.createElement('span');
      num.className = 'pk-num';
      num.textContent = i + 1;
      var del = document.createElement('button');
      del.type = 'button';
      del.className = 'pk-del';
      del.setAttribute('aria-label', 'Hapus foto ' + (i + 1));
      del.textContent = '✕';
      del.disabled = isBusy || opBusy;
      del.addEventListener('click', function () {
        if (isBusy || opBusy) return; // terkunci selama kirim/proses
        URL.revokeObjectURL(it.url);
        items.splice(i, 1);
        lastZip = null; resume = null;
        $('pk-result').hidden = true;
        renderGrid(); renderLimit();
      });
      cell.appendChild(img); cell.appendChild(num); cell.appendChild(del);
      grid.appendChild(cell);
    });
    $('pk-grid-wrap').hidden = items.length === 0;
  }

  function addFiles(fileList) {
    if (isBusy || opBusy) return; // terkunci selama kirim/proses
    var max = Core.maxFor(isPremium());
    var files = Array.prototype.slice.call(fileList || [])
      .filter(function (f) { return /^image\//.test(f.type); });
    if (!files.length) { toast('error', 'Pilih berkas gambar ya (JPG/PNG/WebP).'); return; }
    var room = max - items.length;
    if (room <= 0) {
      toast('error', isPremium()
        ? 'Paket sudah penuh ' + max + ' stiker (batas WhatsApp).'
        : 'Batas gratis ' + Core.FREE_MAX + ' stiker per paket. Aktifkan Premium untuk sampai ' + Core.PREMIUM_MAX + ' stiker ⭐');
      return;
    }
    if (files.length > room) {
      toast('error', 'Hanya ' + room + ' foto lagi yang muat (maks ' + max + '). Sisanya tidak ditambahkan.' +
        (isPremium() ? '' : ' Premium membuka sampai ' + Core.PREMIUM_MAX + ' stiker ⭐'));
      files = files.slice(0, room);
    }
    files.forEach(function (f) {
      items.push({ file: f, url: URL.createObjectURL(f), bitmap: null });
    });
    lastZip = null; resume = null;
    renderGrid(); renderLimit();
  }

  function loadBitmap(item) {
    if (item.bitmap) return Promise.resolve(item.bitmap);
    var p;
    if (window.createImageBitmap) {
      p = createImageBitmap(item.file, { imageOrientation: 'from-image' })
        .catch(function () { return createImageBitmap(item.file); });
    } else {
      p = new Promise(function (resolve, reject) {
        var img = new Image();
        img.onload = function () { resolve(img); };
        img.onerror = reject;
        img.src = item.url;
      });
    }
    return p.then(function (bmp) { item.bitmap = bmp; return bmp; });
  }

  // Gambar bitmap ke kanvas persegi: contain = utuh + pad transparan,
  // crop = memenuhi bingkai (sisi terpanjang terpotong).
  function drawSquare(bmp, size) {
    var canvas = document.createElement('canvas');
    canvas.width = size; canvas.height = size;
    var ctx = canvas.getContext('2d');
    var w = bmp.width, h = bmp.height;
    var scale = mode === 'crop' ? Math.max(size / w, size / h)
                                : Math.min(size / w, size / h);
    var dw = Math.round(w * scale), dh = Math.round(h * scale);
    ctx.drawImage(bmp, Math.round((size - dw) / 2), Math.round((size - dh) / 2), dw, dh);
    return canvas;
  }

  function canvasBlob(canvas, type, quality) {
    return new Promise(function (resolve) {
      canvas.toBlob(function (b) { resolve(b); }, type, quality);
    });
  }

  // WebP 512×512 dengan tangga kualitas sampai muat batas stiker WA.
  function stickerBytes(bmp, meta) {
    var canvas = drawSquare(bmp, Core.STICKER_SIZE);
    var qualities = [0.82, 0.7, 0.55, 0.4, 0.28, 0.18];
    var step = function (i) {
      return canvasBlob(canvas, 'image/webp', qualities[i]).then(function (blob) {
        if (!blob) throw new Error('Browser tidak mendukung WebP.');
        if (blob.size <= Core.STICKER_MAX_BYTES || i === qualities.length - 1) {
          return blob.arrayBuffer();
        }
        return step(i + 1);
      });
    };
    return step(0).then(function (buf) {
      var bytes = new Uint8Array(buf);
      if (window.StikerCore && window.StikerCore.injectStickerExif) {
        bytes = window.StikerCore.injectStickerExif(bytes, meta);
      }
      return bytes;
    });
  }

  function buildPack() {
    var check = Core.validateCount(items.length, isPremium());
    if (!check.ok) {
      toast('error', check.error === 'too_few'
        ? 'Pilih minimal ' + Core.MIN_STICKERS + ' foto untuk satu paket.'
        : 'Terlalu banyak untuk paketmu. Kurangi fotonya ya.');
      return Promise.reject(new Error('count'));
    }
    var packName = $('pk-name').value.trim() || 'Paket StikerKu';
    var publisher = $('pk-publisher').value.trim() || 'StikerKu.id';
    var meta = { packId: Core.makePackId(), packName: packName, publisher: publisher };
    setBusy(true, '⏳ Membuat ' + items.length + ' stiker…');

    var files = [];
    var chain = Promise.resolve();
    items.forEach(function (item, i) {
      chain = chain.then(function () { return loadBitmap(item); })
        .then(function (bmp) { return stickerBytes(bmp, meta); })
        .then(function (bytes) {
          files.push({ name: Core.stickerFileName(i), data: bytes });
          setBusy(true, '⏳ Membuat stiker ' + (i + 1) + ' / ' + items.length + '…');
        });
    });

    return chain.then(function () {
      return loadBitmap(items[0]).then(function (bmp) {
        var tray = drawSquare(bmp, Core.TRAY_SIZE);
        return canvasBlob(tray, 'image/png');
      });
    }).then(function (trayBlob) {
      return trayBlob.arrayBuffer();
    }).then(function (trayBuf) {
      lastPack = {
        stickers: files.slice(),
        tray: new Uint8Array(trayBuf),
        packName: packName,
        publisher: publisher
      };
      var zipFiles = files.concat([
        { name: 'tray.png', data: lastPack.tray },
        { name: 'contents.json', data: new TextEncoder().encode(
            Core.contentsJson(packName, publisher, files)) },
        { name: 'README.txt', data: new TextEncoder().encode(
            Core.readmeText(packName, publisher, items.length)) }
      ]);
      lastZip = {
        blob: new Blob([Core.buildZip(zipFiles)], { type: 'application/zip' }),
        name: Core.zipFileName(packName),
        count: items.length
      };
      return lastPack;
    }).then(function (pack) {
      setBusy(false);
      return pack;
    }, function (err) {
      setBusy(false);
      if (!err || err.message !== 'count') {
        toast('error', 'Gagal membuat paket: ' + (err && err.message ? err.message : err));
      }
      throw err;
    });
  }

  // Selama kirim/proses: hapus foto, nama paket/pembuat, mode, dan
  // tambah foto terkunci agar isi tidak berubah di tengah jalan.
  function applyInputLocks() {
    var locked = isBusy || opBusy;
    ['pk-name', 'pk-publisher', 'pk-file', 'pk-download'].forEach(function (id) {
      var elx = $(id); if (elx) elx.disabled = locked;
    });
    Array.prototype.forEach.call(
      document.querySelectorAll('input[name="pk-mode"]'),
      function (r) { r.disabled = locked; });
    Array.prototype.forEach.call(
      document.querySelectorAll('.pk-del'),
      function (d) { d.disabled = locked; });
  }
  function setBusy(busy, label) {
    isBusy = busy;
    ['pk-send-wa', 'pk-wastickers', 'pk-build'].forEach(function (id) {
      var b = $(id); if (b) b.disabled = busy || opBusy || items.length < Core.MIN_STICKERS;
    });
    applyInputLocks();
    if (!busy && !opBusy && window.StikerUI && window.StikerUI.clearButtonLoaders) {
      window.StikerUI.clearButtonLoaders();
    }
    if (label) $('pk-status').textContent = label;
    $('pk-status').hidden = !label;
  }
  // Kunci satu operasi utuh: buildPack memanggil setBusy(false) di
  // tengah alur kirim, jadi kunci operasi terpisah menjaga input tetap
  // terkunci sampai seluruh pengiriman selesai.
  function beginOp() {
    if (opBusy) return false;
    opBusy = true;
    applyInputLocks();
    return true;
  }
  function endOp() {
    opBusy = false;
    setBusy(false, $('pk-status').hidden ? '' : $('pk-status').textContent);
  }

  function silentAudioFile() {
    var bin = atob(SILENT_OGG_B64);
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new File([bytes], 'senyap.ogg', { type: 'audio/ogg' });
  }

  function sendOneToChannel(sticker) {
    var settings = { kind: 'photo', plan: 'extra', gainExtra: 1 };
    try {
      if (window.localStorage.getItem('stikerku_premium') === '1') {
        var pc = window.localStorage.getItem('stikerku_premium_code');
        if (pc) settings.premiumCode = pc;
      }
      if (window.StikerApi) { var pf = window.StikerApi.premiumFields(); if (pf.premiumToken) settings.premiumToken = pf.premiumToken; }
    } catch (e) { /* abaikan */ }
    var fd = new FormData();
    fd.append('settings', JSON.stringify(settings));
    fd.append('media', new File([sticker.data], sticker.name, { type: 'image/webp' }));
    fd.append('audio', silentAudioFile());
    return fetchWithTimeout(API_BASE + '/api/channel-jobs', { method: 'POST', body: fd, headers: { 'Idempotency-Key': sticker.idemKey || (sticker.idemKey = window.StikerApi ? window.StikerApi.idempotencyKey() : String(Date.now())) } }, 60000)
      .then(function (r) { return r.json().then(function (j) { return { status: r.status, body: j }; }); })
      .then(function (res) {
        if (!res.body.ok || !res.body.jobId) {
          throw new Error(window.StikerApi ? window.StikerApi.friendlyError(res.body.error, 'Server menjawab ' + res.status) : (res.body.error || ('Server menjawab ' + res.status)));
        }
        return pollJob(res.body.jobId, 0);
      });
  }

  function pollJob(jobId, tries) {
    return fetchWithTimeout(API_BASE + '/api/channel-jobs/' + jobId, {}, 15000)
      .then(function (r) { return r.json(); })
      .then(function (data) {
        if (data.state === 'published') return data;
        if (data.state === 'failed' || data.state === 'expired') {
          var err = new Error(window.StikerApi ? window.StikerApi.friendlyError(data.error, 'Stiker gagal diterbitkan.') : (data.error || 'Stiker gagal diterbitkan.'));
          err.isFinal = true;
          throw err;
        }
        if (tries > 90) throw new Error('Antrean terlalu lama, coba lagi ya.');
        return new Promise(function (res) { setTimeout(res, 2000); })
          .then(function () { return pollJob(jobId, tries + 1); });
      })
      .catch(function (err) {
        // Timeout/jaringan sesaat: ulangi polling, bukan gagalkan paket.
        if ((err && err.isFinal) || tries > 90) throw err;
        return new Promise(function (res) { setTimeout(res, 2000); })
          .then(function () { return pollJob(jobId, tries + 1); });
      });
  }

  // ALUR UTAMA: satu klik -> semua stiker terkirim berurutan ke Saluran
  // WhatsApp StikerKu, pengguna tinggal membuka saluran dan menyimpan
  // tiap stiker ke favorit. Jujur: web tidak bisa memasukkan paket
  // langsung ke daftar stiker WA pengguna.
  function sendPackToWhatsApp() {
    if (!beginOp()) return;
    var packPromise = resume ? Promise.resolve(resume.pack)
      : buildPack().then(function (pack) { resume = { pack: pack, sent: 0 }; return pack; });
    packPromise.then(function (pack) {
      var chain = Promise.resolve();
      pack.stickers.forEach(function (sticker, i) {
        if (i < resume.sent) return; // sudah terbit — jangan duplikat
        chain = chain.then(function () {
          setBusy(true, '📣 Mengirim stiker ' + (i + 1) + ' / ' + pack.stickers.length + ' ke Saluran WhatsApp…');
          return sendOneToChannel(sticker).then(function () { resume.sent++; });
        });
      });
      return chain.then(function () { return resume.sent; });
    }).then(function (sent) {
      resume = null;
      setBusy(false);
      $('pk-status').hidden = false;
      $('pk-status').textContent =
        '🎉 ' + sent + ' stikermu sudah terbit berurutan di Saluran WhatsApp StikerKu! ' +
        'Buka salurannya, ketuk tiap stiker, lalu simpan ke favorit — langsung bisa dipakai di chat.';
      $('pk-open-channel').hidden = false;
      $('pk-open-channel').href = CHANNEL_LINK;
      $('pk-result').hidden = false;
      toast('success', 'Paket terkirim ke Saluran WhatsApp!');
    }).catch(function (err) {
      setBusy(false);
      if (err && err.message !== 'count') {
        $('pk-status').hidden = false;
        $('pk-status').textContent = '😔 ' + err.message +
          ' Stiker yang sudah terbit tetap ada di saluran; ketuk tombolnya lagi untuk melanjutkan sisanya — yang sudah terbit tidak dikirim ulang.';
        $('pk-open-channel').hidden = false;
        $('pk-open-channel').href = CHANNEL_LINK;
      }
    }).then(endOp, endOp);
  }

  // Tombol kedua: berkas .wastickers — buka dengan aplikasi Sticker
  // Maker, ketuk "Add to WhatsApp", paket masuk daftar stiker WA.
  function downloadWastickers() {
    if (!beginOp()) return;
    var shareCancelled = false;
    buildPack().then(function (pack) {
      var files = Core.wastickersFiles(pack.packName, pack.publisher, pack.stickers, pack.tray);
      var blob = new Blob([Core.buildZip(files)], { type: 'application/octet-stream' });
      var name = Core.wastickersFileName(pack.packName);
      var file = new File([blob], name, { type: 'application/octet-stream' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        return navigator.share({ files: [file], title: 'Paket Stiker ' + pack.packName })
          .catch(function (err) {
            // Dibatalkan pengguna (AbortError): JANGAN tetap mengunduh.
            if (err && err.name === 'AbortError') { shareCancelled = true; return; }
            saveBlob(blob, name);
          });
      }
      saveBlob(blob, name);
    }).then(function () {
      if (shareCancelled) return;
      $('pk-status').hidden = false;
      $('pk-status').textContent =
        '📥 Berkas .wastickers siap. Buka berkasnya dengan aplikasi Sticker Maker, ' +
        'lalu ketuk "Add to WhatsApp" — paketmu langsung masuk daftar stiker WhatsApp.';
      $('pk-result').hidden = false;
    }).catch(function () { /* pesan sudah tampil */ })
      .then(endOp, endOp);
  }

  function saveBlob(blob, name) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
  }

  function downloadZip() {
    if (!beginOp()) return;
    buildPack().then(function () {
      if (lastZip) saveBlob(lastZip.blob, lastZip.name);
    }).catch(function () { /* pesan sudah tampil */ })
      .then(endOp, endOp);
  }

  function shareZip() {
    if (!beginOp()) return;
    var ready = lastZip ? Promise.resolve()
      : buildPack().then(function () {});
    ready.then(function () {
      if (!lastZip) return;
      var file = new File([lastZip.blob], lastZip.name, { type: 'application/zip' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        return navigator.share({
          files: [file],
          title: 'Paket Stiker StikerKu',
          text: 'Paket stiker buatanku dari StikerKu.id — ' + lastZip.count + ' stiker siap pasang ke WhatsApp!'
        }).catch(function () { /* dibatalkan/gagal: jangan tetap unduh */ });
      }
      toast('error', 'Browser ini belum bisa berbagi berkas — unduh ZIP-nya saja ya.');
      if (lastZip) saveBlob(lastZip.blob, lastZip.name);
    }).catch(function () { /* pesan sudah tampil */ })
      .then(endOp, endOp);
  }

  document.addEventListener('DOMContentLoaded', function () {
    $('pk-file').addEventListener('change', function (ev) {
      addFiles(ev.target.files);
      ev.target.value = '';
    });
    Array.prototype.forEach.call(document.querySelectorAll('input[name="pk-mode"]'), function (r) {
      r.addEventListener('change', function () {
        if (isBusy || opBusy) { r.checked = (r.value === mode); return; }
        mode = r.value;
        lastZip = null; resume = null;
      });
    });
    ['pk-name', 'pk-publisher'].forEach(function (id) {
      $(id).addEventListener('input', function () { if (isBusy || opBusy) return; resume = null; lastZip = null; });
    });
    $('pk-send-wa').addEventListener('click', sendPackToWhatsApp);
    $('pk-wastickers').addEventListener('click', downloadWastickers);
    $('pk-build').addEventListener('click', downloadZip);
    $('pk-download').addEventListener('click', shareZip);
    document.addEventListener('stikerku:premium-changed', renderLimit);
    renderLimit();
  });
})();
