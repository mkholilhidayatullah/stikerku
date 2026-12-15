/* ============================================================================
 * STIKERKU.ID — fakechat.js
 * Fake Chat WhatsApp: render percakapan palsu di canvas 512×512 (kepala chat,
 * gelembung pesan, centang biru, bilah ketik) lalu unduh sebagai stiker WebP
 * atau PNG. 100% lokal di peramban — tidak ada unggahan.
 * ========================================================================== */
(function () {
  'use strict';

  var canvas = document.getElementById('fc-canvas');
  if (!canvas) return;
  var ctx = canvas.getContext('2d');
  var nameEl = document.getElementById('fc-name');
  var statusEl = document.getElementById('fc-status');
  var avatarEl = document.getElementById('fc-avatar');
  var listEl = document.getElementById('fc-messages');
  var addBtn = document.getElementById('fc-add');
  var avatarImg = null;
  var overflowCount = 0;
  // Peringatan pesan tidak muat: elemen dibuat di sini (halaman tidak
  // punya tempatnya), ditaruh tepat sesudah pratinjau canvas.
  var warnEl = document.createElement('p');
  warnEl.className = 'panel-hint';
  warnEl.id = 'fc-overflow-note';
  warnEl.setAttribute('role', 'status');
  warnEl.hidden = true;
  if (canvas.parentNode && canvas.parentNode.parentNode) {
    canvas.parentNode.parentNode.insertBefore(warnEl, canvas.parentNode.nextSibling);
  }

  var FONT = '"Plus Jakarta Sans", "Segoe UI", Arial, sans-serif';

  function addMessageRow(side, text) {
    var row = document.createElement('div');
    row.className = 'fc-row';
    var sel = document.createElement('select');
    sel.className = 'fc-side';
    sel.setAttribute('aria-label', 'Sisi pesan');
    sel.innerHTML = '<option value="left">Dia</option><option value="right">Kamu</option>';
    sel.value = side || 'left';
    var inp = document.createElement('input');
    inp.type = 'text';
    inp.className = 'teks-input-single fc-text';
    inp.maxLength = 90;
    inp.placeholder = 'Tulis pesannya…';
    inp.value = text || '';
    inp.setAttribute('aria-label', 'Isi pesan');
    var del = document.createElement('button');
    del.type = 'button';
    del.className = 'fc-del';
    del.textContent = '✕';
    del.setAttribute('aria-label', 'Hapus pesan');
    del.addEventListener('click', function () { row.remove(); render(); });
    sel.addEventListener('change', render);
    inp.addEventListener('input', render);
    row.appendChild(sel);
    row.appendChild(inp);
    row.appendChild(del);
    listEl.appendChild(row);
  }

  function getMessages() {
    var out = [];
    var rows = listEl.querySelectorAll('.fc-row');
    for (var i = 0; i < rows.length; i++) {
      var t = rows[i].querySelector('.fc-text').value.trim();
      if (t) out.push({ side: rows[i].querySelector('.fc-side').value, text: t });
    }
    return out;
  }

  function wrapText(text, maxWidth, font) {
    ctx.font = font;
    var words = String(text).split(/\s+/).filter(Boolean);
    var lines = [];
    var line = '';
    function pushWord(word) {
      // Kata tunggal lebih lebar dari gelembung dipecah per huruf,
      // jangan dibiarkan meluber keluar gelembung/canvas.
      var chars = Array.from ? Array.from(word) : word.split('');
      var chunk = '';
      for (var ci = 0; ci < chars.length; ci++) {
        if (chunk && ctx.measureText(chunk + chars[ci]).width > maxWidth) {
          lines.push(chunk);
          chunk = chars[ci];
        } else {
          chunk += chars[ci];
        }
      }
      return chunk; // sisa potongan jadi awal baris berikutnya
    }
    for (var i = 0; i < words.length; i++) {
      var test = line ? line + ' ' + words[i] : words[i];
      if (ctx.measureText(test).width <= maxWidth) { line = test; continue; }
      if (line) { lines.push(line); line = ''; }
      line = ctx.measureText(words[i]).width > maxWidth ? pushWord(words[i]) : words[i];
    }
    if (line) lines.push(line);
    return lines;
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function render() {
    var W = 512, H = 512;
    // Latar ruang chat
    ctx.fillStyle = '#ECE5DD';
    ctx.fillRect(0, 0, W, H);

    // Kepala chat
    ctx.fillStyle = '#008069';
    ctx.fillRect(0, 0, W, 58);
    // Panah kembali
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 20px ' + FONT;
    ctx.fillText('‹', 10, 38);
    // Avatar
    var ax = 30, ay = 9, ar = 20;
    ctx.save();
    ctx.beginPath();
    ctx.arc(ax + ar, ay + ar, ar, 0, Math.PI * 2);
    ctx.clip();
    if (avatarImg) {
      var s = Math.min(avatarImg.width, avatarImg.height);
      ctx.drawImage(avatarImg, (avatarImg.width - s) / 2, (avatarImg.height - s) / 2, s, s, ax, ay, ar * 2, ar * 2);
    } else {
      ctx.fillStyle = '#25D366';
      ctx.fillRect(ax, ay, ar * 2, ar * 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 19px ' + FONT;
      var initial = (nameEl.value.trim() || 'B').charAt(0).toUpperCase();
      var iw = ctx.measureText(initial).width;
      ctx.fillText(initial, ax + ar - iw / 2, ay + ar + 7);
    }
    ctx.restore();
    // Nama + status
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 17px ' + FONT;
    ctx.fillText(nameEl.value.trim() || 'Bestie', 84, 27);
    ctx.font = '400 12px ' + FONT;
    ctx.fillStyle = '#D7F0E8';
    ctx.fillText(statusEl.value.trim() || 'online', 84, 46);
    // Ikon kanan (telepon + titik tiga, digambar sederhana)
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '16px ' + FONT;
    ctx.fillText('📞', 448, 37);
    ctx.font = '700 18px ' + FONT;
    ctx.fillText('⋮', 486, 37);

    // Gelembung pesan
    var msgs = getMessages();
    overflowCount = 0;
    var y = 70;
    var maxBubble = 372, padX = 10, padTop = 7, lineH = 19;
    var fontMsg = '400 15px ' + FONT;
    for (var i = 0; i < msgs.length; i++) {
      var m = msgs[i];
      var lines = wrapText(m.text, maxBubble - padX * 2 - 46, fontMsg);
      ctx.font = fontMsg;
      var textW = 0;
      for (var li = 0; li < lines.length; li++) textW = Math.max(textW, ctx.measureText(lines[li]).width);
      var bw = Math.min(maxBubble, Math.ceil(textW) + padX * 2 + 46);
      var bh = padTop * 2 + lines.length * lineH + 2;
      if (y + bh > H - 62) { overflowCount = msgs.length - i; break; } // sisanya tidak muat: diperingatkan di bawah pratinjau
      var bx = m.side === 'right' ? W - 10 - bw : 10;
      ctx.fillStyle = m.side === 'right' ? '#DCF8C6' : '#FFFFFF';
      roundRect(bx, y, bw, bh, 9);
      ctx.fill();
      ctx.fillStyle = '#111111';
      ctx.font = fontMsg;
      for (var lj = 0; lj < lines.length; lj++) {
        ctx.fillText(lines[lj], bx + padX, y + padTop + 13 + lj * lineH);
      }
      // Jam + centang untuk pesan kanan
      ctx.font = '400 10px ' + FONT;
      ctx.fillStyle = '#667781';
      ctx.fillText('12.00', bx + bw - 44, y + bh - 6);
      if (m.side === 'right') {
        ctx.fillStyle = '#53BDEB';
        ctx.font = '700 10px ' + FONT;
        ctx.fillText('✓✓', bx + bw - 26, y + bh - 6);
      }
      y += bh + 8;
    }

    // Beri tahu bila ada pesan yang tidak ikut tergambar, jangan
    // diam-diam hilang dari stiker.
    if (overflowCount > 0) {
      warnEl.textContent = '⚠️ ' + overflowCount + ' pesan terakhir tidak muat di stiker dan tidak ikut terunduh. Pendekkan atau hapus sebagian pesan ya.';
      warnEl.hidden = false;
    } else {
      warnEl.hidden = true;
      warnEl.textContent = '';
    }

    // Bilah ketik bawah
    ctx.fillStyle = '#F0F0F0';
    ctx.fillRect(0, H - 54, W, 54);
    ctx.fillStyle = '#FFFFFF';
    roundRect(10, H - 47, W - 76, 40, 20);
    ctx.fill();
    ctx.fillStyle = '#9E9E9E';
    ctx.font = '400 14px ' + FONT;
    ctx.fillText('Ketik pesan', 26, H - 21);
    ctx.fillStyle = '#00A884';
    ctx.beginPath();
    ctx.arc(W - 32, H - 27, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '15px ' + FONT;
    ctx.fillText('🎤', W - 41, H - 21);
  }

  function download(type) {
    var mime = type === 'webp' ? 'image/webp' : 'image/png';
    canvas.toBlob(function (blob) {
      if (!blob) {
        if (window.StikerUI) window.StikerUI.toast('error', 'Gagal membuat berkas. Coba lagi ya.');
        return;
      }
      var ext = /webp/i.test(blob.type || '') ? 'webp' : 'png';
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'fakechat-stikerku.' + ext;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
      if (window.StikerUI) window.StikerUI.toast('success', 'Fake chat terunduh.' + (type === 'webp' && ext !== 'webp' ? ' (format PNG, perambanmu belum mendukung WebP)' : ' Bagikan ke temanmu!') + (overflowCount > 0 ? ' ⚠️ ' + overflowCount + ' pesan tidak muat tidak ikut.' : ''));
    }, mime, 0.92);
  }

  avatarEl.addEventListener('change', function () {
    var f = avatarEl.files && avatarEl.files[0];
    if (!f) { avatarImg = null; render(); return; }
    // Kosongkan dulu: foto lama tidak boleh diam-diam tetap dipakai
    // bila foto baru gagal dibaca.
    avatarImg = null;
    render();
    var img = new Image();
    img.onload = function () { avatarImg = img; render(); };
    img.onerror = function () {
      avatarImg = null;
      avatarEl.value = '';
      render();
      if (window.StikerUI) window.StikerUI.toast('error', 'Foto profil tidak bisa dibaca. Coba foto lain ya.');
    };
    img.src = URL.createObjectURL(f);
  });
  nameEl.addEventListener('input', render);
  statusEl.addEventListener('input', render);
  addBtn.addEventListener('click', function () { addMessageRow('left', ''); render(); });
  document.getElementById('fc-download-webp').addEventListener('click', function () { download('webp'); });
  document.getElementById('fc-download-png').addEventListener('click', function () { download('png'); });

  addMessageRow('left', 'Bro, kemarin aku mimpi dikejar ayam.');
  addMessageRow('right', 'Terus?');
  addMessageRow('left', 'Aku lari ke warung, malah disuruh bayar utang.');
  addMessageRow('right', 'Itu bukan mimpi, itu pengingat 😭');
  render();
})();
