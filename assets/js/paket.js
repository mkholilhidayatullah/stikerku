/* ============================================================================
 * STIKERKU.ID — paket.js
 * Paket Stiker Sekali Jadi: unggah banyak foto, tiap foto jadi stiker
 * WebP 512×512 bermetadata nama paket + pembuat, diunduh sebagai satu
 * ZIP berisi stiker + ikon tray 96×96 + README cara pasang.
 * 100% diproses di perangkat (canvas) — foto tidak diunggah ke server.
 * Gratis maks 5 stiker per paket, Premium maks 30 (batas WhatsApp).
 * ========================================================================== */
(function () {
  'use strict';

  var Core = window.PaketCore;
  var items = []; // {file, url, bitmap}
  var mode = 'contain'; // 'contain' (utuh, pad transparan) | 'crop' (penuh)
  var lastZip = null;   // {blob, name}

  function $(id) { return document.getElementById(id); }
  function isPremium() {
    return !!(window.StikerPremium && window.StikerPremium.isPremium());
  }
  function toast(type, msg) {
    if (window.StikerUI && window.StikerUI.toast) window.StikerUI.toast(type, msg);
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
    $('pk-build').disabled = items.length < Core.MIN_STICKERS;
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
      del.addEventListener('click', function () {
        URL.revokeObjectURL(it.url);
        items.splice(i, 1);
        lastZip = null;
        $('pk-result').hidden = true;
        renderGrid(); renderLimit();
      });
      cell.appendChild(img); cell.appendChild(num); cell.appendChild(del);
      grid.appendChild(cell);
    });
    $('pk-grid-wrap').hidden = items.length === 0;
  }

  function addFiles(fileList) {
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
    lastZip = null;
    $('pk-result').hidden = true;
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

  function build() {
    var check = Core.validateCount(items.length, isPremium());
    if (!check.ok) {
      toast('error', check.error === 'too_few'
        ? 'Pilih minimal ' + Core.MIN_STICKERS + ' foto untuk satu paket.'
        : 'Terlalu banyak untuk paketmu. Kurangi fotonya ya.');
      return;
    }
    var packName = $('pk-name').value.trim() || 'Paket StikerKu';
    var publisher = $('pk-publisher').value.trim() || 'StikerKu.id';
    var meta = { packId: Core.makePackId(), packName: packName, publisher: publisher };
    var btn = $('pk-build');
    btn.disabled = true;
    btn.textContent = '⏳ Membuat ' + items.length + ' stiker…';

    var files = [];
    var chain = Promise.resolve();
    items.forEach(function (item, i) {
      chain = chain.then(function () { return loadBitmap(item); })
        .then(function (bmp) { return stickerBytes(bmp, meta); })
        .then(function (bytes) {
          files.push({ name: Core.stickerFileName(i), data: bytes });
          btn.textContent = '⏳ Membuat stiker ' + (i + 1) + ' / ' + items.length + '…';
        });
    });

    chain.then(function () {
      return loadBitmap(items[0]).then(function (bmp) {
        var tray = drawSquare(bmp, Core.TRAY_SIZE);
        return canvasBlob(tray, 'image/png');
      });
    }).then(function (trayBlob) {
      return trayBlob.arrayBuffer();
    }).then(function (trayBuf) {
      files.push({ name: 'tray.png', data: new Uint8Array(trayBuf) });
      files.push({
        name: 'README.txt',
        data: new TextEncoder().encode(Core.readmeText(packName, publisher, items.length))
      });
      var zip = Core.buildZip(files);
      lastZip = {
        blob: new Blob([zip], { type: 'application/zip' }),
        name: Core.zipFileName(packName),
        count: items.length
      };
      $('pk-result-text').textContent =
        '🎉 Paket "' + packName + '" jadi: ' + items.length +
        ' stiker WebP 512×512 + ikon tray, nama paket & pembuat sudah tertanam di tiap stiker.';
      $('pk-result').hidden = false;
      $('pk-result').scrollIntoView({ behavior: 'smooth', block: 'center' });
      toast('success', 'Paket stiker jadi! Tinggal unduh ZIP-nya.');
    }).catch(function (err) {
      toast('error', 'Gagal membuat paket: ' + (err && err.message ? err.message : err));
    }).then(function () {
      btn.disabled = items.length < Core.MIN_STICKERS;
      btn.textContent = '📦 Buat Paket Stiker';
    });
  }

  function downloadZip() {
    if (!lastZip) return;
    var a = document.createElement('a');
    a.href = URL.createObjectURL(lastZip.blob);
    a.download = lastZip.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
  }

  function shareZip() {
    if (!lastZip) return;
    var file = new File([lastZip.blob], lastZip.name, { type: 'application/zip' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      navigator.share({
        files: [file],
        title: 'Paket Stiker StikerKu',
        text: 'Paket stiker buatanku dari StikerKu.id — ' + lastZip.count + ' stiker siap pasang ke WhatsApp!'
      }).catch(function () { /* pengguna membatalkan */ });
    } else {
      toast('error', 'Browser ini belum bisa berbagi berkas — unduh ZIP-nya saja ya.');
      downloadZip();
    }
  }

  document.addEventListener('DOMContentLoaded', function () {
    $('pk-file').addEventListener('change', function (ev) {
      addFiles(ev.target.files);
      ev.target.value = '';
    });
    Array.prototype.forEach.call(document.querySelectorAll('input[name="pk-mode"]'), function (r) {
      r.addEventListener('change', function () {
        mode = r.value;
        lastZip = null;
        $('pk-result').hidden = true;
      });
    });
    $('pk-build').addEventListener('click', build);
    $('pk-download').addEventListener('click', downloadZip);
    $('pk-share').addEventListener('click', shareZip);
    document.addEventListener('stikerku:premium-changed', renderLimit);
    renderLimit();
  });
})();
