/* ============================================================================
 * STIKERKU.ID — auth.js
 * Login Google (Supabase Auth) + Premium menempel ke AKUN:
 * - Setelah login, status premium dibaca dari server (RPC premium_status).
 *   Bila aktif → flag lokal dinyalakan beserta tanggal kedaluwarsanya,
 *   jadi premium pulih di perangkat/browser mana pun dan iklan hilang.
 * - Menempelkan kode: RPC activate_premium memvalidasi kode di server
 *   dan mengikatnya ke akun ini. SATU KODE SEKALI PAKAI lalu hangus:
 *   ditempel ulang oleh siapa pun ditolak (code_used) tanpa menambah
 *   masa berlaku. Kode BARU yang berbeda tetap memperpanjang.
 * - Tanpa login, aktivasi kode per-perangkat (premium.js) tetap jalan.
 * ========================================================================== */
(function () {
  'use strict';

  var cfg = window.STIKERKU_SUPABASE;
  if (!cfg || !window.supabase || !window.supabase.createClient) {
    // CDN Supabase gagal termuat: tampilkan pesan fallback dan buat
    // tombol login memberi tahu alasannya — jangan mati diam-diam.
    var fallbackMsg = '⚠️ Layanan login belum termuat (koneksi/CDN bermasalah). ' +
      'Periksa koneksi internetmu lalu muat ulang halaman ini ya.';
    var showFallback = function () {
      var panel = document.getElementById('account-panel');
      if (panel) panel.hidden = false;
      var loggedOut = document.getElementById('account-logged-out');
      if (loggedOut) loggedOut.hidden = false;
      var loggedIn = document.getElementById('account-logged-in');
      if (loggedIn) loggedIn.hidden = true;
      var hint = document.getElementById('account-login-hint');
      if (hint) { hint.textContent = fallbackMsg; hint.hidden = false; }
      var loginBtn = document.getElementById('account-login-btn');
      if (loginBtn) loginBtn.addEventListener('click', function () {
        if (hint) hint.hidden = false;
        if (window.StikerUI) window.StikerUI.toast('error', fallbackMsg);
      });
      var form = document.getElementById('account-redeem-form');
      if (form) form.addEventListener('submit', function (ev) {
        ev.preventDefault();
        if (window.StikerUI) window.StikerUI.toast('error', fallbackMsg);
      });
    };
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', showFallback);
    } else showFallback();
    return;
  }
  // flowType 'implicit': sesi kembali lewat URL hash (#access_token) dan
  // langsung terbaca di browser ini. Mode PKCE bawaan supabase-js gagal
  // diam-diam bila alur Google berpindah browser/aplikasi di Android
  // (kode penukar hilang) — gejalanya: selesai login tapi tombol Login
  // muncul lagi seperti belum login. (Perbaikan 10 Des 2026.)
  //
  // detectSessionInUrl DIMATIKAN dan hash token ditangani manual di
  // initAuth() di bawah. Alasan (bug 12 Des 2026, terreproduksi 2x):
  // detectSessionInUrl bawaan supabase-js memanggil getUser() ke server
  // dulu; bila panggilan itu gagal (jaringan/carrier/adblock), seluruh
  // login dibuang diam-diam — token tetap nangkring di hash, getSession()
  // kosong, halaman tetap "Tamu" padahal login Google selesai di browser
  // yang sama. Penanganan manual memakai setSession() eksplisit, dan
  // bila server sedang tidak terjangkau, profil tetap ditampilkan dari
  // klaim JWT + sesi disimpan lokal agar terbaca lagi setelah reload.
  var client = window.supabase.createClient(cfg.url, cfg.anonKey, {
    auth: { flowType: 'implicit', detectSessionInUrl: false, persistSession: true }
  });
  var currentUser = null;
  var lastExpires = null;

  function el(id) { return document.getElementById(id); }

  // Identitas Google dari metadata Supabase Auth.
  function userProfile() {
    if (!currentUser) return null;
    var m = currentUser.user_metadata || {};
    return {
      name: m.full_name || m.name || '',
      email: currentUser.email || m.email || '',
      avatar: m.avatar_url || m.picture || '',
      createdAt: currentUser.created_at || null
    };
  }

  // Sumber Premium ditandai eksplisit (premium.js): 'account' =
  // menempel akun Google, 'device' = kode per-perangkat. Tanggal
  // kedaluwarsa TIDAK bisa jadi penanda karena Premium perangkat
  // kini juga bertanggal (7/30 hari) — penanda lama itu membuat
  // Premium perangkat disangka Premium akun lalu dimatikan oleh
  // syncPremium() saat akunnya belum Premium (bug bintang hilang,
  // 12 Des 2026). Pengguna lama tanpa penanda: dianggap perangkat
  // (aman, tidak dimatikan); begitu server mengonfirmasi Premium
  // akun, setAccountPremium() memasang penanda 'account'.
  function premiumSource() {
    return window.StikerPremium && window.StikerPremium.getSource
      ? window.StikerPremium.getSource() : null;
  }
  function isAccountPremium() {
    return !!(window.StikerPremium && window.StikerPremium.isPremium() &&
      premiumSource() === 'account');
  }
  function isDevicePremium() {
    return !!(window.StikerPremium && window.StikerPremium.isPremium() &&
      premiumSource() !== 'account');
  }

  // Simpan profil ke perangkat agar header semua halaman (site.js)
  // menampilkan avatar Google pengguna tanpa memuat Supabase di sana.
  function cacheProfile() {
    try {
      var p = userProfile();
      if (!p) {
        // JANGAN hapus cache di sini: renderAccount() juga dipanggil
        // sebelum sesi selesai terbaca, dan menghapus cache membuat
        // avatar+bintang header hilang. Cache hanya dibersihkan saat
        // logout eksplisit. Di sini cukup segarkan flag Premium-nya
        // dari keadaan lokal agar bintang header selalu benar.
        var raw = window.localStorage.getItem('stikerku_profile_cache');
        if (raw) {
          var cache = JSON.parse(raw);
          cache.premium = isAccountPremium() || isDevicePremium();
          window.localStorage.setItem('stikerku_profile_cache', JSON.stringify(cache));
        }
        return;
      }
      window.localStorage.setItem('stikerku_profile_cache', JSON.stringify({
        name: p.name, email: p.email, avatar: p.avatar,
        premium: isAccountPremium() || isDevicePremium()
      }));
    } catch (e) { /* abaikan */ }
  }

  // Perbarui chip profil di header halaman ini juga (tanpa reload).
  function renderHeaderChip() {
    var chip = el('profile-chip');
    if (!chip) return;
    var p = userProfile();
    var label = chip.querySelector('.profile-chip-label');
    var avatarEl = chip.querySelector('.profile-chip-avatar');
    var star = chip.querySelector('.profile-chip-star');
    if (!p) {
      if (label) label.textContent = 'Masuk';
      // Premium perangkat tanpa login tetap berbintang di header.
      var premNoLogin = isAccountPremium() || isDevicePremium();
      if (premNoLogin && !star) {
        var s0 = document.createElement('span');
        s0.className = 'profile-chip-star';
        s0.title = 'Premium aktif';
        s0.textContent = '⭐';
        chip.appendChild(s0);
      } else if (!premNoLogin && star) star.remove();
      if (avatarEl && avatarEl.tagName === 'IMG') {
        var span = document.createElement('span');
        span.className = 'profile-chip-avatar profile-chip-fallback';
        span.setAttribute('aria-hidden', 'true');
        span.textContent = '👤';
        avatarEl.replaceWith(span);
      }
      chip.setAttribute('aria-label', premNoLogin
        ? 'Profil dan login Google — Premium aktif di perangkat ini'
        : 'Profil dan login Google');
      return;
    }
    if (label) label.textContent = String(p.name || p.email || 'Profil').split(' ')[0];
    if (p.avatar && avatarEl) {
      if (avatarEl.tagName !== 'IMG') {
        var img = document.createElement('img');
        img.className = 'profile-chip-avatar';
        img.alt = '';
        img.referrerPolicy = 'no-referrer';
        img.src = p.avatar;
        avatarEl.replaceWith(img);
      } else if (avatarEl.src !== p.avatar) {
        avatarEl.src = p.avatar;
      }
    }
    var prem = isAccountPremium() || isDevicePremium();
    if (prem && !star) {
      var s = document.createElement('span');
      s.className = 'profile-chip-star';
      s.title = 'Premium aktif';
      s.textContent = '⭐';
      chip.appendChild(s);
    } else if (!prem && star) {
      star.remove();
    }
    chip.setAttribute('aria-label', 'Profil saya: ' + (p.name || p.email));
  }

  function fmtDate(iso) {
    try {
      return new Date(iso).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
    } catch (e) { return ''; }
  }

  // Sinkronkan status server → perangkat ini.
  function syncPremium() {
    return client.rpc('premium_status').then(function (res) {
      if (res.error || !res.data) { renderAccount(lastExpires); return; }
      var active = !!res.data.active;
      var exp = res.data.expires_at || null;
      if (active) {
        if (window.StikerPremium) window.StikerPremium.setAccountPremium(exp);
      } else if (isAccountPremium()) {
        // Premium yang sumbernya AKUN dan sekarang akun sudah tidak
        // aktif (kedaluwarsa/dicabut) → matikan flagnya. Premium
        // perangkat (kode di HP ini) TIDAK disentuh walau akunnya
        // Gratis — dulu ia ikut dimatikan di sini karena bertanggal.
        window.StikerPremium.setPremium(false);
      }
      lastExpires = exp;
      renderAccount(exp);
    }).catch(function () { renderAccount(lastExpires); });
  }

  function daysLeft(expiresAt) {
    if (!expiresAt) return null;
    var ms = Date.parse(expiresAt) - Date.now();
    if (isNaN(ms)) return null;
    return Math.max(0, Math.ceil(ms / 86400000));
  }

  // Mengisi kartu akun di halaman Premium DAN halaman Profil (bila
  // elemennya ada): foto besar, nama, email, status akun di bagian
  // profil; status/masa berlaku/aktivasi Premium di bawahnya.
  function renderAccount(expiresAt) {
    if (expiresAt) lastExpires = expiresAt;
    var exp = expiresAt || lastExpires ||
      (window.StikerPremium ? window.StikerPremium.getExpires() : null);
    var p = userProfile();
    var accountPrem = isAccountPremium();
    var devicePrem = isDevicePremium();
    var prem = accountPrem || devicePrem;

    cacheProfile();
    renderHeaderChip();

    var panel = el('account-panel');
    if (panel) panel.hidden = false;
    var loggedOut = el('account-logged-out');
    var loggedIn = el('account-logged-in');
    if (loggedOut) loggedOut.hidden = !!currentUser;
    if (loggedIn) loggedIn.hidden = !currentUser;

    /* --- Bagian PROFIL --- */
    var avatarImg = el('profile-avatar-img');
    var avatarFallback = el('profile-avatar-fallback');
    if (avatarImg && avatarFallback) {
      if (p && p.avatar) {
        avatarImg.src = p.avatar;
        avatarImg.hidden = false;
        avatarFallback.hidden = true;
        avatarImg.onerror = function () {
          avatarImg.hidden = true;
          avatarFallback.hidden = false;
        };
      } else {
        avatarImg.hidden = true;
        avatarFallback.hidden = false;
        avatarFallback.textContent = p && p.name ? p.name.charAt(0).toUpperCase() : '👤';
      }
    }
    var badge = el('profile-premium-badge');
    if (badge) badge.hidden = !prem;
    var nameEl = el('profile-name');
    if (nameEl) nameEl.textContent = p ? (p.name || 'Pengguna StikerKu') : 'Kamu belum login';
    var emailEl = el('profile-email');
    if (emailEl) {
      emailEl.textContent = p
        ? p.email
        : 'Login dengan Google supaya profil dan Premium-mu menempel ke akun, aman walau ganti HP.';
    }
    var chipEl = el('profile-status-chip');
    if (chipEl) {
      chipEl.textContent = accountPrem ? '⭐ Premium'
        : devicePrem ? '⭐ Premium (perangkat ini)'
        : !p ? '👤 Tamu'
        : 'Akun Gratis';
      chipEl.classList.toggle('is-premium', prem);
    }
    var sinceEl = el('profile-member-since');
    if (sinceEl) {
      if (p && p.createdAt) {
        sinceEl.hidden = false;
        sinceEl.textContent = 'Bergabung ' + fmtDate(p.createdAt);
      } else sinceEl.hidden = true;
    }
    if (p) {
      var infoName = el('profile-info-name');
      if (infoName) infoName.textContent = p.name || '—';
      var infoEmail = el('profile-info-email');
      if (infoEmail) infoEmail.textContent = p.email || '—';
      var infoStatus = el('profile-info-status');
      if (infoStatus) {
        infoStatus.textContent = accountPrem
          ? '⭐ Premium' + (exp ? ' sampai ' + fmtDate(exp) : '')
          : devicePrem ? '⭐ Premium (perangkat ini)' : 'Gratis';
      }
    }

    /* --- Panel akun lama di halaman Premium --- */
    var legacyEmail = el('account-email');
    if (legacyEmail && p) legacyEmail.textContent = p.email || '';
    var legacyPrem = el('account-premium-status');
    if (legacyPrem && p) {
      legacyPrem.textContent = accountPrem
        ? '⭐ Premium AKUN aktif' + (exp ? ' sampai ' + fmtDate(exp) : '') + '. Status ini mengikuti akunmu ke perangkat mana pun.'
        : devicePrem
          ? '⭐ Premium aktif di perangkat ini' + (exp ? ' sampai ' + fmtDate(exp) : '') + '. Tempelkan kode ke akun agar aman walau ganti HP.'
          : 'Akunmu belum Premium. Tempelkan kode premiummu di bawah agar menempel ke akun ini.';
    }

    /* --- Bagian PREMIUM di bawah profil --- */
    var titleEl = el('premium-status-title');
    var descEl = el('premium-status-desc');
    var expiryBox = el('premium-expiry-box');
    var expiryText = el('premium-expiry-text');
    var daysEl = el('premium-days-left');
    if (titleEl && descEl) {
      if (accountPrem) {
        titleEl.textContent = '⭐ Premium Aktif';
        descEl.textContent = 'Premium menempel ke akun Google-mu dan mengikuti ke perangkat & browser mana pun.';
      } else if (devicePrem) {
        titleEl.textContent = '⭐ Premium Aktif di Perangkat Ini';
        descEl.textContent = p
          ? 'Premium-mu aktif dari kode di perangkat ini. Tempelkan kode ke akun di bawah agar aman walau ganti HP.'
          : 'Premium-mu aktif dari kode di perangkat ini. Login Google lalu tempelkan kode agar menempel ke akun.';
      } else if (p) {
        titleEl.textContent = 'Akun Gratis';
        descEl.textContent = 'Kamu login sebagai akun Gratis. Upgrade ke Premium mulai Rp4.500 untuk bebas iklan dan semua fitur ⭐.';
      } else {
        titleEl.textContent = 'Premium';
        descEl.textContent = 'Login Google dulu, lalu Premium-mu menempel ke akun dan pulih di perangkat mana pun. Mulai Rp4.500 saja.';
      }
    }
    if (expiryBox) {
      var showExpiry = prem && exp && Date.parse(exp) > Date.now();
      expiryBox.hidden = !showExpiry;
      if (showExpiry && expiryText && daysEl) {
        expiryText.textContent = 'Berlaku sampai ' + fmtDate(exp);
        var d = daysLeft(exp);
        daysEl.textContent = d === 0 ? 'Hari terakhir!' : 'Sisa ' + d + ' hari';
      }
    }
    var redeemForm = el('account-redeem-form');
    if (redeemForm) redeemForm.hidden = !currentUser;
    var redeemBtn = el('account-redeem-btn');
    if (redeemBtn) redeemBtn.textContent = accountPrem ? 'Perpanjang Premium' : 'Tempelkan ke Akun';
    var outNote = el('premium-logged-out-note');
    if (outNote) outNote.hidden = !!currentUser;

    /* --- Tautan Super Admin (hanya bila server bilang admin) --- */
    var adminLink = el('admin-link');
    if (adminLink) {
      if (!currentUser) {
        adminLink.hidden = true;
      } else if (!adminLink.dataset.checked) {
        adminLink.dataset.checked = '1';
        client.rpc('is_admin').then(function (res) {
          adminLink.hidden = !(res && res.data === true);
          try { if (res && res.data === true) localStorage.setItem('stikerku_admin', '1'); else localStorage.removeItem('stikerku_admin'); } catch (e) {}
        }).catch(function () { adminLink.hidden = true; });
      }
    }
  }

  function bindUi() {
    var loginBtn = el('account-login-btn');
    if (loginBtn) {
      var signingIn = false;
      loginBtn.addEventListener('click', function () {
        if (signingIn) return;
        signingIn = true;
        loginBtn.disabled = true;
        var fail = function () {
          signingIn = false;
          loginBtn.disabled = false;
          showLoginHint();
          if (window.StikerUI) window.StikerUI.toast('error',
            'Login Google gagal dimulai. Periksa koneksimu lalu coba lagi ya.');
        };
        try {
          Promise.resolve(client.auth.signInWithOAuth({
            provider: 'google',
            options: { redirectTo: window.location.origin + window.location.pathname }
          })).then(function (res) {
            if (res && res.error) fail();
            // Sukses: browser berpindah ke Google, tombol tetap terkunci.
          }).catch(fail);
        } catch (e) { fail(); }
      });
    }
    var logoutBtn = el('account-logout-btn');
    if (logoutBtn) {
      var signingOut = false;
      logoutBtn.addEventListener('click', function () {
        if (signingOut) return;
        signingOut = true;
        logoutBtn.disabled = true;
        var failOut = function () {
          signingOut = false;
          logoutBtn.disabled = false;
          if (window.StikerUI) window.StikerUI.toast('error',
            'Keluar akun gagal. Periksa koneksimu lalu coba lagi ya.');
        };
        Promise.resolve(client.auth.signOut()).then(function (res) {
          if (res && res.error) { failOut(); return; }
          // Keluar akun juga melepas Premium YANG BERASAL DARI AKUN di
          // perangkat ini (yang bertanggal kedaluwarsa). Premium perangkat
          // murni (tanpa tanggal, dari kode di perangkat ini) tidak disentuh.
          if (isAccountPremium()) {
            window.StikerPremium.setPremium(false);
          }
          try {
            window.localStorage.removeItem('stikerku_profile_cache');
            window.localStorage.removeItem('stikerku_auth_backup');
          } catch (e) { /* abaikan */ }
          currentUser = null;
          window.location.reload();
        }).catch(failOut);
      });
    }
    var form = el('account-redeem-form');
    if (form) {
      var redeemBusy = false;
      form.addEventListener('submit', function (ev) {
        ev.preventDefault();
        if (redeemBusy) return; // kunci submit: kode sekali pakai
        var input = el('account-code-input');
        var code = input ? input.value.trim() : '';
        if (!code) {
          if (window.StikerUI) window.StikerUI.toast('error', 'Masukkan kode premium dulu ya.');
          return;
        }
        redeemBusy = true;
        var submitBtn = el('account-redeem-btn') ||
          form.querySelector('button[type="submit"], button');
        if (submitBtn) submitBtn.disabled = true;
        if (input) input.disabled = true;
        var unlockRedeem = function () {
          redeemBusy = false;
          if (submitBtn) submitBtn.disabled = false;
          if (input) input.disabled = false;
        };
        client.rpc('activate_premium', { p_code: code }).then(function (res) {
          var data = res.data || {};
          if (res.error || !data.ok) {
            var msg = 'Kode tidak dikenali. Periksa lagi ejaannya ya.';
            if (data.error === 'code_used') msg = 'Kode ini sudah pernah dipakai dan sudah hangus. Masa Premium-mu tidak bertambah.';
            if (data.error === 'code_in_use') msg = 'Kode ini sudah pernah dipakai dan sudah hangus. Masa Premium-mu tidak bertambah.';
            if (data.error === 'not_logged_in') msg = 'Sesi login berakhir. Login lagi ya.';
            if (window.StikerUI) window.StikerUI.toast('error', msg);
            unlockRedeem();
            return;
          }
          // Simpan kode di perangkat juga: dipakai antrean prioritas server panel.
          try { window.localStorage.setItem('stikerku_premium_code', code.toUpperCase()); } catch (e) { /* abaikan */ }
          if (window.StikerPremium) window.StikerPremium.setAccountPremium(data.expires_at);
          if (window.StikerUI) window.StikerUI.toast('success', 'Premium menempel ke akunmu sampai ' + fmtDate(data.expires_at) + '!');
          renderAccount(data.expires_at);
          // Tetap terkunci sampai reload agar tidak terkirim dobel.
          setTimeout(function () { window.location.reload(); }, 1200);
        }).catch(function () {
          unlockRedeem();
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

  // Bersihkan token/kode/error dari address bar setelah ditangani,
  // supaya token tidak tertinggal di URL (riwayat, screenshot, dsb).
  function cleanAuthUrl() {
    try {
      var q = new URLSearchParams(window.location.search || '');
      ['code', 'error', 'error_description', 'error_code'].forEach(function (k) { q.delete(k); });
      var qs = q.toString();
      window.history.replaceState(null, '', window.location.pathname + (qs ? '?' + qs : ''));
    } catch (e) { /* abaikan */ }
  }

  // Baca klaim JWT access_token (tanpa verifikasi tanda tangan — hanya
  // untuk menampilkan profil; status Premium tetap diputuskan server
  // lewat RPC premium_status yang memverifikasi token ini).
  function decodeJwt(token) {
    try {
      var part = String(token).split('.')[1];
      if (!part) return null;
      var b64 = part.replace(/-/g, '+').replace(/_/g, '/');
      while (b64.length % 4) b64 += '=';
      var json = decodeURIComponent(window.atob(b64)
        .split('').map(function (c) {
          return '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2);
        }).join(''));
      return JSON.parse(json);
    } catch (e) { return null; }
  }

  function userFromClaims(claims) {
    if (!claims || !claims.sub) return null;
    if (claims.exp && claims.exp * 1000 < Date.now()) return null;
    var m = claims.user_metadata || {};
    return {
      id: claims.sub,
      email: claims.email || m.email || '',
      created_at: null,
      user_metadata: m
    };
  }

  // Simpan sesi ke localStorage dalam format supabase-js, agar
  // getSession() berikutnya (reload / halaman Premium) membacanya
  // walau setSession() tadi gagal karena jaringan.
  function persistSessionManually(accessToken, refreshToken, user, expiresIn) {
    try {
      var ref = new URL(cfg.url).hostname.split('.')[0];
      var claims = decodeJwt(accessToken) || {};
      var expiresAt = claims.exp || (Math.floor(Date.now() / 1000) + (parseInt(expiresIn, 10) || 3600));
      window.localStorage.setItem('sb-' + ref + '-auth-token', JSON.stringify({
        access_token: accessToken,
        token_type: 'bearer',
        expires_in: Math.max(0, expiresAt - Math.floor(Date.now() / 1000)),
        expires_at: expiresAt,
        refresh_token: refreshToken,
        user: user
      }));
      // Cadangan milik kita sendiri: supabase-js bisa menghapus sesi
      // simpanannya bila refresh ke server gagal (mis. anon key rusak
      // / jaringan), dan login yang sudah selesai tidak boleh hilang
      // hanya karena itu. Dipakai restoreBackupSession() saat reload.
      window.localStorage.setItem('stikerku_auth_backup', JSON.stringify({
        access_token: accessToken,
        refresh_token: refreshToken,
        expires_at: expiresAt,
        user: user
      }));
    } catch (e) { /* abaikan */ }
  }

  // Pulihkan pengguna dari cadangan lokal bila getSession() kosong
  // tapi token cadangan masih berlaku. Tampilan profil saja;
  // Premium tetap dicek server via syncPremium().
  function restoreBackupSession() {
    try {
      var raw = window.localStorage.getItem('stikerku_auth_backup');
      if (!raw) return false;
      var b = JSON.parse(raw);
      if (!b || !b.access_token || !b.user) return false;
      if (b.expires_at && b.expires_at * 1000 < Date.now()) {
        window.localStorage.removeItem('stikerku_auth_backup');
        return false;
      }
      currentUser = b.user;
      persistSessionManually(b.access_token, b.refresh_token, b.user, null);
      renderAccount(null);
      syncPremium();
      return true;
    } catch (e) { return false; }
  }

  function withTimeout(promise, ms) {
    return Promise.race([
      promise,
      new Promise(function (_resolve, reject) {
        setTimeout(function () { reject(new Error('timeout')); }, ms);
      })
    ]);
  }

  function showLoginHint() {
    var hint = el('account-login-hint');
    if (hint) hint.hidden = false;
  }

  // Kembali dari Google membawa token di hash. Profil ditampilkan
  // DULU dari klaim JWT (selama token bentuknya valid dan belum
  // kedaluwarsa), baru setSession() dijalankan di latar untuk
  // mengukuhkan sesi ke server. Alasan (bug putaran 2, 12 Des 2026):
  // setSession() memanggil /auth/v1/user; bila panggilan itu ditolak
  // (401 "Invalid API key" karena anon key di config rusak, jaringan
  // carrier, dsb), klasifikasi lama membuang login yang Google-nya
  // sudah selesai dan menampilkan hint — padahal tokennya sah.
  // Klaim JWT hanya untuk TAMPILAN profil; Premium tetap diputuskan
  // server lewat RPC premium_status yang memverifikasi token.
  // Hint hanya untuk token yang bentuknya tidak valid/kedaluwarsa.
  function handleHashTokens(accessToken, refreshToken, expiresIn) {
    var claimsUser = userFromClaims(decodeJwt(accessToken));
    if (!claimsUser) {
      cleanAuthUrl();
      renderAccount(null);
      showLoginHint();
      return Promise.resolve();
    }
    currentUser = claimsUser;
    persistSessionManually(accessToken, refreshToken, claimsUser, expiresIn);
    cleanAuthUrl();
    renderAccount(null);
    return withTimeout(client.auth.setSession({
      access_token: accessToken, refresh_token: refreshToken
    }), 8000).then(function (res) {
      var session = res.data && res.data.session;
      if (session && session.user) currentUser = session.user;
      // Apa pun hasil setSession (sukses, ditolak, jaringan gagal),
      // profil dari klaim tetap tampil; syncPremium yang menentukan
      // status Premium dari server.
      syncPremium();
    }).catch(function () {
      syncPremium();
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    bindUi();
    // Dengarkan perubahan auth SEBELUM memeriksa sesi, agar event
    // SIGNED_IN dari setSession() tidak terlewat. Event kosong awal
    // (INITIAL_SESSION tanpa sesi) tidak boleh menimpa pengguna yang
    // sudah terbentuk dari hash token.
    client.auth.onAuthStateChange(function (event, session) {
      if (session && session.user) {
        currentUser = session.user;
        syncPremium();
      } else if (event === 'SIGNED_OUT') {
        currentUser = null;
        renderAccount(null);
      } else if (!currentUser) {
        renderAccount(null);
      }
    });
    // Google menolak/membatalkan login → sampaikan alasannya, jangan diam.
    var oauthErr = authReturnParam('error_description') || authReturnParam('error');
    if (oauthErr) {
      if (window.StikerUI) window.StikerUI.toast('error', 'Login Google gagal: ' + oauthErr);
      cleanAuthUrl();
      renderAccount(null);
      return;
    }
    var accessToken = authReturnParam('access_token');
    var refreshToken = authReturnParam('refresh_token');
    if (accessToken && refreshToken) {
      handleHashTokens(accessToken, refreshToken, authReturnParam('expires_in'));
      return;
    }
    if (authReturnParam('code')) {
      // Sisa alur PKCE lama: kode penukar tidak bisa dipakai di mode
      // implicit. Bersihkan dan minta login ulang dengan jujur.
      cleanAuthUrl();
      renderAccount(null);
      showLoginHint();
      return;
    }
    // Bila sesi lambat/gagal terbaca, halaman Profil tetap utuh sebagai
    // keadaan belum login, bukan tertahan di teks "memuat".
    var sessionResolved = false;
    setTimeout(function () { if (!sessionResolved && !currentUser) renderAccount(null); }, 4000);
    withTimeout(client.auth.getSession(), 8000).then(function (res) {
      sessionResolved = true;
      var session = res.data && res.data.session;
      if (session && session.user) {
        currentUser = session.user;
        syncPremium();
      } else if (!currentUser && !restoreBackupSession()) {
        renderAccount(null);
      }
    }).catch(function () {
      sessionResolved = true;
      if (!currentUser && !restoreBackupSession()) renderAccount(null);
    });
  });

  window.StikerAuth = {
    getUser: function () { return currentUser; },
    syncPremium: syncPremium
  };
})();
