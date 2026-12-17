/* ============================================================================
 * STIKERKU.ID — site.js
 * Merender header & footer sebagai komponen, menyediakan toast bermaskot
 * dan overlay loading untuk semua halaman.
 * ========================================================================== */
(function () {
  'use strict';

  // Halaman di dalam /pages/ butuh awalan ../ untuk aset & tautan root.
  var inPages = window.location.pathname.indexOf('/pages/') >= 0;
  var base = inPages ? '../' : '';
  var pagePrefix = inPages ? '' : 'pages/';
  var MASCOT = base + 'assets/img/mascot.png?v=20261213';

  function currentPage() {
    // Cloudflare Pages membuang akhiran .html (/pages/studio), GitHub Pages
    // mempertahankannya — cocokkan keduanya.
    var p = window.location.pathname.replace(/\.html$/, '');
    if (/\/studio$/.test(p)) return 'studio';
    if (/\/downloader$/.test(p)) return 'downloader';
    if (/\/galeri$/.test(p)) return 'galeri';
    if (/\/premium$/.test(p)) return 'premium';
    if (/\/profil$/.test(p)) return 'profil';
    if (/\/admin$/.test(p)) return 'admin';
    if (/\/privasi$/.test(p)) return 'privasi';
    if (p === '/' || p === '' || /\/index$/.test(p)) return 'home';
    return ''; // halaman fitur non-nav: tidak ada item aktif
  }

  function navLink(href, key, label) {
    var active = currentPage() === key ? ' class="active"' : '';
    return '<a href="' + href + '"' + active + '><span>' + label + '</span></a>';
  }

  // Profil tersimpan lokal oleh auth.js setelah login Google, supaya
  // avatar pengguna tampil di header SEMUA halaman tanpa memuat Supabase
  // di tiap halaman. Isinya hanya nama/email/foto milik pengguna sendiri.
  function cachedProfile() {
    try {
      var raw = window.localStorage.getItem('stikerku_profile_cache');
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }

  // Status Premium lokal perangkat ini (flag + kedaluwarsa), dibaca
  // langsung — header tidak boleh hanya percaya cache profil, karena
  // cache bisa basi (aktivasi kode perangkat tidak menulisnya) atau
  // belum ada (belum login), dan bintang Premium jadi hilang padahal
  // Premium-nya aktif.
  var premiumCleaning = false;
  function cleanPremiumCache() {
    try {
      var raw = window.localStorage.getItem('stikerku_profile_cache');
      if (raw) {
        var cache = JSON.parse(raw);
        if (cache.premium) {
          cache.premium = false;
          window.localStorage.setItem('stikerku_profile_cache', JSON.stringify(cache));
        }
      }
    } catch (e) { /* abaikan */ }
  }
  function emitPremiumChanged() {
    try {
      document.dispatchEvent(new CustomEvent('stikerku:premium-changed',
        { detail: { premium: localPremium() } }));
    } catch (e) { /* abaikan */ }
  }
  function localPremium() {
    try {
      if (window.localStorage.getItem('stikerku_premium') !== '1') return false;
      var exp = window.localStorage.getItem('stikerku_premium_expires');
      if (!exp) return true; // premium perangkat lama tanpa tanggal
      var expMs = Date.parse(exp);
      if (isFinite(expMs) && expMs >= Date.now()) return true;
      // Kedaluwarsa ATAU tanggal rusak (NaN): bukan premium selamanya.
      // Bersihkan flag + cache bintang, lalu kabari pendengar (async
      // agar tidak rekursi saat dipanggil dari renderHeader).
      if (!premiumCleaning) {
        premiumCleaning = true;
        try {
          window.localStorage.removeItem('stikerku_premium');
          window.localStorage.removeItem('stikerku_premium_expires');
          window.localStorage.removeItem('stikerku_premium_source');
          window.localStorage.removeItem('stikerku_premium_code');
        } catch (e2) { /* abaikan */ }
        cleanPremiumCache();
        setTimeout(function () { premiumCleaning = false; emitPremiumChanged(); }, 0);
      }
      return false;
    } catch (e) { return false; }
  }

  function profileChipHtml() {
    var p = cachedProfile();
    var prem = localPremium();
    if (!prem && p && p.premium) cleanPremiumCache(); // bintang basi dibersihkan
    var href = base + pagePrefix + 'profil.html';
    if (p && (p.name || p.email)) {
      var label = p.name || p.email;
      var avatar = p.avatar
        ? '<img class="profile-chip-avatar" src="' + p.avatar.replace(/"/g, '&quot;') + '" alt="" referrerpolicy="no-referrer">'
        : '<span class="profile-chip-avatar profile-chip-fallback" aria-hidden="true">👤</span>';
      return '<a class="profile-chip" id="profile-chip" href="' + href + '" aria-label="Profil saya: ' +
        String(label).replace(/"/g, '&quot;') + '">' + avatar +
        '<span class="profile-chip-label"></span>' +
        (prem ? '<span class="profile-chip-star" title="Premium aktif">⭐</span>' : '') +
        '</a>';
    }
    return '<a class="profile-chip" id="profile-chip" href="' + href + '" aria-label="' +
      (prem ? 'Profil dan login Google — Premium aktif di perangkat ini' : 'Profil dan login Google') + '">' +
      '<span class="profile-chip-avatar profile-chip-fallback" aria-hidden="true">👤</span>' +
      '<span class="profile-chip-label">Masuk</span>' +
      (prem ? '<span class="profile-chip-star" title="Premium aktif">⭐</span>' : '') + '</a>';
  }

  // Mode terang/gelap: pilihan tersimpan, awal mengikuti HP pengguna.
  function currentTheme() {
    return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
  }
  function applyTheme(theme, save) {
    document.documentElement.setAttribute('data-theme', theme);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#14102B' : '#7C3AED');
    var btn = document.getElementById('theme-toggle');
    if (btn) {
      var dark = theme === 'dark';
      btn.setAttribute('aria-pressed', dark ? 'true' : 'false');
      btn.setAttribute('aria-label', dark ? 'Mode gelap aktif, ketuk untuk mode terang' : 'Mode terang aktif, ketuk untuk mode gelap');
      btn.title = dark ? 'Mode terang' : 'Mode gelap';
    }
    if (save) { try { window.localStorage.setItem('stikerku_theme', theme); } catch (e) {} }
  }
  function themeToggleHtml() {
    return '<button type="button" class="theme-toggle" id="theme-toggle" aria-pressed="false" aria-label="Mode terang aktif, ketuk untuk mode gelap" title="Mode gelap">' +
      '<span class="tt-stars" aria-hidden="true"></span><span class="tt-clouds" aria-hidden="true"></span><span class="tt-knob" aria-hidden="true"></span></button>';
  }

  function renderHeader() {
    var el = document.getElementById('site-header');
    if (!el) return;
    el.innerHTML =
      '<header class="site-header">' +
        '<div class="header-inner">' +
          '<a class="brand" href="' + base + 'index.html" aria-label="StikerKu.id — Beranda">' +
            '<span class="brand-mascot"><img src="' + MASCOT + '" alt="Maskot StikerKu"></span>' +
            '<span class="brand-name">STIKERKU<span class="brand-dot">.ID</span></span>' +
          '</a>' +
          themeToggleHtml() +
          profileChipHtml() +
        '</div>' +
      '</header>';
    // Nama diisi lewat textContent (bukan innerHTML) agar aman.
    applyTheme(currentTheme(), false);
    var toggle = el.querySelector('#theme-toggle');
    if (toggle) toggle.addEventListener('click', function () {
      applyTheme(currentTheme() === 'dark' ? 'light' : 'dark', true);
    });
    var p = cachedProfile();
    var labelEl = el.querySelector('.profile-chip-label');
    if (p && labelEl && (p.name || p.email)) {
      labelEl.textContent = String(p.name || p.email).split(' ')[0];
    }
  }

  // Navigasi utama kini di BAWAH (bar tetap ala aplikasi) agar tidak
  // tertutup iklan yang muncul di bagian atas halaman.
  function renderBottomNav() {
    if (document.getElementById('bottom-nav')) return;
    var nav = document.createElement('nav');
    nav.id = 'bottom-nav';
    nav.className = 'bottom-nav';
    nav.setAttribute('aria-label', 'Navigasi utama');
    nav.innerHTML =
      navLink(base + 'index.html', 'home', 'Beranda') +
      navLink(base + pagePrefix + 'studio.html', 'studio', 'Studio') +
      navLink(base + pagePrefix + 'downloader.html', 'downloader', 'Downloader') +
      navLink(base + pagePrefix + 'galeri.html', 'galeri', 'Galeri') +
      navLink(base + pagePrefix + 'premium.html', 'premium', 'Premium');
    document.body.appendChild(nav);
    initGlassNav(nav);
  }

  /* ---------- Tema kaca: gelembung lensa geser di navigasi bawah ----------
   * Tekan & geser kapsul: gelembung kaca mengikuti jari dengan gerak
   * pegas (sedikit tertinggal), label di bawahnya membesar seperti
   * kaca pembesar; lepas = gelembung mengunci ke tab tujuan lalu
   * pindah halaman. Ketuk biasa tetap tautan biasa. */
  function initGlassNav(nav) {
    var links = Array.prototype.slice.call(nav.querySelectorAll('a'));
    if (!links.length) return;
    var bubble = document.createElement('span');
    bubble.className = 'nav-bubble';
    bubble.setAttribute('aria-hidden', 'true');
    nav.insertBefore(bubble, nav.firstChild);
    nav.classList.add('glass-ready');
    // HP lemah: blur dikecilkan agar gulir tetap mulus.
    try {
      if ((navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 2) ||
          (navigator.deviceMemory && navigator.deviceMemory <= 2)) {
        nav.classList.add('glass-lite');
      }
    } catch (e) { /* abaikan */ }

    var geo = [];
    function measure() {
      geo = links.map(function (l) {
        return { link: l, center: l.offsetLeft + l.offsetWidth / 2, width: l.offsetWidth };
      });
    }
    function centerOf(link) {
      for (var i = 0; i < geo.length; i++) if (geo[i].link === link) return geo[i].center;
      return link.offsetLeft + link.offsetWidth / 2;
    }
    function placeAt(centerX, width) {
      bubble.style.width = width + 'px';
      bubble.style.transform = 'translateX(' + (centerX - width / 2) + 'px)';
    }
    function snapTo(link) {
      placeAt(centerOf(link), link.offsetWidth);
      bubble.classList.add('show');
    }
    function activeLink() {
      return nav.querySelector('a.active') || null;
    }
    function rest() {
      measure();
      var a = activeLink();
      if (a) snapTo(a); else bubble.classList.remove('show');
      links.forEach(function (l) {
        l.classList.remove('lens-target');
        var s = l.querySelector('span');
        if (s) s.style.transform = '';
      });
    }
    // Posisi awal sesudah layout; ulangi saat ukuran berubah.
    rest();
    requestAnimationFrame(rest);
    window.addEventListener('load', rest);
    setTimeout(rest, 400);
    window.addEventListener('resize', function () {
      if (!nav.classList.contains('dragging')) rest();
    });
    links.forEach(function (l) {
      l.addEventListener('focus', function () { snapTo(l); });
    });

    if (reduceMotion || !window.PointerEvent) return;

    var pointerId = null, startX = 0, dragging = false;
    var targetX = 0, currentX = 0, rafId = null, suppressClickUntil = 0;

    function nearestGeo(x) {
      var best = geo[0], bestD = Infinity;
      for (var i = 0; i < geo.length; i++) {
        var d = Math.abs(geo[i].center - x);
        if (d < bestD) { bestD = d; best = geo[i]; }
      }
      return best;
    }
    function nearestLink(x) { return nearestGeo(x).link; }
    var lastNear = null, lastBubbleW = 0;
    function magnify(x) {
      var near = nearestGeo(x);
      for (var i = 0; i < geo.length; i++) {
        var d = geo[i].center - x;
        var s = geo[i].link.querySelector('span');
        if (s) {
          var mag = Math.abs(d) > 150 ? 1 : 1 + 0.5 * Math.exp(-(d * d) / 5408);
          s.style.transform = mag === 1 ? '' : 'scale(' + mag.toFixed(3) + ')';
        }
      }
      if (near.link !== lastNear) {
        if (lastNear) lastNear.classList.remove('lens-target');
        near.link.classList.add('lens-target');
        lastNear = near.link;
      }
      return near;
    }
    function springStep() {
      // Pegas sederhana: gelembung mengejar jari, sedikit tertinggal.
      currentX += (targetX - currentX) * 0.32;
      var near = magnify(currentX);
      var w = near.width * 1.06;
      if (Math.abs(w - lastBubbleW) > 1) { bubble.style.width = w + 'px'; lastBubbleW = w; }
      bubble.style.transform = 'translateX(' + (currentX - w / 2) + 'px)';
      if (dragging || Math.abs(targetX - currentX) > 0.4) {
        rafId = requestAnimationFrame(springStep);
      } else { rafId = null; }
    }
    function navX(clientX) {
      var r = nav.getBoundingClientRect();
      var x = clientX - r.left;
      var min = geo[0].center;
      var max = geo[geo.length - 1].center;
      return Math.max(min, Math.min(max, x));
    }

    nav.addEventListener('pointerdown', function (e) {
      if (pointerId !== null) return;
      pointerId = e.pointerId;
      startX = e.clientX;
      dragging = false;
    });
    nav.addEventListener('pointermove', function (e) {
      if (e.pointerId !== pointerId) return;
      if (!dragging && Math.abs(e.clientX - startX) < 9) return;
      if (!dragging) {
        dragging = true;
        measure();
        nav.classList.add('dragging');
        bubble.classList.add('show');
        currentX = navX(e.clientX);
        targetX = currentX; lastNear = null; lastBubbleW = 0;
        try { nav.setPointerCapture(pointerId); } catch (err) { /* abaikan */ }
      }
      targetX = navX(e.clientX);
      if (!rafId) rafId = requestAnimationFrame(springStep);
      e.preventDefault();
    });
    function endDrag(e, cancelled) {
      if (e.pointerId !== pointerId) return;
      pointerId = null;
      if (!dragging) return;
      dragging = false;
      suppressClickUntil = Date.now() + 450;
      nav.classList.remove('dragging');
      var dest = nearestLink(navX(e.clientX));
      snapTo(dest);
      links.forEach(function (l) {
        l.classList.remove('lens-target');
        var s = l.querySelector('span');
        if (s) s.style.transform = '';
      });
      if (cancelled) { setTimeout(rest, 480); return; }
      var destPath = new URL(dest.href, window.location.href).pathname;
      if (destPath === window.location.pathname) { setTimeout(rest, 480); return; }
      document.body.classList.add('page-leaving');
      setTimeout(function () { window.location.href = dest.href; }, 300);
    }
    nav.addEventListener('pointerup', function (e) { endDrag(e, false); });
    nav.addEventListener('pointercancel', function (e) { endDrag(e, true); });
    // Klik sisa sesudah geser tidak boleh ikut menavigasi.
    nav.addEventListener('click', function (e) {
      if (Date.now() < suppressClickUntil) {
        e.preventDefault();
        e.stopPropagation();
      }
    }, true);
  }

  function renderFooter() {
    var el = document.getElementById('site-footer');
    if (!el) return;
    el.innerHTML =
      '<footer class="site-footer">' +
        '<div class="footer-inner">' +
          '<div class="footer-brand">' +
            '<img class="footer-mascot" src="' + MASCOT + '" alt="">' +
            '<div>' +
              '<p class="footer-name">STIKERKU.ID</p>' +
              '<p class="footer-tag">Studio stiker bersuara &amp; downloader seru, langsung dari browser HP kamu.</p>' +
            '</div>' +
          '</div>' +
          '<nav class="footer-nav" aria-label="Navigasi footer">' +
            '<a href="' + base + pagePrefix + 'studio.html">Audio Sticker Studio</a>' +
            '<a href="' + base + pagePrefix + 'downloader.html">Downloader</a>' +
            '<a href="' + base + pagePrefix + 'teks.html">Stiker Teks</a>' +
            '<a href="' + base + pagePrefix + 'doodle.html">Doodle Pop 3D</a>' +
            '<a href="' + base + pagePrefix + 'paket.html">Paket Stiker Sekali Jadi</a>' +
            '<a href="' + base + pagePrefix + 'umkm.html">Template Promosi UMKM</a>' +
            '<a href="' + base + pagePrefix + 'meme.html">Pembuat Meme ⭐</a>' +
            '<a href="' + base + pagePrefix + 'tts.html">Stiker Suara dari Tulisan ⭐</a>' +
            '<a href="' + base + pagePrefix + 'hapusbg.html">Hapus Latar ⭐</a>' +
            '<a href="' + base + pagePrefix + 'emojimix.html">Emoji Mix ⭐</a>' +
            '<a href="' + base + pagePrefix + 'galeri.html">Galeri Stiker</a>' +
            '<a href="' + base + pagePrefix + 'contoh-stiker.html">Contoh Stiker</a>' +
            '<a href="' + base + pagePrefix + 'fakechat.html">Fake Chat WA</a>' +
            '<a href="' + base + pagePrefix + 'kolase.html">Kolase Foto</a>' +
            '<a href="' + base + pagePrefix + 'poster-lagu.html">Poster Lagu</a>' +
            '<a href="' + base + pagePrefix + 'ramalan.html">Ramalan Harian</a>' +
            '<a href="' + base + pagePrefix + 'premium.html">Premium</a>' +
            '<a href="' + base + pagePrefix + 'profil.html">Profil Saya</a>' +
            '<a href="' + base + pagePrefix + 'privasi.html">Privasi</a>' +
          '</nav>' +
          '<p class="footer-credit">Dibuat dengan ♥ di Indonesia · by: Kholil S.Kom</p>' +
        '</div>' +
      '</footer>';
  }

  /* ---------- Toast bermaskot (berhasil / gagal / info) ---------- */
  function ensureToastStack() {
    var stack = document.getElementById('toast-stack');
    if (!stack) {
      stack = document.createElement('div');
      stack.id = 'toast-stack';
      stack.className = 'toast-stack';
      stack.setAttribute('aria-live', 'polite');
      document.body.appendChild(stack);
    }
    return stack;
  }

  function toast(type, message, ms) {
    var stack = ensureToastStack();
    var item = document.createElement('div');
    item.className = 'toast toast-' + type;
    var hop = type === 'success' ? ' mascot-hop' : '';
    item.innerHTML =
      '<img class="toast-mascot' + hop + '" src="' + MASCOT + '" alt="">' +
      '<p></p>';
    item.querySelector('p').textContent = message;
    stack.appendChild(item);
    // Picu animasi masuk
    requestAnimationFrame(function () { item.classList.add('show'); });
    setTimeout(function () {
      item.classList.remove('show');
      setTimeout(function () { item.remove(); }, 350);
    }, ms || 4200);
  }

  /* ---------- Overlay loading bermaskot + persentase ----------
   * Persen terukur (setLoadingProgress / teks berakhiran "NN%") dipakai
   * apa adanya; bila tidak terukur, estimasi halus naik melambat dan
   * berhenti di 92% — tidak pernah 100% sebelum hideLoading(). */
  var loadPct = 0, loadTimer = null, loadMeasuredAt = 0, loadToken = 0;
  function renderLoadPct() {
    var ov = document.getElementById('loading-overlay');
    if (!ov) return;
    var shown = Math.round(loadPct);
    var el = ov.querySelector('.loading-percent');
    if (el) el.textContent = shown + '%';
    var fill = ov.querySelector('.loading-bar-fill');
    if (fill) fill.style.width = shown + '%';
  }
  function tickLoadPct() {
    // Estimasi hanya jalan bila persen terukur sudah lama tidak masuk.
    if (Date.now() - loadMeasuredAt > 900 && loadPct < 92) {
      loadPct += Math.max(0.15, (92 - loadPct) * 0.035);
      if (loadPct > 92) loadPct = 92;
      renderLoadPct();
    }
  }
  function ensureOverlay() {
    var ov = document.getElementById('loading-overlay');
    if (!ov) {
      ov = document.createElement('div');
      ov.id = 'loading-overlay';
      ov.className = 'loading-overlay';
      ov.innerHTML =
        '<div class="loading-card">' +
          '<img class="loading-mascot" src="' + MASCOT + '" alt="Memuat">' +
          '<p class="loading-text">Memproses…</p>' +
          '<div class="loader-infinity" role="status" aria-label="Memuat"></div>' +
          '<p class="loading-percent" aria-live="polite">0%</p>' +
          '<div class="loading-bar"><div class="loading-bar-fill"></div></div>' +
        '</div>';
      document.body.appendChild(ov);
    }
    return ov;
  }

  function showLoading(text) {
    loadToken++; // batalkan hideLoading tertunda dari proses sebelumnya
    var ov = ensureOverlay();
    if (text) ov.querySelector('.loading-text').textContent = text;
    if (!ov.classList.contains('show')) {
      loadPct = 0; loadMeasuredAt = 0; renderLoadPct();
    }
    ov.classList.add('show');
    if (!loadTimer) loadTimer = setInterval(tickLoadPct, 140);
  }
  function setLoadingProgress(pct) {
    if (typeof pct !== 'number' || !isFinite(pct)) return;
    loadMeasuredAt = Date.now();
    // Terukur boleh naik cepat, tapi jangan mundur dan jangan 100
    // sebelum proses benar-benar selesai (hideLoading).
    loadPct = Math.max(loadPct, Math.min(99, pct));
    renderLoadPct();
  }
  function setLoadingText(text) {
    var ov = document.getElementById('loading-overlay');
    if (!ov) return;
    var m = /(\d{1,3})\s*%\s*$/.exec(text || '');
    if (m) setLoadingProgress(parseInt(m[1], 10));
    ov.querySelector('.loading-text').textContent = text;
  }
  function hideLoading() {
    var ov = document.getElementById('loading-overlay');
    if (loadTimer) { clearInterval(loadTimer); loadTimer = null; }
    if (ov && ov.classList.contains('show')) {
      loadPct = 100; renderLoadPct();
      var myToken = ++loadToken;
      setTimeout(function () {
        // Race: showLoading baru sesudah hide ini tidak boleh ikut
        // disembunyikan oleh timeout lama.
        if (myToken !== loadToken) return;
        ov.classList.remove('show'); loadPct = 0;
      }, 220);
    } else if (ov) ov.classList.remove('show');
  }


  /* Loader infinity otomatis di tombol yang sedang memproses:
     tombol yang baru diklik lalu menjadi disabled (proses menunggu)
     diberi loader kecil di dalamnya. Loader HARUS lepas saat proses
     selesai — termasuk bila tombol berakhir tetap nonaktif (mis.
     kuota ekspor habis): jalur selesai memanggil
     StikerUI.clearButtonLoaders(), dan sebagai pengaman loader juga
     lepas sendiri sesudah batas maksimum / bila isi tombol diganti. */
  var clearButtonLoaders = (function () {
    var lastClick = new WeakMap();
    var MAX_LOADER_MS = 5 * 60 * 1000;
    document.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('button');
      if (b) lastClick.set(b, Date.now());
    }, true);
    function removeLoader(btn, showDone) {
      if (btn._pctTimer) { clearInterval(btn._pctTimer); btn._pctTimer = null; }
      var has = btn.querySelector(':scope > .loader-infinity.auto');
      var pc = btn.querySelector(':scope > .loader-percent.auto');
      btn.classList.remove('is-busy');
      if (!has && !pc) return;
      if (showDone && pc) pc.textContent = '100%';
      var drop = function () {
        if (has && has.parentNode === btn) has.remove();
        if (pc && pc.parentNode === btn) pc.remove();
      };
      if (showDone) setTimeout(drop, 180); else drop();
    }
    function sync(btn) {
      var has = btn.querySelector(':scope > .loader-infinity.auto');
      var busy = btn.disabled && !btn.querySelector(':scope > .loader-infinity:not(.auto)') &&
        (Date.now() - (lastClick.get(btn) || 0) < 2000);
      if (busy && !has) {
        var sp = document.createElement('span');
        sp.className = 'loader-infinity auto';
        sp.setAttribute('role', 'status');
        sp.setAttribute('aria-label', 'Memproses');
        btn.insertBefore(sp, btn.firstChild);
        var pc = document.createElement('span');
        pc.className = 'loader-percent auto';
        pc.textContent = '0%';
        btn.insertBefore(pc, sp.nextSibling);
        btn.classList.add('is-busy');
        btn._loaderStartedAt = Date.now();
        // Estimasi halus: naik melambat, mentok 92% sampai proses selesai.
        var pct = 0;
        btn._pctTimer = setInterval(function () {
          // Tombol aktif lagi ATAU loader kelamaan (proses selesai tapi
          // tombol berakhir nonaktif tanpa kabar): lepas loader-nya.
          if (!btn.disabled || Date.now() - (btn._loaderStartedAt || 0) > MAX_LOADER_MS) {
            removeLoader(btn, !btn.disabled);
            return;
          }
          pct += Math.max(0.4, (92 - pct) * 0.045);
          if (pct > 92) pct = 92;
          pc.textContent = Math.round(pct) + '%';
        }, 160);
      } else if (!btn.disabled && has) {
        removeLoader(btn, true);
      } else if (btn.disabled && has &&
                 Date.now() - (btn._loaderStartedAt || 0) > MAX_LOADER_MS) {
        removeLoader(btn, false);
      }
    }
    new MutationObserver(function (muts) {
      muts.forEach(function (m) {
        var t = m.target;
        if (m.type === 'attributes' && t.tagName === 'BUTTON') sync(t);
        // Isi tombol diganti proses (textContent/innerHTML): loader
        // otomatis ikut terhapus — bersihkan timer & kelas sibuknya.
        if (m.type === 'childList' && t.tagName === 'BUTTON' &&
            t.classList.contains('is-busy') &&
            !t.querySelector(':scope > .loader-infinity.auto')) {
          removeLoader(t, false);
        }
      });
    }).observe(document.documentElement, {
      attributes: true, attributeFilter: ['disabled'], subtree: true,
      childList: true
    });
    // Dipanggil jalur proses saat selesai, apa pun keadaan akhir tombol.
    return function (root) {
      var scope = root || document;
      Array.prototype.forEach.call(
        scope.querySelectorAll('button.is-busy'),
        function (btn) { removeLoader(btn, false); });
    };
  })();

  window.StikerUI = {
    toast: toast,
    showLoading: showLoading,
    setLoadingText: setLoadingText,
    setLoadingProgress: setLoadingProgress,
    hideLoading: hideLoading,
    clearButtonLoaders: clearButtonLoaders,
    mascotUrl: MASCOT,
    isPremium: localPremium,
    refreshProfileChip: renderHeader
  };

  /* ---------- Transisi antar halaman ----------
   * Klik tautan internal: halaman lama memudar keluar sebentar, lalu
   * pindah. Halaman baru masuk dengan animasi bertingkat (CSS page-in).
   * Tautan unduhan, eksternal, dan jangkar tidak disentuh. */
  var reduceMotion = window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  document.addEventListener('click', function (e) {
    if (reduceMotion) return;
    if (e.defaultPrevented || e.button !== 0) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (!a) return;
    if (a.hasAttribute('download')) return;
    if (a.target && a.target !== '_self') return;
    var href = a.getAttribute('href') || '';
    if (!href || href.charAt(0) === '#') return;
    if (/^(blob:|data:|mailto:|tel:|javascript:)/i.test(href)) return;
    var url;
    try { url = new URL(a.href, window.location.href); } catch (err) { return; }
    if (url.origin !== window.location.origin) return;
    if (url.pathname === window.location.pathname && url.hash) return;
    e.preventDefault();
    document.body.classList.add('page-leaving');
    setTimeout(function () { window.location.href = a.href; }, 190);
  });

  // Kembali via tombol Back (bfcache): halaman tidak boleh tertinggal pudar.
  window.addEventListener('pageshow', function () {
    document.body.classList.remove('page-leaving');
    renderHeader(); // bintang/avatar selalu segar, termasuk dari bfcache
  });
  document.addEventListener('stikerku:premium-changed', renderHeader);

  /* ---------- Animasi masuk saat digulir (halus, hemat daya) ----------
   * Hanya kartu di bawah lipatan layar yang disiapkan; kartu yang sudah
   * terlihat tidak diubah sama sekali (tidak ada kedip). Gerakan hanya
   * opacity + transform, dan dimatikan total untuk prefers-reduced-motion. */
  function initReveal() {
    var els = document.querySelectorAll('.feature-card, .price-card');
    if (!els.length || !('IntersectionObserver' in window)) return;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) { e.target.classList.add('revealed'); io.unobserve(e.target); }
      });
    }, { threshold: 0.1, rootMargin: '0px 0px -4% 0px' });
    Array.prototype.forEach.call(els, function (el, i) {
      var r = el.getBoundingClientRect();
      if (r.top > window.innerHeight * 0.92) {
        el.classList.add('reveal-init');
        el.style.transitionDelay = (i % 3) * 70 + 'ms';
        io.observe(el);
      }
    });
  }

  /* ---------- Banner pengumuman (diatur super admin) ----------
   * Dibaca dari Supabase site_settings (kunci 'announcement', read-only
   * publik). Gagal memuat = tidak ada banner, halaman tetap normal. */
  function renderAnnouncement() {
    if (currentPage() === 'admin') return;
    var SUPABASE_URL = 'https://peagzyjdicvddwaewnik.supabase.co';
    var PUBLISHABLE_KEY = 'sb_publishable_Ze3ombiaz1zpak2xSVxKEg_VxSYe6M-';
    fetch(SUPABASE_URL + '/rest/v1/site_settings?key=eq.announcement&select=value', {
      headers: { 'apikey': PUBLISHABLE_KEY, 'Authorization': 'Bearer ' + PUBLISHABLE_KEY }
    }).then(function (r) { return r.json(); }).then(function (rows) {
      var v = rows && rows[0] && rows[0].value;
      if (!v || !v.enabled || !v.text) return;
      var bar = document.createElement('div');
      bar.className = 'announce-bar';
      bar.textContent = '📣 ' + v.text;
      var header = document.getElementById('site-header');
      if (header && header.parentNode) header.parentNode.insertBefore(bar, header.nextSibling);
      else document.body.insertBefore(bar, document.body.firstChild);
    }).catch(function () { /* abaikan */ });
  }


  /* ---------- Helper API bersama (12 Des 2026) ----------
   * friendlyError: pesan error server TIDAK boleh tampil mentah ke
   * pengguna (banner ffmpeg, stack trace, path server pernah bocor).
   * idempotencyKey: satu kunci per niat kirim; retry memakai kunci
   * yang sama sehingga server/proxy bisa menolak duplikat.
   * premiumFields: kode perangkat lama + token akun Google (bila
   * login) agar Premium akun terbaca di perangkat baru tanpa kode ulang.
   * syncAccountPremium: baca status Premium akun dari server di
   * halaman mana pun sesudah login, bukan hanya Profil/Premium. */
  var SB_URL = 'https://peagzyjdicvddwaewnik.supabase.co';
  var SB_KEY = 'sb_publishable_Ze3ombiaz1zpak2xSVxKEg_VxSYe6M-';

  function friendlyError(msg, fallback) {
    var m = String(msg || '').trim();
    var fb = fallback || 'Terjadi kesalahan. Coba lagi sebentar lagi ya.';
    if (!m) return fb;
    // Gangguan server yang diketahui (17 Des 2026: ffmpeg panel hilang
    // -> semua job saluran gagal): beri tahu jujur ini gangguan layanan,
    // bukan berkas pengguna yang salah.
    if (/ffmpeg_unavailable|ffprobe_unavailable|tidak tersedia di server/i.test(m)) {
      return 'Layanan kirim stiker sedang gangguan di server. Berkasmu tidak salah — coba lagi beberapa menit lagi ya.';
    }
    if (/ffmpeg|ffprobe|libx264|codec|stream #|input #|output #|error opening|invalid data found|conversion failed|enoent|eacces|stack|at object|at async|node_modules|\/home\/|\/usr\/|\.cjs|\.mjs|syntaxerror|typeerror|referenceerror/i.test(m)) {
      return 'Server gagal memproses berkasmu. Coba berkas/tautan lain, atau ulangi sebentar lagi ya.';
    }
    if (/unauthorized|401|loggedout|session expired/i.test(m)) {
      return 'Layanan sedang gangguan sebentar. Coba lagi beberapa menit lagi ya.';
    }
    if (m.length > 220) return fb;
    return m;
  }

  function idempotencyKey() {
    try {
      if (window.crypto && window.crypto.randomUUID) return window.crypto.randomUUID();
    } catch (e) { /* abaikan */ }
    return 'idem-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12);
  }

  function accountToken() {
    try {
      for (var i = 0; i < window.localStorage.length; i++) {
        var k = window.localStorage.key(i);
        if (k && /^sb-.*-auth-token$/.test(k)) {
          var v = JSON.parse(window.localStorage.getItem(k) || '{}');
          var tok = v.access_token || (v.currentSession && v.currentSession.access_token);
          if (tok) return tok;
        }
      }
    } catch (e) { /* abaikan */ }
    return '';
  }

  function premiumFields() {
    var out = {};
    try {
      if (window.localStorage.getItem('stikerku_premium') === '1') {
        var pc = window.localStorage.getItem('stikerku_premium_code');
        if (pc) out.premiumCode = pc;
      }
    } catch (e) { /* abaikan */ }
    var tok = accountToken();
    if (tok) out.premiumToken = tok;
    return out;
  }

  function syncAccountPremium() {
    var tok = accountToken();
    if (!tok || !window.fetch) return;
    fetch(SB_URL + '/rest/v1/rpc/premium_status', {
      method: 'POST',
      headers: {
        'apikey': SB_KEY,
        'Authorization': 'Bearer ' + tok,
        'Content-Type': 'application/json'
      },
      body: '{}'
    }).then(function (r) { return r.ok ? r.json() : null; }).then(function (data) {
      if (!data) return;
      if (!data.active) {
        // Premium akun dicabut/kedaluwarsa di server: matikan flag sumber
        // akun (flag perangkat dari kode lokal tidak disentuh), bersihkan
        // cache bintang bila premium memang sudah tidak aktif, dan
        // kabari pendengar di SEMUA jalur pencabutan.
        try {
          if (window.localStorage.getItem('stikerku_premium_source') === 'account') {
            window.localStorage.removeItem('stikerku_premium');
            window.localStorage.removeItem('stikerku_premium_source');
            window.localStorage.removeItem('stikerku_premium_expires');
            window.localStorage.removeItem('stikerku_premium_code');
          }
          if (!localPremium()) cleanPremiumCache();
        } catch (e) { /* abaikan */ }
        emitPremiumChanged();
        return;
      }
      if (data.active) {
        if (window.StikerPremium) {
          window.StikerPremium.setAccountPremium(data.expires_at || null);
        } else {
          // Halaman tanpa premium.js: pasang flag akun langsung,
          // segarkan cache + kabari pendengar seperti jalur premium.js.
          try {
            window.localStorage.setItem('stikerku_premium', '1');
            window.localStorage.setItem('stikerku_premium_source', 'account');
            if (data.expires_at) window.localStorage.setItem('stikerku_premium_expires', data.expires_at);
            else window.localStorage.removeItem('stikerku_premium_expires');
            var raw = window.localStorage.getItem('stikerku_profile_cache');
            if (raw) {
              var cache = JSON.parse(raw);
              cache.premium = true;
              window.localStorage.setItem('stikerku_profile_cache', JSON.stringify(cache));
            }
          } catch (e) { /* abaikan */ }
          emitPremiumChanged();
        }
      }
    }).catch(function () { /* jaringan berkedip: flag lokal tetap */ });
  }

  window.StikerApi = {
    friendlyError: friendlyError,
    idempotencyKey: idempotencyKey,
    accountToken: accountToken,
    premiumFields: premiumFields,
    isPremiumLocal: localPremium,
    syncAccountPremium: syncAccountPremium
  };

  /* ---------- Langit hidup: siang & malam, loop terus-menerus ----------
   * Siang: matahari berputar sinarnya, awan melintas tanpa henti,
   * burung terbang menyeberang sambil mengepak. Malam: bintang
   * berkelip dan bintang jatuh melesat berulang-ulang. Semua hanya
   * transform + opacity (ringan di HP), di belakang isi, tidak bisa
   * diklik, dan berhenti total untuk prefers-reduced-motion. Adegan
   * yang tidak aktif dijeda agar tidak membebani baterai. */
  function renderSkyLive() {
    if (document.getElementById('sky-live')) return;
    var sky = document.createElement('div');
    sky.id = 'sky-live';
    sky.className = 'sky-live';
    sky.setAttribute('aria-hidden', 'true');
    var stars = '';
    // Posisi bintang tetap (deterministik) agar tidak berubah tiap muat.
    for (var i = 0; i < 42; i++) {
      var x = (i * 37.7 + 11) % 100;
      var y = (i * 23.3 + 5) % 92;
      var s = 2 + (i % 3);
      stars += '<span class="sky-star" style="left:' + x.toFixed(1) + '%;top:' + y.toFixed(1) +
        '%;width:' + s + 'px;height:' + s + 'px;animation-duration:' + (2.2 + (i % 5) * 0.7).toFixed(1) +
        's;animation-delay:-' + ((i % 7) * 0.45).toFixed(2) + 's"></span>';
    }
    sky.innerHTML =
      '<div class="sky-scene sky-day">' +
        '<span class="sky-sun"><span class="sky-sun-rays"></span></span>' +
        '<span class="sky-cloud cloud-1"></span>' +
        '<span class="sky-cloud cloud-2"></span>' +
        '<span class="sky-cloud cloud-3"></span>' +
        '<span class="sky-cloud cloud-4"></span>' +
        '<span class="sky-bird bird-1"></span>' +
        '<span class="sky-bird bird-2"></span>' +
        '<span class="sky-bird bird-3"></span>' +
        '<span class="sky-bird bird-4"></span>' +
      '</div>' +
      '<div class="sky-scene sky-night"><span class="sky-moon"></span>' + stars +
        '<span class="sky-meteor meteor-1"></span>' +
        '<span class="sky-meteor meteor-2"></span>' +
        '<span class="sky-meteor meteor-3"></span>' +
        '<span class="sky-meteor meteor-4"></span>' +
        '<span class="sky-meteor meteor-5"></span>' +
        '<span class="sky-meteor meteor-6"></span>' +
      '</div>';
    document.body.insertBefore(sky, document.body.firstChild);
  }

  document.addEventListener('DOMContentLoaded', function () {
    renderSkyLive();
    renderHeader();
    syncAccountPremium();
    renderFooter();
    renderBottomNav();
    initReveal();
    renderAnnouncement();
  });
})();
