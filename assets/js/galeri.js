/* ============================================================================
 * STIKERKU.ID — galeri.js
 * Galeri "Stiker Terbaru" + Mesin Stiker Acak.
 * Data dari API: GET /api/gallery → items[{id, kind, animated, publishedAt, url}]
 * Berkas stiker: GET /api/gallery/<id> (image/webp).
 * Stiker bersuara tampil senyap di sini (WebP memang tanpa audio) — versi
 * bersuaranya hidup di Saluran WhatsApp; setiap kartu mengarah ke sana.
 * ========================================================================== */
(function () {
  'use strict';

  var API_BASE = 'https://stikerku.pages.dev';
  var CHANNEL_LINK = 'https://whatsapp.com/channel/0029VbEXd3HIyPtKRtCuNe3U';

  var grid = document.getElementById('galeri-grid');
  var statusEl = document.getElementById('galeri-status');
  var btnAcak = document.getElementById('btn-acak');
  var acakStage = document.getElementById('acak-stage');
  var acakImg = document.getElementById('acak-img');
  var acakCaption = document.getElementById('acak-caption');
  var items = [];

  // Status TIDAK boleh tinggal di dalam grid: render() mengosongkan
  // grid (innerHTML='') dan status ikut terhapus, sehingga pesan galat
  // sesudahnya menulis ke elemen yang sudah lepas dari halaman.
  // Pindahkan keluar grid (juga menyelamatkan HTML lama dari cache).
  if (statusEl && grid && statusEl.parentNode === grid && grid.parentNode) {
    grid.parentNode.insertBefore(statusEl, grid);
  }
  function setStatus(msg) {
    if (!statusEl) return;
    statusEl.hidden = !msg;
    if (msg) statusEl.textContent = msg;
  }
  // URL absolut dipakai apa adanya; hanya path relatif yang ditempel
  // ke API_BASE (dulu URL absolut jadi API_BASE+https://... rusak).
  function itemUrl(it) {
    var u = String((it && it.url) || '');
    if (/^https?:\/\//i.test(u) || u.indexOf('//') === 0) return u;
    return API_BASE + (u.charAt(0) === '/' ? u : '/' + u);
  }
  function validItems(list) {
    if (!Array.isArray(list)) return [];
    return list.filter(function (it) { return !!it && typeof it === 'object' && !!it.url; });
  }

  function kindLabel(kind) {
    if (kind === 'video') return '🎬 Video';
    if (kind === 'text') return '🔤 Teks';
    if (kind === 'link') return '🔗 Tautan';
    if (kind === 'tts') return '🗣️ Suara dari Tulisan';
    if (kind === 'emoji') return '😍 Emoji Mix';
    return '🖼️ Foto';
  }

  function timeLabel(ts) {
    if (!ts) return '';
    var d = new Date(ts);
    try {
      return d.toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    } catch (e) { return d.toLocaleString(); }
  }

  function render() {
    items = validItems(items);
    grid.innerHTML = '';
    if (!items.length) {
      var empty = document.createElement('p');
      empty.className = 'galeri-empty';
      empty.textContent = 'Belum ada stiker yang terbit. Jadilah yang pertama — buat stikermu di Studio!';
      grid.appendChild(empty);
      return;
    }
    items.forEach(function (it, i) {
      var card = document.createElement('a');
      card.className = 'galeri-card';
      card.href = CHANNEL_LINK;
      card.target = '_blank';
      card.rel = 'noopener';
      card.style.animationDelay = Math.min(i * 45, 600) + 'ms';
      card.setAttribute('aria-label', 'Stiker ' + kindLabel(it.kind) + ' — buka saluran untuk menyimpan');
      var img = document.createElement('img');
      img.onerror = function () { card.style.display = 'none'; }; // gambar rusak: sembunyikan kartunya
      img.src = itemUrl(it);
      img.alt = 'Stiker ' + kindLabel(it.kind);
      img.loading = 'lazy';
      var meta = document.createElement('div');
      meta.className = 'galeri-meta';
      var badge = document.createElement('span');
      badge.className = 'galeri-badge';
      badge.textContent = kindLabel(it.kind) + (it.animated ? ' • Animasi' : '');
      var time = document.createElement('span');
      time.className = 'galeri-time';
      time.textContent = timeLabel(it.publishedAt);
      meta.appendChild(badge);
      meta.appendChild(time);
      card.appendChild(img);
      card.appendChild(meta);
      grid.appendChild(card);
    });
  }

  function load() {
    fetch(API_BASE + '/api/gallery')
      .then(function (r) { if (!r.ok) throw new Error('gallery ' + r.status); return r.json(); })
      .then(function (data) {
        items = validItems(data && data.items);
        setStatus('');
        render();
      })
      .catch(function () {
        setStatus('Gagal memuat galeri. Periksa koneksimu lalu segarkan halaman ini.');
      });
  }

  // Mesin Stiker Acak: putar cepat beberapa kandidat (efek slot), berhenti di pilihan akhir.
  var spinning = false;
  if (acakImg) {
    acakImg.onerror = function () {
      if (spinning) return; // kandidat lewat saat berputar: abaikan
      if (acakCaption) acakCaption.textContent = 'Stiker acak gagal dimuat. Coba putar lagi ya.';
    };
  }
  btnAcak.addEventListener('click', function () {
    if (spinning) return;
    if (!items.length) {
      if (window.StikerUI) window.StikerUI.toast('error', 'Galeri masih kosong — belum ada stiker untuk diacak.');
      return;
    }
    spinning = true;
    btnAcak.disabled = true;
    acakStage.hidden = false;
    acakCaption.textContent = 'Mesin sedang mengacak…';
    var finalIdx = Math.floor(Math.random() * items.length);
    var ticks = 0;
    var totalTicks = 14;
    var timer = setInterval(function () {
      var idx = Math.floor(Math.random() * items.length);
      acakImg.src = itemUrl(items[idx]);
      ticks += 1;
      if (ticks >= totalTicks) {
        clearInterval(timer);
        var chosen = items[finalIdx];
        acakImg.src = itemUrl(chosen);
        acakCaption.textContent = 'Pilihan mesin: stiker ' + kindLabel(chosen.kind) + ' • ' + timeLabel(chosen.publishedAt);
        acakStage.classList.remove('acak-pop');
        // Paksa reflow agar animasi pop bisa diputar ulang.
        void acakStage.offsetWidth;
        acakStage.classList.add('acak-pop');
        spinning = false;
        btnAcak.disabled = false;
      }
    }, 70);
  });

  load();
})();
