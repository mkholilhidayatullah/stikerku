/* ==========================================================================
 * STIKERKU — interactions.js (22 Des 2026)
 * Efek interaktif ringan untuk Beranda + katalog (Contoh Stiker, Galeri):
 * magnetic CTA utama, spotlight + tilt kartu, scroll reveal sekali,
 * header mengecil, dropdown lompat-bagian, back to top.
 * Aturan: magnetic/tilt/spotlight HANYA pointer halus (mouse/trackpad),
 * mati di layar sentuh; prefers-reduced-motion mematikan semua gerak;
 * hanya transform/opacity; tanpa library; aman bila elemen tidak ada.
 * ========================================================================== */
(function () {
  'use strict';

  var reduced = false, finePointer = false;
  try {
    reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  } catch (e) { /* anggap tidak */ }
  var pointerFx = finePointer && !reduced;

  function rafThrottle(fn) {
    var queued = false, lastArgs = null, lastThis = null;
    return function () {
      lastArgs = arguments; lastThis = this;
      if (queued) return;
      queued = true;
      window.requestAnimationFrame(function () {
        queued = false;
        fn.apply(lastThis, lastArgs);
      });
    };
  }

  /* ---------- Header mengecil + tombol kembali ke atas ---------- */
  function initScrollUi() {
    var header = document.querySelector('.site-header');
    var topBtn = document.createElement('button');
    topBtn.type = 'button';
    topBtn.className = 'back-to-top';
    topBtn.setAttribute('aria-label', 'Kembali ke atas');
    topBtn.textContent = '↑';
    document.body.appendChild(topBtn);
    topBtn.addEventListener('click', function () {
      window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
    });

    var onScroll = rafThrottle(function () {
      var y = window.scrollY || window.pageYOffset || 0;
      // Header dirender site.js dan bisa dirender ulang (login/premium),
      // jadi ambil ulang bila elemen lama sudah lepas dari dokumen.
      if (!header || !header.isConnected) {
        header = document.querySelector('.site-header');
      }
      if (header) header.classList.toggle('is-shrunk', y > 24);
      topBtn.classList.toggle('show', y > 600);
    });
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  }

  /* ---------- Magnetic button: CTA utama hero (mouse saja) ---------- */
  function initMagnetic() {
    if (!pointerFx) return;
    var btn = document.querySelector('.hero-cta .btn-primary') ||
              document.querySelector('.page-head .btn-primary, .page-head .btn-yellow');
    if (!btn) return;
    var MAX = 20; // px, tarikan jelas terlihat (keluhan Kholi: terlalu tipis)
    var pressed = false;

    var move = rafThrottle(function (e) {
      var r = btn.getBoundingClientRect();
      var dx = (e.clientX - (r.left + r.width / 2)) / (r.width / 2);
      var dy = (e.clientY - (r.top + r.height / 2)) / (r.height / 2);
      dx = Math.max(-1, Math.min(1, dx));
      dy = Math.max(-1, Math.min(1, dy));
      btn.style.transform = 'translate(' + (dx * MAX).toFixed(1) + 'px,' +
        (dy * MAX - 2).toFixed(1) + 'px)' + (pressed ? ' scale(.96)' : ' scale(1.05)');
    });

    btn.addEventListener('pointerenter', function (e) {
      if (e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
      btn.classList.remove('is-returning');
      btn.classList.add('is-magnetic');
    });
    btn.addEventListener('pointermove', function (e) {
      if (e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
      if (btn.classList.contains('is-magnetic')) move(e);
    });
    btn.addEventListener('pointerdown', function () { pressed = true; });
    window.addEventListener('pointerup', function () { pressed = false; });
    btn.addEventListener('pointerleave', function () {
      pressed = false;
      btn.classList.add('is-returning');
      btn.style.transform = '';
      window.setTimeout(function () {
        btn.classList.remove('is-magnetic', 'is-returning');
      }, 480);
    });
  }

  /* ---------- Spotlight + tilt ringan pada kartu ---------- */
  function initCards() {
    if (!pointerFx) return;
    var cards = document.querySelectorAll('.feature-card, .galeri-card');
    Array.prototype.forEach.call(cards, function (card) {
      var move = rafThrottle(function (e) {
        var r = card.getBoundingClientRect();
        if (!r.width || !r.height) return;
        var px = (e.clientX - r.left) / r.width;
        var py = (e.clientY - r.top) / r.height;
        card.style.setProperty('--mx', (px * 100).toFixed(1) + '%');
        card.style.setProperty('--my', (py * 100).toFixed(1) + '%');
        var rotY = (px - 0.5) * 18;  // maks ±9 derajat, jelas miring
        var rotX = (0.5 - py) * 18;
        card.style.transform = 'perspective(700px) translateY(-12px) scale(1.03)' +
          ' rotateX(' + rotX.toFixed(2) + 'deg) rotateY(' + rotY.toFixed(2) + 'deg)';
      });
      card.addEventListener('pointerenter', function (e) {
        if (e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
        card.classList.remove('is-tilt-return');
        card.classList.add('is-tilting');
      });
      card.addEventListener('pointermove', function (e) {
        if (e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
        if (card.classList.contains('is-tilting')) move(e);
      });
      card.addEventListener('pointerleave', function () {
        card.classList.remove('is-tilting');
        card.classList.add('is-tilt-return');
        card.style.transform = '';
        window.setTimeout(function () { card.classList.remove('is-tilt-return'); }, 520);
      });
    });
  }

  /* ---------- Scroll reveal sekali jalan ---------- */
  function initReveal() {
    var targets = document.querySelectorAll(
      '.section-head, .feature-card, .step, .faq details, main .card.panel');
    if (!targets.length) return;
    if (reduced || !('IntersectionObserver' in window)) return; // tampil apa adanya

    // Jeda berjenjang hanya di dalam satu grid fitur (maks 0,24 dtk).
    var grids = document.querySelectorAll('.feature-grid');
    Array.prototype.forEach.call(grids, function (grid) {
      var items = grid.querySelectorAll('.feature-card');
      Array.prototype.forEach.call(items, function (item, i) {
        item.style.setProperty('--reveal-delay', Math.min(i % 3, 2) * 0.14 + 's');
      });
    });

    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          var el = entry.target;
          el.classList.add('is-revealed');
          io.unobserve(el); // sekali saja, tidak berulang
          // Bersihkan kelas reveal setelah animasi selesai agar transisi
          // hover/tilt kartu kembali normal.
          window.setTimeout(function () {
            el.classList.remove('reveal', 'is-revealed');
            el.style.removeProperty('--reveal-delay');
          }, 1500);
        }
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -6% 0px' });

    Array.prototype.forEach.call(targets, function (el) {
      // Yang sudah terlihat saat halaman dibuka tidak disembunyikan dulu.
      var r = el.getBoundingClientRect();
      if (r.top < window.innerHeight * 0.92) return;
      el.classList.add('reveal');
      io.observe(el);
    });
  }

  /* ---------- Dropdown "Lompat ke bagian" di katalog Beranda ---------- */
  function initJumpMenu() {
    var head = document.querySelector('.feature-grid');
    var fitur = document.getElementById('fitur');
    if (!head || !fitur) return; // hanya Beranda
    var sectionHead = fitur.querySelector('.section-head');
    if (!sectionHead || sectionHead.querySelector('.jump-menu')) return;

    var items = [
      ['#fitur', '🧰 Semua Fitur'],
      ['#contoh', '🖼️ Contoh Stiker'],
      ['#cara-kerja', '🚀 Cara Kerjanya'],
      ['#faq', '❓ Tanya Jawab']
    ].filter(function (it) { return document.querySelector(it[0]); });
    if (items.length < 2) return;

    var wrap = document.createElement('div');
    wrap.className = 'jump-menu';
    var listId = 'jump-list';
    wrap.innerHTML =
      '<button type="button" class="jump-btn" aria-haspopup="true" ' +
      'aria-expanded="false" aria-controls="' + listId + '">' +
      'Lompat ke bagian <span class="chev" aria-hidden="true">▾</span></button>' +
      '<ul class="jump-list" id="' + listId + '">' +
      items.map(function (it) {
        return '<li><a href="' + it[0] + '">' + it[1] + '</a></li>';
      }).join('') + '</ul>';
    sectionHead.appendChild(wrap);

    var btn = wrap.querySelector('.jump-btn');
    function close() {
      wrap.classList.remove('open');
      btn.setAttribute('aria-expanded', 'false');
    }
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      var open = wrap.classList.toggle('open');
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    wrap.querySelectorAll('a').forEach(function (a) {
      a.addEventListener('click', close);
    });
    document.addEventListener('click', function (e) {
      if (!wrap.contains(e.target)) close();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { close(); btn.focus(); }
    });
  }

  function init() {
    initScrollUi();
    initMagnetic();
    initCards();
    initReveal();
    initJumpMenu();
  }

  // Tunggu DOMContentLoaded agar header/footer site.js sudah dirender
  // (script ini defer: readyState 'interactive' tapi header belum ada).
  if (document.readyState === 'complete') {
    init();
  } else {
    document.addEventListener('DOMContentLoaded', init);
  }
})();
