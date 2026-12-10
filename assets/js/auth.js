/* ============================================================================
 * STIKERKU.ID — auth.js
 * Login Google (Supabase Auth) + Premium menempel ke AKUN:
 * - Setelah login, status premium dibaca dari server (RPC premium_status).
 *   Bila aktif → flag lokal dinyalakan beserta tanggal kedaluwarsanya,
 *   jadi premium pulih di perangkat/browser mana pun dan iklan hilang.
 * - Menempelkan kode: RPC activate_premium memvalidasi kode di server,
 *   mengikatnya ke akun ini (satu kode aktif = satu akun), dan memberi
 *   masa berlaku 30 hari (diperpanjang bila menempel kode baru).
 * - Tanpa login, aktivasi kode per-perangkat (premium.js) tetap jalan.
 * ========================================================================== */
(function () {
  'use strict';

  var cfg = window.STIKERKU_SUPABASE;
  if (!cfg || !window.supabase) return;
  // flowType 'implicit': sesi kembali lewat URL hash (#access_token) dan
  // langsung terbaca di browser ini. Mode PKCE bawaan supabase-js gagal
  // diam-diam bila alur Google berpindah browser/aplikasi di Android
  // (kode penukar hilang) — gejalanya: selesai login tapi tombol Login
  // muncul lagi seperti belum login. (Perbaikan 10 Des 2026.)
  var client = window.supabase.createClient(cfg.url, cfg.anonKey, {
    auth: { flowType: 'implicit', detectSessionInUrl: true, persistSession: true }
  });
  var currentUser = null;

  function el(id) { return document.getElementById(id); }

  function fmtDate(iso) {
    try {
      return new Date(iso).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
    } catch (e) { return ''; }
  }

  // Sinkronkan status server → perangkat ini.
  function syncPremium() {
    return client.rpc('premium_status').then(function (res) {
      if (res.error || !res.data) return;
      var active = !!res.data.active;
      var exp = res.data.expires_at || null;
      if (active) {
        if (window.StikerPremium) window.StikerPremium.setAccountPremium(exp);
      } else if (window.StikerPremium && window.StikerPremium.getExpires()) {
        // Perangkat ini sebelumnya premium DARI AKUN dan sekarang akun
        // sudah tidak aktif (kedaluwarsa) → matikan flag akunnya.
        // Premium perangkat murni (tanpa tanggal) tidak disentuh.
        window.StikerPremium.setPremium(false);
      }
      renderAccount(exp);
    }).catch(function () { /* abaikan: status lokal tetap berlaku */ });
  }

  function renderAccount(expiresAt) {
    var panel = el('account-panel');
    if (!panel) return;
    panel.hidden = false;
    var loggedOut = el('account-logged-out');
    var loggedIn = el('account-logged-in');
    var emailEl = el('account-email');
    var premEl = el('account-premium-status');
    var redeemForm = el('account-redeem-form');
    if (!currentUser) {
      if (loggedOut) loggedOut.hidden = false;
      if (loggedIn) loggedIn.hidden = true;
      return;
    }
    if (loggedOut) loggedOut.hidden = true;
    if (loggedIn) loggedIn.hidden = false;
    if (emailEl) emailEl.textContent = currentUser.email || '';
    var isPrem = window.StikerPremium && window.StikerPremium.isPremium() && window.StikerPremium.getExpires();
    if (premEl) {
      premEl.textContent = isPrem
        ? '⭐ Premium AKUN aktif' + (expiresAt ? ' sampai ' + fmtDate(expiresAt) : '') + '. Status ini mengikuti akunmu ke perangkat mana pun.'
        : 'Akunmu belum Premium. Tempelkan kode premiummu di bawah agar menempel ke akun ini (berlaku 30 hari).';
    }
    if (redeemForm) redeemForm.hidden = !!isPrem;
  }

  function bindUi() {
    var loginBtn = el('account-login-btn');
    if (loginBtn) {
      loginBtn.addEventListener('click', function () {
        client.auth.signInWithOAuth({
          provider: 'google',
          options: { redirectTo: window.location.origin + window.location.pathname }
        });
      });
    }
    var logoutBtn = el('account-logout-btn');
    if (logoutBtn) {
      logoutBtn.addEventListener('click', function () {
        client.auth.signOut().then(function () {
          // Keluar akun juga melepas Premium YANG BERASAL DARI AKUN di
          // perangkat ini (yang bertanggal kedaluwarsa). Premium perangkat
          // murni (tanpa tanggal, dari kode di perangkat ini) tidak disentuh.
          if (window.StikerPremium && window.StikerPremium.getExpires()) {
            window.StikerPremium.setPremium(false);
          }
          window.location.reload();
        });
      });
    }
    var form = el('account-redeem-form');
    if (form) {
      form.addEventListener('submit', function (ev) {
        ev.preventDefault();
        var input = el('account-code-input');
        var code = input ? input.value.trim() : '';
        if (!code) {
          if (window.StikerUI) window.StikerUI.toast('error', 'Masukkan kode premium dulu ya.');
          return;
        }
        client.rpc('activate_premium', { p_code: code }).then(function (res) {
          var data = res.data || {};
          if (res.error || !data.ok) {
            var msg = 'Kode tidak dikenali. Periksa lagi ejaannya ya.';
            if (data.error === 'code_in_use') msg = 'Kode ini sedang aktif di akun lain. Satu kode hanya untuk satu akun.';
            if (data.error === 'not_logged_in') msg = 'Sesi login berakhir. Login lagi ya.';
            if (window.StikerUI) window.StikerUI.toast('error', msg);
            return;
          }
          // Simpan kode di perangkat juga: dipakai antrean prioritas server panel.
          try { window.localStorage.setItem('stikerku_premium_code', code.toUpperCase()); } catch (e) { /* abaikan */ }
          if (window.StikerPremium) window.StikerPremium.setAccountPremium(data.expires_at);
          if (window.StikerUI) window.StikerUI.toast('success', 'Premium menempel ke akunmu sampai ' + fmtDate(data.expires_at) + '!');
          renderAccount(data.expires_at);
          setTimeout(function () { window.location.reload(); }, 1200);
        }).catch(function () {
          if (window.StikerUI) window.StikerUI.toast('error', 'Gagal menghubungi server. Coba lagi ya.');
        });
      });
    }
  }

  // Parameter sisa dari Google/Supabase di URL (hash maupun query).
  function authReturnParam(name) {
    try {
      var h = new URLSearchParams((window.location.hash || '').replace(/^#/, ''));
      if (h.get(name)) return h.get(name);
      var q = new URLSearchParams(window.location.search || '');
      return q.get(name);
    } catch (e) { return null; }
  }

  document.addEventListener('DOMContentLoaded', function () {
    bindUi();
    // Google menolak/membatalkan login → sampaikan alasannya, jangan diam.
    var oauthErr = authReturnParam('error_description') || authReturnParam('error');
    if (oauthErr && window.StikerUI) {
      window.StikerUI.toast('error', 'Login Google gagal: ' + oauthErr);
    }
    var returnedFromAuth = !!(authReturnParam('access_token') || authReturnParam('code'));
    client.auth.getSession().then(function (res) {
      var session = res.data && res.data.session;
      currentUser = session ? session.user : null;
      if (currentUser) syncPremium();
      else {
        renderAccount(null);
        if (returnedFromAuth) {
          // Kembali dari Google membawa token/kode tapi sesi tidak
          // terbentuk di browser ini (biasanya login terpindah ke
          // aplikasi/browser lain di tengah jalan).
          var hint = el('account-login-hint');
          if (hint) hint.hidden = false;
        }
      }
    });
    client.auth.onAuthStateChange(function (_event, session) {
      currentUser = session ? session.user : null;
      if (currentUser) syncPremium();
      else renderAccount(null);
    });
  });

  window.StikerAuth = {
    getUser: function () { return currentUser; },
    syncPremium: syncPremium
  };
})();
