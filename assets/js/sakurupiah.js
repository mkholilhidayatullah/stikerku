/* ============================================================================
 * STIKERKU.ID — sakurupiah.js
 * Pembayaran Premium OTOMATIS: Sakurupiah QRIS jalur utama (pilihan
 * Kholi 16 Des 2026; pembeli DANA/OVO/ShopeePay/GoPay/m-banking
 * bayar lewat QRIS), Midtrans lalu Duitku cadangan, manual DANA
 * cadangan terakhir. Panel ini mengendalikan UI bayar-otomatis:
 * pilih paket + metode (+ nomor HP untuk Sakurupiah, wajib menurut
 * API-nya) -> server membuat invoice (nominal dari DB) -> redirect
 * ke halaman bayar gateway -> callback server mengaktifkan Premium
 * sendiri, tanpa verifikasi manual admin. Bila semua gateway belum
 * aktif, panel tampil "segera hadir" dan manual DANA tetap jalan.
 * ========================================================================== */
(function () {
  'use strict';

  /* ================= Fungsi murni (bisa dites di node) ================= */

  var METHODS_SAKURUPIAH = [
    { code: 'qris', label: 'QRIS', hint: 'Semua e-wallet & m-banking' }
  ];
  // Starter Pack individu Midtrans hanya QRIS + GoPay; DANA/OVO/ShopeePay
  // pembeli tetap bisa bayar lewat QRIS, jadi jangan tampilkan tombol yang
  // salurannya tidak aktif (Snap akan menolaknya).
  var METHODS_MIDTRANS = [
    { code: 'qris', label: 'QRIS', hint: 'DANA, OVO, ShopeePay, GoPay & m-banking' },
    { code: 'gopay', label: 'GoPay', hint: 'Saldo GoPay' }
  ];
  var METHODS_DUITKU = [
    { code: 'SP', label: 'QRIS', hint: 'Semua e-wallet & m-banking' },
    { code: 'DA', label: 'DANA', hint: 'Saldo DANA' },
    { code: 'OV', label: 'OVO', hint: 'Saldo OVO' },
    { code: 'SA', label: 'ShopeePay', hint: 'Saldo ShopeePay' },
    { code: 'LA', label: 'LinkAja', hint: 'Saldo LinkAja' }
  ];
  var METHODS = METHODS_SAKURUPIAH;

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
    bad_phone: 'Nomor HP-nya belum benar. Isi nomor aktif format 08xxxxxxxxxx ya.',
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
  window.StikerSakurupiah = api;

  /* ================= DOM ================= */

  var cfg = window.STIKERKU_SUPABASE;
  var client = (cfg && window.supabase && window.supabase.createClient)
    ? window.supabase.createClient(cfg.url, cfg.anonKey)
    : null;
  var enabled = false;
  var gateway = 'sakurupiah'; // sakurupiah utama, midtrans/duitku cadangan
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

  var METHOD_ICONS = {
    qris: '▦', SP: '▦', gopay: 'G', DA: 'D', OV: 'O', SA: 'S', LA: 'L'
  };
  var PACKAGE_INFO = {
    '7d': { label: 'Premium 7 Hari', price: 'Rp4.500' },
    '30d': { label: 'Premium 30 Hari', price: 'Rp5.500' }
  };

  function renderSummary() {
    var info = PACKAGE_INFO[selectedPackage] || PACKAGE_INFO['30d'];
    var label = el('gw-summary-label');
    var total = el('gw-summary-total');
    if (label) label.textContent = info.label + ' · ' + methodLabel(selectedMethod);
    if (total) total.textContent = info.price;
    var btn = el('gw-pay-btn');
    if (btn && enabled && !busy) {
      btn.textContent = '⚡ Bayar ' + info.price + ' via ' + methodLabel(selectedMethod);
    }
  }

  function renderMethods() {
    var box = el('gw-methods');
    if (!box) return;
    box.innerHTML = METHODS.map(function (m) {
      var active = m.code === selectedMethod;
      return '<button type="button" class="gw-method' + (active ? ' gw-method-active' : '') +
        '" data-gw-method="' + m.code + '" aria-pressed="' + active + '">' +
        '<span class="gw-method-icon" aria-hidden="true">' + esc(METHOD_ICONS[m.code] || '💳') + '</span>' +
        '<span class="gw-method-text">' +
        '<span class="gw-method-label">' + esc(m.label) + '</span>' +
        '<span class="gw-method-hint">' + esc(m.hint) + '</span></span>' +
        '<span class="gw-check" aria-hidden="true">✓</span></button>';
    }).join('');
    Array.prototype.forEach.call(box.querySelectorAll('[data-gw-method]'), function (btn) {
      btn.addEventListener('click', function () {
        selectedMethod = btn.getAttribute('data-gw-method');
        renderMethods();
        renderSummary();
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

  function setNote(html, kind) {
    var note = el('gw-note');
    if (!note) return;
    note.innerHTML = html;
    note.classList.toggle('gw-note-success', kind === 'success');
    note.classList.toggle('gw-note-error', kind === 'error');
  }

  function applyEnabled() {
    var btn = el('gw-pay-btn');
    var picker = el('gw-picker');
    if (picker) picker.hidden = !enabled;
    if (btn) {
      btn.disabled = !enabled || busy;
      btn.textContent = busy
        ? '⏳ Membuat pembayaran…'
        : enabled
          ? '⚡ Bayar Otomatis — Premium Langsung Aktif'
          : '⚡ Bayar Otomatis — Segera Hadir';
    }
    if (enabled && !busy) renderSummary();
    var phoneBox = el('gw-phone-box');
    if (phoneBox) phoneBox.hidden = !(enabled && gateway === 'sakurupiah');
    if (!enabled) {
      setNote('Pembayaran otomatis QRIS (semua e-wallet & m-banking) sedang disiapkan. ' +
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

  // Sakurupiah jalur utama; Midtrans lalu Duitku hanya bila
  // Sakurupiah belum aktif.
  function loadStatus() {
    return fetchEnabled('/api/sakurupiah/status').then(function (sr) {
      if (sr) { gateway = 'sakurupiah'; enabled = true; return null; }
      return fetchEnabled('/api/midtrans/status').then(function (mt) {
        if (mt) {
          gateway = 'midtrans'; enabled = true;
          METHODS = METHODS_MIDTRANS; selectedMethod = 'qris'; renderMethods();
          return null;
        }
        return fetchEnabled('/api/duitku/status').then(function (dk) {
          gateway = dk ? 'duitku' : 'sakurupiah';
          enabled = dk;
          if (dk) {
            METHODS = METHODS_DUITKU;
            selectedMethod = 'SP';
            renderMethods();
          }
        });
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
      var phoneEl = el('gw-phone');
      var phone = phoneEl ? phoneEl.value.trim() : '';
      if (gateway === 'sakurupiah' && !/^(\+?62|0)8\d{7,12}$/.test(phone.replace(/[\s.\-()]/g, ''))) {
        toast('error', errorMessage('bad_phone'));
        if (phoneEl) phoneEl.focus();
        throw new Error('bad_phone');
      }
      return fetch('/api/' + gateway + '/create', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer ' + token
        },
        body: JSON.stringify({ packageId: selectedPackage, method: selectedMethod, phone: phone })
      }).then(function (r) { return r.json(); });
    }).then(function (data) {
      if (data && data.ok && data.paymentUrl) {
        try {
          window.localStorage.setItem('stikerku_gw_order', data.orderId || '');
          window.localStorage.setItem('stikerku_gw_gateway', gateway);
        } catch (e) { /* abaikan */ }
        setNote('Mengalihkan ke halaman pembayaran ' + esc(methodLabel(selectedMethod)) + '…');
        window.location.href = data.paymentUrl;
        return;
      }
      toast('error', errorMessage(data && data.error));
      if (data && data.error === 'not_configured') { enabled = false; }
    }).catch(function (err) {
      if (!err || (err.message !== 'not_logged_in' && err.message !== 'bad_phone')) {
        toast('error', errorMessage('gateway_unreachable'));
      }
    }).then(function () {
      busy = false;
      applyEnabled();
    });
  }

  // Kembali dari gateway (?sakurupiah=return / ?midtrans=return /
  // ?duitku=return): cek status ke server beberapa kali
  // karena notifikasi bisa tiba sesaat setelah redirect.
  function handleReturn() {
    var q = new URLSearchParams(window.location.search || '');
    var fromSakurupiah = q.get('sakurupiah') === 'return';
    var fromMidtrans = q.get('midtrans') === 'return';
    var fromDuitku = q.get('duitku') === 'return';
    // Tanpa parameter return pun, order tersimpan tetap dicek: webhook
    // gateway bisa tidak sampai, server merekonsiliasi langsung ke
    // gateway saat check ini dipanggil.
    if (!fromSakurupiah && !fromMidtrans && !fromDuitku) {
      try {
        if (!window.localStorage.getItem('stikerku_gw_order')) return;
        var savedGateway = window.localStorage.getItem('stikerku_gw_gateway');
        if (savedGateway) gateway = savedGateway;
      } catch (e) { return; }
    }
    if (fromMidtrans && !fromSakurupiah) gateway = 'midtrans';
    if (fromDuitku && !fromSakurupiah && !fromMidtrans) gateway = 'duitku';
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
              : ''), 'success');
          toast('success', statusText('approved'));
          if (window.StikerAuth && window.StikerAuth.syncPremium) {
            try { window.StikerAuth.syncPremium(); } catch (e) { /* abaikan */ }
          }
          try {
            window.localStorage.removeItem('stikerku_gw_order');
            window.localStorage.removeItem('stikerku_gw_gateway');
          } catch (e) { /* abaikan */ }
          return;
        }
        if (data.ok && (data.status === 'failed' || data.status === 'expired')) {
          setNote(esc(statusText(data.status)), 'error');
          return;
        }
        if (tries < 6) {
          setNote('Pembayaranmu sedang diproses… (' + tries + '/6)');
          setTimeout(check, 3000);
        } else {
          setNote('Status belum berubah. Kalau kamu sudah bayar, tunggu sebentar lalu muat ulang halaman ini ya — ' +
            'Premium aktif otomatis begitu pembayaran terkonfirmasi.' +
            (data.reconcile ? ' (kode: ' + esc(data.reconcile) + ')' : ''));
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
        renderSummary();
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
