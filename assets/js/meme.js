/* ============================================================================
 * STIKERKU.ID — meme.js (⭐ Premium)
 * Pembuat meme klasik: foto cover-crop 512×512 + teks atas/bawah putih
 * ber-outline hitam. Semua diproses lokal di canvas browser.
 * ========================================================================== */
(function () {
  'use strict';

  var lockEl = document.getElementById('meme-lock');
  var toolEl = document.getElementById('meme-tool');
  var premium = window.StikerPremium && window.StikerPremium.isPremium();
  if (!premium) {
    if (lockEl) lockEl.hidden = false;
    // Premium akun bisa baru tersinkron sesudah halaman dibuka
    // (perangkat baru): muat ulang sekali agar fitur terbuka.
    document.addEventListener('stikerku:premium-changed', function () {
      if (window.StikerPremium && window.StikerPremium.isPremium()) window.location.reload();
    });
    return;
  }
  if (toolEl) toolEl.hidden = false;

  var canvas = document.getElementById('mm-canvas');
  var ctx = canvas.getContext('2d');
  var fileInput = document.getElementById('mm-file');
  var topInput = document.getElementById('mm-top');
  var bottomInput = document.getElementById('mm-bottom');
  var sizeInput = document.getElementById('mm-size');
  var img = null;

  function placeholder() {
    ctx.fillStyle = '#EFE9FF';
    ctx.fillRect(0, 0, 512, 512);
    ctx.fillStyle = '#7C3AED';
    ctx.font = '700 26px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Pilih foto dulu ya 📷', 256, 246);
    ctx.font = '600 17px "Plus Jakarta Sans", sans-serif';
    ctx.fillStyle = '#5B21B6';
    ctx.fillText('Lalu tulis teks meme-mu di atas', 256, 280);
  }

  function wrapLines(text, maxWidth, startSize) {
    var size = startSize;
    function linesFor(s) {
      ctx.font = '800 ' + s + 'px "Plus Jakarta Sans", sans-serif';
      var words = text.split(/\s+/).filter(Boolean);
      var lines = [];
      var cur = '';
      words.forEach(function (w) {
        var test = cur ? cur + ' ' + w : w;
        if (ctx.measureText(test).width > maxWidth && cur) { lines.push(cur); cur = w; }
        else cur = test;
      });
      if (cur) lines.push(cur);
      return lines;
    }
    var lines = linesFor(size);
    while (lines.length > 3 && size > 20) { size -= 4; lines = linesFor(size); }
    // Kata tunggal yang masih kepanjangan: kecilkan sampai muat.
    ctx.font = '800 ' + size + 'px "Plus Jakarta Sans", sans-serif';
    var tooWide = lines.some(function (l) { return ctx.measureText(l).width > maxWidth; });
    while (tooWide && size > 16) {
      size -= 2;
      ctx.font = '800 ' + size + 'px "Plus Jakarta Sans", sans-serif';
      tooWide = lines.some(function (l) { return ctx.measureText(l).width > maxWidth; });
    }
    return { lines: lines, size: size };
  }

  function drawBlock(text, isTop, baseSize) {
    if (!text) return;
    var r = wrapLines(text.toUpperCase(), 472, baseSize);
    var lineH = r.size * 1.12;
    ctx.font = '800 ' + r.size + 'px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#000';
    ctx.lineWidth = Math.max(4, r.size / 6);
    ctx.fillStyle = '#FFF';
    r.lines.forEach(function (line, i) {
      var y = isTop ? 18 + i * lineH : 512 - 18 - (r.lines.length - i) * lineH + (lineH - r.size) / 2;
      ctx.strokeText(line, 256, y);
      ctx.fillText(line, 256, y);
    });
  }

  function draw() {
    if (!img) { placeholder(); drawBlock(topInput.value, true, +sizeInput.value); drawBlock(bottomInput.value, false, +sizeInput.value); return; }
    var s = Math.max(512 / img.width, 512 / img.height);
    var w = img.width * s, h = img.height * s;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, 512, 512);
    ctx.drawImage(img, (512 - w) / 2, (512 - h) / 2, w, h);
    drawBlock(topInput.value, true, +sizeInput.value);
    drawBlock(bottomInput.value, false, +sizeInput.value);
  }

  fileInput.addEventListener('change', function () {
    var f = fileInput.files && fileInput.files[0];
    if (!f) return;
    var url = URL.createObjectURL(f);
    var im = new Image();
    im.onload = function () { img = im; draw(); };
    im.onerror = function () { window.StikerUI.toast('error', 'Foto tidak bisa dibaca. Coba foto lain ya.'); };
    im.src = url;
  });
  [topInput, bottomInput].forEach(function (el) { el.addEventListener('input', draw); });
  sizeInput.addEventListener('input', draw);

  function download(type) {
    canvas.toBlob(function (blob) {
      if (!blob) { window.StikerUI.toast('error', 'Gagal membuat berkas. Coba lagi ya.'); return; }
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'meme-stikerku.' + (type === 'webp' ? 'webp' : 'png');
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
      window.StikerUI.toast('success', 'Meme tersimpan! Tempel di WhatsApp sebagai stiker.');
    }, type === 'webp' ? 'image/webp' : 'image/png', 0.92);
  }
  document.getElementById('mm-download-webp').addEventListener('click', function () { download('webp'); });
  document.getElementById('mm-download-png').addEventListener('click', function () { download('png'); });

  if (document.fonts && document.fonts.ready) document.fonts.ready.then(draw);
  draw();
})();
