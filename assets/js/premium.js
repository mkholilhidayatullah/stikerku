/* ============================================================================
 * STIKERKU.ID — premium.js
 * Status Premium & batas ekspor harian (LocalStorage perangkat).
 *
 * Aktivasi kode Premium WAJIB login Google dan selalu lewat server
 * (RPC activate_premium di auth.js): satu kode sekali pakai, sesudah
 * dipakai langsung hangus untuk siapa pun. Daftar kode TIDAK lagi
 * ditanam di berkas ini — dulu kode bisa dilihat dari kode sumber
 * halaman dan ditempel berulang di banyak perangkat tanpa hangus.
 * Premium perangkat yang sudah aktif sebelum aturan ini tetap berlaku
 * sampai tanggal kedaluwarsanya (bintang tetap tampil).
 * ========================================================================== */
(function () {
  'use strict';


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
      // Tanggal rusak (NaN) TIDAK boleh dianggap premium selamanya:
      // Date.parse('rusak') < Date.now() bernilai false, jadi NaN
      // harus diperiksa eksplisit.
      if (exp && (!isFinite(Date.parse(exp)) || Date.parse(exp) < Date.now())) {
        setPremium(false); // sekalian bersihkan cache + event premium-changed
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
    if (expiresIso && !isFinite(Date.parse(expiresIso))) {
      setPremium(false); // tanggal dari server rusak: jangan aktifkan
      return;
    }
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



  window.StikerPremium = {
    isPremium: isPremium,
    setPremium: setPremium,
    setAccountPremium: setAccountPremium,
    getExpires: getExpires,
    getSource: getSource,
    syncPremiumUi: syncPremiumUi,
    getExportCount: getExportCount,
    incrementExportCount: incrementExportCount,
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
      // Aktivasi kode per-perangkat tanpa login DITUTUP: kode lama bisa
      // ditempel berulang di banyak perangkat dan tidak hangus di server.
      // Arahkan ke panel akun: login Google dulu, lalu kode ditempel ke
      // akun lewat server (sekali pakai, langsung hangus).
      if (window.StikerUI) window.StikerUI.toast('error',
        'Aktivasi kode sekarang wajib login Google dulu ya — kode sekali pakai langsung hangus, dan Premium-mu aman menempel di akun.');
      var panel = document.getElementById('account-panel');
      if (panel) {
        panel.hidden = false;
        panel.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      var loginBtn = document.getElementById('account-login-btn');
      var codeInput = document.getElementById('account-code-input');
      var deviceInput = document.getElementById('premium-code-input');
      // Salin kode yang sudah diketik ke form akun bila sudah login.
      if (codeInput && deviceInput && deviceInput.value.trim()) codeInput.value = deviceInput.value.trim();
      setTimeout(function () {
        if (codeInput && codeInput.offsetParent !== null) codeInput.focus();
        else if (loginBtn) loginBtn.focus();
      }, 600);
    });
  });
})();
