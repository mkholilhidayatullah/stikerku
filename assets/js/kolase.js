/* ============================================================================
 * STIKERKU.ID — kolase.js
 * Kolase Foto: 2–4 foto digabung di canvas 512×512 (grid / sebaris /
 * bertumpuk), tiap sel dipotong cover, garis bingkai berwarna, unduh WebP /
 * PNG. 100% lokal di peramban.
 * ========================================================================== */
(function () {
  'use strict';

  var canvas = document.getElementById('kol-canvas');
  if (!canvas) return;
  var ctx = canvas.getContext('2d');
  var slotsEl = document.getElementById('kol-slots');
  var images = [null, null, null, null];
  var layout = 'grid';
  var gapColor = '#FFFFFF';
  var GAP = 8;

  // Bangun 4 slot unggah
  for (var s = 0; s < 4; s++) {
    (function (idx) {
      var label = document.createElement('label');
      label.className = 'kol-slot';
      label.innerHTML = '<span class="kol-slot-num">' + (idx + 1) + '</span>' +
        '<img alt="" hidden><span class="kol-slot-hint">＋ Foto</span>' +
        '<input type="file" accept="image/*" hidden>';
      var input = label.querySelector('input');
      input.addEventListener('change', function () {
        var f = input.files && input.files[0];
        if (!f) return;
        var thumb = label.querySelector('img');
        var hint = label.querySelector('.kol-slot-hint');
        // Kosongkan slot dulu: foto lama tidak boleh diam-diam tetap
        // dipakai bila foto baru gagal dibaca.
        images[idx] = null;
        thumb.hidden = true;
        thumb.removeAttribute('src');
        hint.textContent = '＋ Foto';
        render();
        var img = new Image();
        img.onload = function () {
          images[idx] = img;
          thumb.src = img.src;
          thumb.hidden = false;
          hint.textContent = 'Ganti';
          render();
        };
        img.onerror = function () {
          images[idx] = null;
          thumb.hidden = true;
          thumb.removeAttribute('src');
          hint.textContent = '＋ Foto';
          input.value = '';
          render();
          if (window.StikerUI) window.StikerUI.toast('error', 'Foto ' + (idx + 1) + ' tidak bisa dibaca. Coba foto lain ya.');
        };
        img.src = URL.createObjectURL(f);
      });
      slotsEl.appendChild(label);
    })(s);
  }

  function drawCover(img, x, y, w, h) {
    var scale = Math.max(w / img.width, h / img.height);
    var dw = img.width * scale, dh = img.height * scale;
    ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  }

  function cellsFor(count) {
    var W = 512, g = GAP;
    if (count <= 1) return [{ x: 0, y: 0, w: W, h: W }];
    if (layout === 'row') {
      var rw = (W - g * (count - 1)) / count;
      var out = [];
      for (var i = 0; i < count; i++) out.push({ x: i * (rw + g), y: 0, w: rw, h: W });
      return out;
    }
    if (layout === 'col') {
      var ch = (W - g * (count - 1)) / count;
      var outc = [];
      for (var j = 0; j < count; j++) outc.push({ x: 0, y: j * (ch + g), w: W, h: ch });
      return outc;
    }
    // grid
    if (count === 2) {
      var hw = (W - g) / 2;
      return [{ x: 0, y: 0, w: hw, h: W }, { x: hw + g, y: 0, w: hw, h: W }];
    }
    var qw = (W - g) / 2, qh = (W - g) / 2;
    var cells = [
      { x: 0, y: 0, w: qw, h: qh },
      { x: qw + g, y: 0, w: qw, h: qh },
      { x: 0, y: qh + g, w: qw, h: qh },
      { x: qw + g, y: qh + g, w: qw, h: qh },
    ];
    if (count === 3) {
      // 3 foto: satu besar di kiri, dua bertumpuk di kanan
      return [
        { x: 0, y: 0, w: qw, h: W },
        { x: qw + g, y: 0, w: qw, h: qh },
        { x: qw + g, y: qh + g, w: qw, h: qh },
      ];
    }
    return cells;
  }

  function render() {
    ctx.fillStyle = gapColor;
    ctx.fillRect(0, 0, 512, 512);
    var chosen = images.filter(Boolean);
    if (!chosen.length) {
      ctx.fillStyle = '#F0E7FF';
      ctx.fillRect(0, 0, 512, 512);
      ctx.fillStyle = '#7C3AED';
      ctx.font = '700 22px "Plus Jakarta Sans", Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Pilih foto pertamamu di atas 👆', 256, 250);
      ctx.font = '400 15px "Plus Jakarta Sans", Arial, sans-serif';
      ctx.fillStyle = '#171638';
      ctx.fillText('Minimal 2 foto untuk kolase.', 256, 278);
      ctx.textAlign = 'left';
      return;
    }
    var cells = cellsFor(chosen.length);
    for (var i = 0; i < chosen.length; i++) {
      var c = cells[i];
      ctx.save();
      ctx.beginPath();
      ctx.rect(c.x, c.y, c.w, c.h);
      ctx.clip();
      drawCover(chosen[i], c.x, c.y, c.w, c.h);
      ctx.restore();
    }
  }

  function download(type) {
    var chosen = images.filter(Boolean);
    if (chosen.length < 2) {
      if (window.StikerUI) window.StikerUI.toast('error', 'Pilih minimal 2 foto dulu ya.');
      return;
    }
    var mime = type === 'webp' ? 'image/webp' : 'image/png';
    canvas.toBlob(function (blob) {
      if (!blob) {
        if (window.StikerUI) window.StikerUI.toast('error', 'Gagal membuat berkas. Coba lagi ya.');
        return;
      }
      var ext = /webp/i.test(blob.type || '') ? 'webp' : 'png';
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'kolase-stikerku.' + ext;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
      if (window.StikerUI) window.StikerUI.toast('success', 'Kolase terunduh!' + (type === 'webp' && ext !== 'webp' ? ' (format PNG, perambanmu belum mendukung WebP)' : ''));
    }, mime, 0.92);
  }

  var layoutBtns = document.querySelectorAll('.kol-layout');
  for (var b = 0; b < layoutBtns.length; b++) {
    layoutBtns[b].addEventListener('click', function () {
      for (var k = 0; k < layoutBtns.length; k++) {
        layoutBtns[k].classList.remove('active');
        layoutBtns[k].setAttribute('aria-checked', 'false');
      }
      this.classList.add('active');
      this.setAttribute('aria-checked', 'true');
      layout = this.getAttribute('data-layout');
      render();
    });
  }
  var colorBtns = document.querySelectorAll('.kol-color');
  for (var c2 = 0; c2 < colorBtns.length; c2++) {
    colorBtns[c2].addEventListener('click', function () {
      for (var k2 = 0; k2 < colorBtns.length; k2++) colorBtns[k2].classList.remove('active');
      this.classList.add('active');
      gapColor = this.getAttribute('data-color');
      render();
    });
  }
  document.getElementById('kol-download-webp').addEventListener('click', function () { download('webp'); });
  document.getElementById('kol-download-png').addEventListener('click', function () { download('png'); });

  render();
})();
