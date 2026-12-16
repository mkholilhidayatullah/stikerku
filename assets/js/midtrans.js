/* ============================================================================
 * STIKERKU.ID — midtrans.js
 * Pembayaran Premium OTOMATIS via Midtrans Snap (QRIS + GoPay/DANA/
 * OVO/ShopeePay): pilih paket + metode -> server membuat invoice
 * (nominal dari DB) -> redirect ke halaman bayar Midtrans ->
 * notifikasi server mengaktifkan Premium sendiri, tanpa verifikasi
 * manual admin. Bila Midtrans belum dikonfigurasi tetapi Duitku aktif,
 * panel otomatis memakai Duitku sebagai cadangan (duitku.js tetap ada
 * di repo, panel ini yang mengendalikan UI). Bila keduanya belum aktif,
 * panel tampil "segera hadir" dan manual DANA di bawah tetap jalan.
 * ========================================================================== */
(function () {
  'use strict';

  /* ================= Fungsi murni (bisa dites di node) ================= */

  var METHODS_MIDTRANS = [
    { code: 'qris', label: 'QRIS', hint: 'Semua e-wallet & m-banking' },
    { code: 'gopay', label: 'GoPay', hint: 'Saldo GoPay' },
    { code: 'dana', label: 'DANA', hint: 'Saldo DANA' },
    { code: 'ovo', label: 'OVO', hint: 'Saldo OVO' },
    { code: 'shopeepay', label: 'ShopeePay', hint: 'Saldo ShopeePay' }
  ];
  var METHODS_DUITKU = [
    { code: 'SP', label: 'QRIS', hint: 'Semua e-wallet & m-banking' },
    { code: 'DA', label: 'DANA', hint: 'Saldo DANA' },
    { code: 'OV', label: 'OVO', hint: 'Saldo OVO' },
    { code: 'SA', label: 'ShopeePay', hint: 'Saldo ShopeePay' },
    { code: 'LA', label: 'LinkAja', hint: 'Saldo LinkAja' }
  ];
  var METHODS = METHODS_MIDTRANS;

  function isAllowedMethod(code) {
    return METHODS.some(function (m) { return m.code === code; });
  }

  function methodLabel(code) {
    for (var i = 0; i < METHODS.length; i++) {
      if (METHODS[i].code === code) return METHODS[i].label;
    }
    return 'Pembayaran';
  }

  var ERROR_MESSAGES = {
    not_configured: 'Pembayaran otomatis belum aktif. Pakai pembayaran manual DANA di bawah dulu ya.',
    not_logged_in: 'Login Google dulu ya, Premium-nya menempel ke akunmu.',
    bad_method: 'Metode pembayaran itu tidak tersedia. Pilih QRIS atau e-wallet ya.',
    package_not_found: 'Paket itu tidak tersedia lagi. Muat ulang halaman ini ya.',
    too_many_pending: 'Kamu masih punya pembayaran yang belum selesai. Selesaikan atau tunggu kedaluwarsa dulu ya.',
    rate_limited: 'Terlalu sering membuat pembayaran. Tunggu sebentar lalu coba lagi ya.',
    gateway_rejected: 'Pembayaran ditolak gateway. Coba metode lain atau pakai manual DANA di bawah ya.',
    gateway_unreachable: 'Gateway pembayaran sedang tidak terjangkau. Coba lagi sebentar, atau pakai manual DANA di bawah ya.',
    db_unavailable: 'Server sedang gangguan. Coba lagi sebentar ya.'
  };

  function errorMessage(code) {
    return ERROR_MESSAGES[code] || 'Pembayaran gagal dibuat. Coba lagi ya.';
  }

  // Status invoice gateway -> teks untuk pengguna.
  function statusText(status) {
    if (status === 'approved') return 'Pembayaran berhasil — Premium-mu aktif! 🎉';
    if (status === 'pending_payment') return 'Menunggu pembayaran… selesaikan di halaman pembayaran ya.';
    if (status === 'failed') return 'Pembayaran gagal atau dibatalkan. Kamu bisa coba lagi.';
    if (status === 'expired') return 'Pembayaran kedaluwarsa. Buat pembayaran baru ya.';
    return 'Status pembayaran belum diketahui.';
  }

  function esc(v) {
    return String(v == null ? '' : v)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  var api = {
    METHODS: METHODS,
    isAllowedMethod: isAllowedMethod,
    methodLabel: methodLabel,
    errorMessage: errorMessage,
    statusText: statusText,
    esc: esc
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  window.StikerMidtrans = api;

  /* ================= DOM ================= */

  var cfg = window.STIKERKU_SUPABASE;
  var client = (cfg && window.supabase && window.supabase.createClient)
    ? window.supabase.createClient(cfg.url, cfg.anonKey)
    : null;
  var enabled = false;
  var gateway = 'midtrans'; // 'midtrans' utama, 'duitku' cadangan
  var selectedPackage = '30d';
  var selectedMethod = 'qris';
  var busy = false;

  function el(id) { return document.getElementById(id); }
  function toast(type, msg) {
    if (window.StikerUI && window.StikerUI.toast) window.StikerUI.toast(type, msg);
  }

  function accessToken() {
    if (!client) return Promise.resolve(null);
    return client.auth.getSession().then(function (res) {
      var s = res && res.data && res.data.session;
      if (s && s.access_token) return s.access_token;
      try {
        var b = JSON.parse(window.localStorage.getItem('stikerku_auth_backup') || 'null');
        if (b && b.access_token && (!b.expires_at || b.expires_at * 1000 > Date.now())) {
          return b.access_token;
        }
      } catch (e) { /* abaikan */ }
      return null;
    }).catch(function () { return null; });
  }

  function renderMethods() {
    var box = el('gw-methods');
    if (!box) return;
    box.innerHTML = METHODS.map(function (m) {
      var active = m.code === selectedMethod;
      return '<button type="button" class="gw-method' + (active ? ' gw-method-active' : '') +
        '" data-gw-method="' + m.code + '" aria-pressed="' + active + '">' +
        '<span class="gw-method-label">' + esc(m.label) + '</span>' +
        '<span class="gw-method-hint">' + esc(m.hint) + '</span></button>';
    }).join('');
    Array.prototype.forEach.call(box.querySelectorAll('[data-gw-method]'), function (btn) {
      btn.addEventListener('click', function () {
        selectedMethod = btn.getAttribute('data-gw-method');
        renderMethods();
      });
    });
  }

  function renderPackages() {
    Array.prototype.forEach.call(document.querySelectorAll('[data-gw-package]'), function (btn) {
      var active = btn.getAttribute('data-gw-package') === selectedPackage;
      btn.classList.toggle('gw-package-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
  }

  function setNote(html) {
    var note = el('gw-note');
    if (note) note.innerHTML = html;
  }

  function applyEnabled() {
    var btn = el('gw-pay-btn');
    var picker = el('gw-picker');
    if (picker) picker.hidden = !enabled;
    if (btn) {
      btn.disabled = !enabled || busy;
      btn.textContent = enabled
        ? '⚡ Bayar Otomatis — Premium Langsung Aktif'
        : '⚡ Bayar Otomatis — Segera Hadir';
    }
    if (!enabled) {
      setNote('Pembayaran otomatis (QRIS, GoPay, DANA, OVO, ShopeePay) sedang disiapkan. ' +
        'Sementara ini pakai <strong>pembayaran manual DANA</strong> di bawah ya.');
    } else {
      setNote('Pilih paket & metode, bayar, Premium <strong>aktif sendiri</strong> di akun Google-mu — ' +
        'tanpa nunggu verifikasi admin.');
    }
  }

  function fetchEnabled(path) {
    return fetch(path, { headers: { Accept: 'application/json' } })
      .then(function (r) { return r.json(); })
      .then(function (data) { return !!(data && data.enabled); })
      .catch(function () { return false; });
  }

  // Midtrans jalur utama; Duitku hanya bila Midtrans belum aktif.
  function loadStatus() {
    return fetchEnabled('/api/midtrans/status').then(function (mt) {
      if (mt) { gateway = 'midtrans'; enabled = true; return null; }
      return fetchEnabled('/api/duitku/status').then(function (dk) {
        gateway = dk ? 'duitku' : 'midtrans';
        enabled = dk;
        if (dk) {
          METHODS = METHODS_DUITKU;
          selectedMethod = 'SP';
          renderMethods();
        }
      });
    }).then(applyEnabled);
  }

  function pay() {
    if (busy || !enabled) return;
    busy = true;
    applyEnabled();
    accessToken().then(function (token) {
      if (!token) {
        toast('error', errorMessage('not_logged_in'));
        var loginBtn = el('account-login-btn');
        if (loginBtn) loginBtn.scrollIntoView({ behavior: 'smooth', block: 'center' });
        throw new Error('not_logged_in');
      }
      return fetch('/api/' + gateway + '/create', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer ' + token
        },
        body: JSON.stringify({ packageId: selectedPackage, method: selectedMethod })
      }).then(function (r) { return r.json(); });
    }).then(function (data) {
      if (data && data.ok && data.paymentUrl) {
        try {
          window.localStorage.setItem('stikerku_gw_order', data.orderId || '');
        } catch (e) { /* abaikan */ }
        setNote('Mengalihkan ke halaman pembayaran ' + esc(methodLabel(selectedMethod)) + '…');
        window.location.href = data.paymentUrl;
        return;
      }
      toast('error', errorMessage(data && data.error));
      if (data && data.error === 'not_configured') { enabled = false; }
    }).catch(function (err) {
      if (!err || err.message !== 'not_logged_in') {
        toast('error', errorMessage('gateway_unreachable'));
      }
    }).then(function () {
      busy = false;
      applyEnabled();
    });
  }

  // Kembali dari gateway (?midtrans=return / ?duitku=return, Midtrans
  // menambahkan order_id sendiri): cek status ke server beberapa kali
  // karena notifikasi bisa tiba sesaat setelah redirect.
  function handleReturn() {
    var q = new URLSearchParams(window.location.search || '');
    var fromMidtrans = q.get('midtrans') === 'return';
    var fromDuitku = q.get('duitku') === 'return';
    if (!fromMidtrans && !fromDuitku) return;
    if (fromDuitku && !fromMidtrans) gateway = 'duitku';
    var orderId = q.get('order') || q.get('order_id') || '';
    if (!orderId) {
      try { orderId = window.localStorage.getItem('stikerku_gw_order') || ''; } catch (e) { /* abaikan */ }
    }
    if (!orderId) return;
    var panel = el('bayar-otomatis');
    if (panel) panel.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setNote('Mengecek status pembayaranmu…');

    var tries = 0;
    function check() {
      tries++;
      accessToken().then(function (token) {
        if (!token) { setNote('Login Google dulu untuk melihat status pembayaranmu ya.'); return null; }
        return fetch('/api/' + gateway + '/check?orderId=' + encodeURIComponent(orderId), {
          headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' }
        }).then(function (r) { return r.json(); });
      }).then(function (data) {
        if (!data) return;
        if (data.ok && data.status === 'approved') {
          setNote('<strong>' + esc(statusText('approved')) + '</strong>' +
            (data.premium_expires_at
              ? ' Berlaku sampai ' + esc(new Date(data.premium_expires_at).toLocaleDateString('id-ID',
                  { day: 'numeric', month: 'long', year: 'numeric' })) + '.'
              : ''));
          toast('success', statusText('approved'));
          if (window.StikerAuth && window.StikerAuth.syncPremium) {
            try { window.StikerAuth.syncPremium(); } catch (e) { /* abaikan */ }
          }
          try { window.localStorage.removeItem('stikerku_gw_order'); } catch (e) { /* abaikan */ }
          return;
        }
        if (data.ok && (data.status === 'failed' || data.status === 'expired')) {
          setNote(esc(statusText(data.status)));
          return;
        }
        if (tries < 6) {
          setNote('Pembayaranmu sedang diproses… (' + tries + '/6)');
          setTimeout(check, 3000);
        } else {
          setNote('Status belum berubah. Kalau kamu sudah bayar, tunggu sebentar lalu muat ulang halaman ini ya — ' +
            'Premium aktif otomatis begitu pembayaran terkonfirmasi.');
        }
      }).catch(function () {
        if (tries < 6) setTimeout(check, 3000);
      });
    }
    check();
  }

  function init() {
    if (!el('bayar-otomatis')) return;
    renderMethods();
    renderPackages();
    Array.prototype.forEach.call(document.querySelectorAll('[data-gw-package]'), function (btn) {
      btn.addEventListener('click', function () {
        selectedPackage = btn.getAttribute('data-gw-package');
        renderPackages();
      });
    });
    var payBtn = el('gw-pay-btn');
    if (payBtn) payBtn.addEventListener('click', pay);
    loadStatus().then(handleReturn);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
