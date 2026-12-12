/* ============================================================================
 * STIKERKU.ID — premium.js
 * Sistem Premium & batas ekspor harian (semua di LocalStorage perangkat).
 *
 * === UNTUK PEMILIK SITUS ================================================
 * Tambahkan kode premium di array PREMIUM_CODES di bawah ini, contoh:
 *     var PREMIUM_CODES = ['STIKERKU-ABC123', 'PROMO2026'];
 * Pengguna memasukkan kode di halaman Premium; kode yang cocok menyalakan
 * status premium (LocalStorage stikerku_premium = '1') di perangkat itu.
 * CATATAN JUJUR: karena situs ini statis tanpa server, kode premium bisa
 * dilihat dari kode sumber halaman. Perlakukan kode sebagai "kode promo
 * ringan", bukan kunci keamanan. Untuk penjualan serius, aktifkan premium
 * manual lewat WhatsApp seperti tombol di halaman Premium.
 * ========================================================================== */
(function () {
  'use strict';

  // ▼▼▼ Tambahkan kode premium di antara tanda kurung siku ini ▼▼▼
  var PREMIUM_CODES = [
    'STIKERKU-8G68NT',
    'STIKERKU-BMKRPP',
    'STIKERKU-G5PKE7',
    'STIKERKU-JAU3ZB',
    'STIKERKU-M28P4P'
,
    'STIKERKU-RDMBBD',
    'STIKERKU-KBR8MU',
    'STIKERKU-CTJPH5',
    'STIKERKU-DP6PMT',
    'STIKERKU-B2J3AA'
  ];
  // Durasi per kode (hari). Kode yang tidak tercantum = 30 hari.
  var PREMIUM_CODE_DAYS = {
    'STIKERKU-RDMBBD': 7,
    'STIKERKU-KBR8MU': 7,
    'STIKERKU-CTJPH5': 7,
    'STIKERKU-DP6PMT': 7,
    'STIKERKU-B2J3AA': 7
  };
  // ▲▲▲ kosong = belum ada kode yang diterbitkan ▲▲▲

  var PREMIUM_KEY = 'stikerku_premium';
  var EXPIRES_KEY = 'stikerku_premium_expires';
  var SOURCE_KEY = 'stikerku_premium_source'; // 'account' | 'device'
  var WA_NUMBER = '6285713451380';

  function todayKey() {
    var d = new Date();
    var m = ('0' + (d.getMonth() + 1)).slice(-2);
    var day = ('0' + d.getDate()).slice(-2);
    return 'stikerku_exports_' + d.getFullYear() + '-' + m + '-' + day;
  }

  function getExpires() {
    try { return window.localStorage.getItem(EXPIRES_KEY) || null; }
    catch (e) { return null; }
  }

  function isPremium() {
    try {
      if (window.localStorage.getItem(PREMIUM_KEY) !== '1') return false;
      // Premium yang menempel ke akun Google punya tanggal kedaluwarsa;
      // premium perangkat lama (tanpa tanggal) tetap berlaku seperti sebelumnya.
      var exp = getExpires();
      if (exp && Date.parse(exp) < Date.now()) {
        setPremium(false);
        return false;
      }
      return true;
    } catch (e) { return false; }
  }

  var PREMIUM_CODE_KEY = 'stikerku_premium_code';

  function getSource() {
    try { return window.localStorage.getItem(SOURCE_KEY) || null; }
    catch (e) { return null; }
  }

  // Bintang Premium di header + cache profil harus ikut berubah
  // SEKETIKA status berubah, di halaman mana pun — bukan menunggu
  // auth.js menulis ulang cache (halaman lain tidak memuat auth.js,
  // dan cache lama bisa bertuliskan premium:false selamanya).
  function syncPremiumUi() {
    var on = isPremium();
    try {
      var raw = window.localStorage.getItem('stikerku_profile_cache');
      if (raw) {
        var cache = JSON.parse(raw);
        cache.premium = on;
        window.localStorage.setItem('stikerku_profile_cache', JSON.stringify(cache));
      }
    } catch (e) { /* abaikan */ }
    try {
      var chip = document.getElementById('profile-chip');
      if (chip) {
        var star = chip.querySelector('.profile-chip-star');
        if (on && !star) {
          var s = document.createElement('span');
          s.className = 'profile-chip-star';
          s.title = 'Premium aktif';
          s.textContent = '⭐';
          chip.appendChild(s);
        } else if (!on && star) star.remove();
      }
      document.dispatchEvent(new window.CustomEvent('stikerku:premium-changed', { detail: { premium: on } }));
    } catch (e) { /* abaikan */ }
  }

  function setPremium(on) {
    try {
      if (on) {
        window.localStorage.setItem(PREMIUM_KEY, '1');
        // Aktivasi kode per-perangkat: tandai sumbernya 'device' agar
        // sinkronisasi akun (auth.js) tidak mematikannya hanya karena
        // akun Google-nya belum Premium. Premium perangkat kini juga
        // punya tanggal kedaluwarsa, jadi tanggal BUKAN penanda sumber.
        window.localStorage.setItem(SOURCE_KEY, 'device');
      } else {
        window.localStorage.removeItem(PREMIUM_KEY);
        window.localStorage.removeItem(PREMIUM_CODE_KEY);
        window.localStorage.removeItem(EXPIRES_KEY);
        window.localStorage.removeItem(SOURCE_KEY);
      }
    } catch (e) { /* penyimpanan tidak tersedia */ }
    syncPremiumUi();
  }

  // Dipanggil auth.js setelah status akun terverifikasi server:
  // premium mengikuti akun sampai expiresIso, di perangkat mana pun.
  function setAccountPremium(expiresIso) {
    try {
      window.localStorage.setItem(PREMIUM_KEY, '1');
      window.localStorage.setItem(SOURCE_KEY, 'account');
      if (expiresIso) window.localStorage.setItem(EXPIRES_KEY, expiresIso);
      else window.localStorage.removeItem(EXPIRES_KEY);
    } catch (e) { /* abaikan */ }
    syncPremiumUi();
  }

  function getExportCount() {
    try {
      var n = parseInt(window.localStorage.getItem(todayKey()) || '0', 10);
      return isNaN(n) ? 0 : n;
    } catch (e) { return 0; }
  }

  function incrementExportCount() {
    var n = getExportCount() + 1;
    try { window.localStorage.setItem(todayKey(), String(n)); } catch (e) { /* abaikan */ }
    return n;
  }

  function checkCode(input) {
    if (!input) return false;
    var normalized = String(input).trim().toUpperCase();
    for (var i = 0; i < PREMIUM_CODES.length; i++) {
      if (String(PREMIUM_CODES[i]).trim().toUpperCase() === normalized) return true;
    }
    return false;
  }

  function codeDays(input) {
    var normalized = String(input || '').trim().toUpperCase();
    return PREMIUM_CODE_DAYS[normalized] || 30;
  }

  window.StikerPremium = {
    isPremium: isPremium,
    setPremium: setPremium,
    setAccountPremium: setAccountPremium,
    getExpires: getExpires,
    getSource: getSource,
    syncPremiumUi: syncPremiumUi,
    getExportCount: getExportCount,
    incrementExportCount: incrementExportCount,
    checkCode: checkCode,
    WA_NUMBER: WA_NUMBER
  };

  /* ---------- Perilaku halaman Premium (hanya bila elemennya ada) ---------- */
  document.addEventListener('DOMContentLoaded', function () {
    var form = document.getElementById('premium-code-form');
    var statusEl = document.getElementById('premium-status');
    function renderStatus() {
    if (statusEl) {
      if (isPremium()) {
        statusEl.hidden = false;
        statusEl.classList.add('is-premium');
        var exp = getExpires();
        statusEl.querySelector('[data-status-text]').textContent =
          'Status akun di perangkat ini: PREMIUM aktif. Selamat berkarya tanpa batas!' +
          (exp ? ' Berlaku sampai ' + new Date(exp).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }) + '.' : '');
      } else {
        statusEl.hidden = false;
        statusEl.querySelector('[data-status-text]').textContent =
          'Status akun di perangkat ini: GRATIS — maks ' +
          (window.StikerCore ? window.StikerCore.FREE_DAILY_LIMIT : 3) +
          ' ekspor per hari. Sisa ekspor hari ini: ' +
          Math.max(0, (window.StikerCore ? window.StikerCore.FREE_DAILY_LIMIT : 3) - getExportCount()) + '.';
        statusEl.classList.remove('is-premium');
      }
    }
    }
    renderStatus();
    document.addEventListener('stikerku:premium-changed', renderStatus);
    if (!form) return;
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var input = document.getElementById('premium-code-input');
      var code = input ? input.value : '';
      if (!code.trim()) {
        window.StikerUI.toast('error', 'Masukkan kode premium dulu ya.');
        return;
      }
      if (checkCode(code)) {
        setPremium(true);
        // Masa berlaku sesuai durasi kode (7 atau 30 hari),
        // ditumpuk dari sisa masa berlaku bila masih aktif.
        try {
          var days = codeDays(code);
          var base = Math.max(Date.now(), Date.parse(getExpires() || '') || 0);
          window.localStorage.setItem(EXPIRES_KEY, new Date(base + days * 86400000).toISOString());
        } catch (e) { /* abaikan */ }
        // Simpan juga kodenya: dipakai fitur Prioritas Premium pada
        // kirim ke saluran (server memvalidasi ulang kode ini).
        try { window.localStorage.setItem(PREMIUM_CODE_KEY, code.trim().toUpperCase()); } catch (e) { /* abaikan */ }
        window.StikerUI.toast('success', 'Kode diterima! Premium aktif di perangkat ini. Selamat berkarya!');
        setTimeout(function () { window.location.reload(); }, 900);
      } else {
        window.StikerUI.toast('error', 'Kode tidak dikenali. Periksa lagi ejaannya, atau aktifkan Premium lewat WhatsApp.');
      }
    });
  });
})();
