/* ============================================================================
 * STIKERKU.ID — contoh.js
 * Grid contoh stiker nyata di halaman Contoh Stiker (SEO).
 * Data dari API yang sama dengan galeri: GET /api/gallery.
 * Menampilkan maksimal 12 stiker terbaru; tiap kartu mengarah ke
 * Saluran WhatsApp (tempat menyimpan versi bersuaranya).
 * ========================================================================== */
(function () {
  'use strict';

  var API_BASE = 'https://stikerku.pages.dev';
  var CHANNEL_LINK = 'https://whatsapp.com/channel/0029VbEXd3HIyPtKRtCuNe3U';
  var MAX_ITEMS = 12;

  var grid = document.getElementById('contoh-grid');
  var statusEl = document.getElementById('contoh-status');
  if (!grid) return;

  function setStatus(msg) {
    if (!statusEl) return;
    statusEl.hidden = !msg;
    if (msg) statusEl.textContent = msg;
  }

  function itemUrl(it) {
    var u = String((it && it.url) || '');
    if (/^https?:\/\//i.test(u) || u.indexOf('//') === 0) return u;
    return API_BASE + (u.charAt(0) === '/' ? u : '/' + u);
  }

  function kindLabel(kind) {
    if (kind === 'video') return '🎬 Stiker Video';
    if (kind === 'text') return '🔤 Stiker Teks';
    if (kind === 'link') return '🔗 Stiker Tautan';
    if (kind === 'tts') return '🗣️ Suara dari Tulisan';
    if (kind === 'emoji') return '😍 Emoji Mix';
    return '🖼️ Stiker Foto';
  }

  function render(items) {
    grid.innerHTML = '';
    items.slice(0, MAX_ITEMS).forEach(function (it, i) {
      var a = document.createElement('a');
      a.className = 'galeri-card';
      a.href = CHANNEL_LINK;
      a.target = '_blank';
      a.rel = 'noopener';
      a.style.animationDelay = (i * 0.05) + 's';

      var img = document.createElement('img');
      img.src = itemUrl(it);
      img.alt = 'Contoh ' + kindLabel(it.kind).replace(/^\S+\s/, '').toLowerCase() +
        ' WhatsApp lucu buatan pengguna StikerKu.id';
      img.loading = 'lazy';
      img.decoding = 'async';
      img.width = 512;
      img.height = 512;

      var meta = document.createElement('div');
      meta.className = 'galeri-meta';
      var badge = document.createElement('span');
      badge.className = 'galeri-badge';
      badge.textContent = kindLabel(it.kind);
      var save = document.createElement('span');
      save.className = 'galeri-time';
      save.textContent = 'Simpan di saluran →';
      meta.appendChild(badge);
      meta.appendChild(save);

      a.appendChild(img);
      a.appendChild(meta);
      grid.appendChild(a);
    });
  }

  fetch(API_BASE + '/api/gallery')
    .then(function (r) { return r.json(); })
    .then(function (data) {
      var items = (data && Array.isArray(data.items)) ? data.items.filter(function (it) {
        return !!it && typeof it === 'object' && !!it.url;
      }) : [];
      if (!items.length) {
        setStatus('Contoh stiker sedang dimuat dari saluran — buka Saluran WhatsApp StikerKu.id untuk melihat yang terbaru.');
        return;
      }
      setStatus('');
      render(items);
    })
    .catch(function () {
      setStatus('Contoh stiker belum bisa dimuat. Buka Saluran WhatsApp StikerKu.id untuk melihat stiker terbaru, atau langsung buat stikermu sendiri di Studio.');
    });
})();
