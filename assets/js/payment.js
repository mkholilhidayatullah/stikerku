/* ============================================================================
 * STIKERKU.ID — payment.js
 * Pembayaran Premium via DANA (sisi pengguna), verifikasi MANUAL admin:
 * - Klik "Bayar via DANA" di kartu paket → RPC create_payment_invoice
 *   membuat invoice (nominal & harga selalu dari server/DB, tidak
 *   pernah dari halaman ini).
 * - Pengguna transfer ke nomor DANA admin (dari RPC
 *   get_payment_settings), lalu mengunggah screenshot bukti ke bucket
 *   privat 'payment-proofs' dan RPC submit_payment_proof mengubah
 *   status jadi pending_verification.
 * - Screenshot BUKAN bukti uang masuk: admin mencocokkan riwayat DANA
 *   dulu. Premium hanya aktif setelah admin menyetujui (approved),
 *   lalu halaman menyinkronkan status lewat StikerAuth.syncPremium().
 * ========================================================================== */
(function () {
  'use strict';

  /* ================= Fungsi murni (bisa dites di node) ================= */

  var MAX_PROOF_BYTES = 2 * 1024 * 1024; // 2MB, sama dengan batas bucket
  var MIME_TO_EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
  var EXT_TO_MIME = {
    jpg: 'image/jpeg', jpeg: 'image/jpeg',
    png: 'image/png', webp: 'image/webp'
  };

  // 5000 -> "Rp5.000" (pengelompokan manual, tidak tergantung locale).
  function formatRupiah(n) {
    var num = Number(n);
    if (!isFinite(num)) return 'Rp0';
    var neg = num < 0;
    var digits = String(Math.round(Math.abs(num)));
    var out = '';
    while (digits.length > 3) {
      out = '.' + digits.slice(-3) + out;
      digits = digits.slice(0, -3);
    }
    return (neg ? '-Rp' : 'Rp') + digits + out;
  }

  var STATUS_LABELS = {
    pending_payment: 'Menunggu Pembayaran',
    pending_verification: 'Menunggu Verifikasi Admin',
    approved: 'Disetujui — Premium Aktif',
    rejected: 'Ditolak Admin',
    expired: 'Kedaluwarsa',
    refunded: 'Dana Dikembalikan'
  };

  function statusLabel(status) {
    return STATUS_LABELS[status] || 'Status Tidak Dikenal';
  }

  function statusClass(status) {
    return STATUS_LABELS[status] ? 'pay-chip-' + status : 'pay-chip-unknown';
  }

  // Kenali tipe gambar dari magic bytes (bukan dari nama/MIME klaiman):
  // JPEG FF D8 FF · PNG 89 50 4E 47 · WebP "RIFF"...."WEBP".
  // Mengembalikan 'jpeg' | 'png' | 'webp' | null.
  function detectImageType(bytes) {
    if (!bytes || typeof bytes.length !== 'number') return null;
    if (bytes.length >= 3 &&
        bytes[0] === 0xFF && bytes[1] === 0xD8 && bytes[2] === 0xFF) return 'jpeg';
    if (bytes.length >= 4 &&
        bytes[0] === 0x89 && bytes[1] === 0x50 &&
        bytes[2] === 0x4E && bytes[3] === 0x47) return 'png';
    if (bytes.length >= 12 &&
        bytes[0] === 0x52 && bytes[1] === 0x49 && // R I
        bytes[2] === 0x46 && bytes[3] === 0x46 && // F F
        bytes[8] === 0x57 && bytes[9] === 0x45 && // W E
        bytes[10] === 0x42 && bytes[11] === 0x50) return 'webp'; // B P
    return null;
  }

  // Validasi metadata berkas bukti sebelum dibaca/diunggah.
  // meta: {type, size, name?} → {ok:true, ext, mime} | {ok:false, code, error}
  function validateProofMeta(meta) {
    meta = meta || {};
    var type = String(meta.type || '').toLowerCase();
    var size = Number(meta.size);
    if (!MIME_TO_EXT[type]) {
      return { ok: false, code: 'bad_type',
        error: 'Bukti harus berupa gambar JPG, PNG, atau WebP ya.' };
    }
    if (!isFinite(size) || size <= 0) {
      return { ok: false, code: 'empty',
        error: 'Berkas buktinya kosong atau tidak terbaca. Pilih screenshot lain ya.' };
    }
    if (size > MAX_PROOF_BYTES) {
      return { ok: false, code: 'too_large',
        error: 'Ukuran bukti maksimal 2 MB. Kecilkan dulu screenshot-nya ya.' };
    }
    if (meta.name) {
      var m = /\.([a-z0-9]+)$/i.exec(String(meta.name).trim());
      var extMime = m ? EXT_TO_MIME[m[1].toLowerCase()] : null;
      if (!extMime || extMime !== type) {
        return { ok: false, code: 'bad_ext',
          error: 'Ekstensi berkas tidak cocok dengan isinya. Pakai screenshot JPG/PNG/WebP asli ya.' };
      }
    }
    return { ok: true, ext: MIME_TO_EXT[type], mime: type };
  }

  // Escape SEMUA teks dari server sebelum masuk innerHTML.
  function esc(v) {
    return String(v == null ? '' : v)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  var ERROR_MESSAGES = {
    not_logged_in: 'Sesi loginmu berakhir. Login Google lagi ya, lalu ulangi.',
    package_not_found: 'Paket itu tidak tersedia lagi. Muat ulang halaman ini ya.',
    payment_not_configured: 'Pembayaran DANA belum diaktifkan admin, hubungi via WhatsApp ya.',
    rate_limited: 'Terlalu sering membuat invoice. Tunggu sebentar lalu coba lagi ya.',
    too_many_pending: 'Kamu masih punya invoice yang belum selesai. Selesaikan atau tunggu kedaluwarsa dulu ya.',
    invalid_status: 'Invoice ini sudah tidak bisa diubah statusnya. Perbarui status untuk melihat yang terbaru.',
    invoice_expired: 'Invoice ini sudah kedaluwarsa. Buat invoice baru dari kartu paket di atas ya.',
    invalid_proof_path: 'Bukti gagal terdaftar di server. Coba kirim ulang ya.',
    not_found: 'Invoice tidak ditemukan. Perbarui status ya.'
  };

  function errorMessage(code, fallback) {
    return ERROR_MESSAGES[code] || fallback ||
      'Ada gangguan saat menghubungi server. Coba lagi sebentar ya.';
  }

  /* ================= Keadaan & klien Supabase ================= */

  var hasDom = typeof document !== 'undefined' && typeof window !== 'undefined';
  var cfg = hasDom ? window.STIKERKU_SUPABASE : null;
  var client = null;
  if (cfg && window.supabase && window.supabase.createClient) {
    // Pola sama persis dengan auth.js (implicit, hash ditangani manual
    // di sana; sesi terbaca dari penyimpanan yang sama).
    client = window.supabase.createClient(cfg.url, cfg.anonKey, {
      auth: { flowType: 'implicit', detectSessionInUrl: false, persistSession: true }
    });
  }

  var currentUser = null;
  var invoices = [];
  var settings = null;
  var qrUrl = null;
  var qrPathLoaded = null;
  var busy = false;        // kunci anti dobel klik (beli/kirim/perbarui)
  var approvedSyncedFor = null; // id invoice approved yang sudah di-toast sesi ini

  function el(id) { return hasDom ? document.getElementById(id) : null; }

  function toast(type, msg) {
    if (hasDom && window.StikerUI) window.StikerUI.toast(type, msg);
  }

  function fmtDateTime(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    try {
      return d.toLocaleString('id-ID', {
        day: 'numeric', month: 'long', year: 'numeric',
        hour: '2-digit', minute: '2-digit'
      }) + ' WIB';
    } catch (e) { return d.toISOString(); }
  }

  function fmtDate(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    try {
      return d.toLocaleDateString('id-ID',
        { day: 'numeric', month: 'long', year: 'numeric' });
    } catch (e) { return ''; }
  }

  function withTimeout(promise, ms) {
    return Promise.race([
      promise,
      new Promise(function (_resolve, reject) {
        setTimeout(function () { reject(new Error('timeout')); }, ms);
      })
    ]);
  }

  /* ================= Sesi (pola auth.js) ================= */

  // getSession dulu; bila kosong, pulihkan dari cadangan
  // 'stikerku_auth_backup' + setSession (supabase-js kadang menghapus
  // sesinya sendiri bila refresh gagal — login sah tidak boleh hilang).
  function resolveSession() {
    if (!client) return Promise.resolve(null);
    return withTimeout(client.auth.getSession(), 8000).then(function (res) {
      var session = res && res.data && res.data.session;
      if (session && session.user) {
        currentUser = session.user;
        return currentUser;
      }
      return restoreBackup();
    }).catch(function () { return restoreBackup(); });
  }

  function restoreBackup() {
    try {
      var raw = window.localStorage.getItem('stikerku_auth_backup');
      if (!raw) { currentUser = null; return Promise.resolve(null); }
      var b = JSON.parse(raw);
      if (!b || !b.access_token || !b.refresh_token || !b.user) {
        currentUser = null;
        return Promise.resolve(null);
      }
      if (b.expires_at && b.expires_at * 1000 < Date.now()) {
        window.localStorage.removeItem('stikerku_auth_backup');
        currentUser = null;
        return Promise.resolve(null);
      }
      currentUser = b.user;
      // Kukuhkan sesi ke klien ini agar RPC/storage membawa tokennya.
      // Hasilnya tidak ditunggu untuk tampilan; RPC yang menentukan.
      return withTimeout(client.auth.setSession({
        access_token: b.access_token, refresh_token: b.refresh_token
      }), 8000).then(function (res) {
        var session = res && res.data && res.data.session;
        if (session && session.user) currentUser = session.user;
        return currentUser;
      }).catch(function () { return currentUser; });
    } catch (e) {
      currentUser = null;
      return Promise.resolve(null);
    }
  }

  /* ================= Data dari server ================= */

  // Harga kartu disinkronkan dari DB (premium_packages aktif bisa
  // dibaca publik). Gagal termuat → harga statis awal tetap tampil dan
  // nominal invoice tetap ditentukan server saat invoice dibuat.
  function loadPackages() {
    if (!client) return Promise.resolve();
    return client.from('premium_packages')
      .select('id,name,price_idr,duration_days,is_active,sort_order')
      .eq('is_active', true)
      .order('sort_order', { ascending: true })
      .then(function (res) {
        if (res.error || !res.data) return;
        var seen = {};
        res.data.forEach(function (pkg) {
          if (!pkg || !pkg.id) return;
          seen[pkg.id] = true;
          var priceEl = el('price-amount-' + pkg.id);
          if (priceEl && isFinite(Number(pkg.price_idr))) {
            priceEl.textContent = formatRupiah(pkg.price_idr);
          }
        });
        // Paket yang tidak ada di daftar aktif = sedang tidak dijual:
        // matikan tombolnya agar tidak membuat invoice yang pasti gagal.
        ['7d', '30d'].forEach(function (id) {
          if (seen[id]) return;
          var btn = document.querySelector('[data-buy-package="' + id + '"]');
          if (btn) {
            btn.disabled = true;
            btn.dataset.payUnavailable = '1';
            btn.textContent = 'Paket Belum Tersedia';
          }
        });
      }).catch(function () { /* harga statis tetap tampil */ });
  }

  function loadSettings() {
    if (!client || !currentUser) return Promise.resolve();
    return client.rpc('get_payment_settings').then(function (res) {
      var data = res && res.data;
      if (res.error || !data || !data.ok || !data.settings) {
        settings = null;
        return;
      }
      settings = data.settings;
      if (settings.qr_path && settings.qr_path !== qrPathLoaded) {
        qrPathLoaded = settings.qr_path;
        qrUrl = null;
        return client.storage.from('payment-assets')
          .createSignedUrl(settings.qr_path, 3600)
          .then(function (sres) {
            if (sres && !sres.error && sres.data && sres.data.signedUrl) {
              qrUrl = sres.data.signedUrl;
            }
          }).catch(function () { /* QR opsional, nomor tetap tampil */ });
      }
    }).catch(function () { settings = null; });
  }

  function loadInvoices() {
    if (!client || !currentUser) return Promise.resolve();
    return client.rpc('list_my_invoices').then(function (res) {
      var data = res && res.data;
      if (res.error || !data || !data.ok || !Array.isArray(data.invoices)) {
        invoices = [];
        return;
      }
      invoices = data.invoices;
      handleApproved();
    }).catch(function () { invoices = []; });
  }

  // Invoice aktif = pending terakhir; bila tidak ada, invoice terbaru
  // (approved/rejected/expired) tetap ditampilkan agar hasilnya jelas.
  function activeInvoice() {
    for (var i = 0; i < invoices.length; i++) {
      var s = invoices[i] && invoices[i].status;
      if (s === 'pending_payment' || s === 'pending_verification') return invoices[i];
    }
    return invoices.length ? invoices[0] : null;
  }

  // Approved terdeteksi → sinkronkan Premium akun + toast sekali per
  // invoice (ditandai lokal agar tidak berulang tiap muat halaman).
  function handleApproved() {
    var approved = null;
    for (var i = 0; i < invoices.length; i++) {
      if (invoices[i] && invoices[i].status === 'approved') { approved = invoices[i]; break; }
    }
    if (!approved) return;
    if (window.StikerAuth && window.StikerAuth.syncPremium) {
      try { window.StikerAuth.syncPremium(); } catch (e) { /* abaikan */ }
    }
    if (approvedSyncedFor === approved.id) return;
    approvedSyncedFor = approved.id;
    var seenKey = 'stikerku_pay_approved_seen';
    try {
      if (window.localStorage.getItem(seenKey) === String(approved.id)) return;
      window.localStorage.setItem(seenKey, String(approved.id));
    } catch (e) { /* tetap toast */ }
    toast('success', '🎉 Pembayaran disetujui admin! Premium-mu aktif' +
      (approved.premium_expires_at
        ? ' sampai ' + fmtDate(approved.premium_expires_at) : '') + '.');
  }

  /* ================= Render ================= */

  function chipHtml(status) {
    return '<span class="pay-chip ' + statusClass(status) + '">' +
      esc(statusLabel(status)) + '</span>';
  }

  function setBusy(on) {
    busy = !!on;
    if (!hasDom) return;
    var btns = document.querySelectorAll(
      '[data-buy-package], #pay-submit-btn, #pay-refresh-btn');
    Array.prototype.forEach.call(btns, function (b) {
      if (b.dataset.payUnavailable === '1') return;
      b.disabled = busy;
    });
  }

  function render() {
    if (!hasDom) return;
    var loginNote = el('pay-login-note');
    var activeBox = el('pay-active');
    var historyBox = el('pay-history');
    var refreshBtn = el('pay-refresh-btn');
    if (!loginNote || !activeBox || !historyBox) return;

    if (!client) {
      loginNote.hidden = false;
      loginNote.innerHTML = '<p class="pay-note">⚠️ Layanan pembayaran belum ' +
        'termuat (koneksi/CDN bermasalah). Periksa koneksimu lalu muat ulang ' +
        'halaman ini ya — atau hubungi admin lewat WhatsApp.</p>';
      activeBox.hidden = true;
      historyBox.hidden = true;
      if (refreshBtn) refreshBtn.hidden = true;
      return;
    }

    if (!currentUser) {
      loginNote.hidden = false;
      loginNote.innerHTML =
        '<p class="pay-note">🔐 <strong>Login Google dulu ya</strong> — Premium ' +
        'hasil pembayaran menempel ke akunmu, jadi aman walau ganti HP.</p>' +
        '<button class="btn btn-primary btn-block" type="button" ' +
        'id="pay-goto-login-btn">Login di Panel Akun</button>';
      activeBox.hidden = true;
      historyBox.hidden = true;
      if (refreshBtn) refreshBtn.hidden = true;
      var gotoBtn = el('pay-goto-login-btn');
      if (gotoBtn) gotoBtn.addEventListener('click', scrollToAccount);
      return;
    }

    loginNote.hidden = true;
    if (refreshBtn) refreshBtn.hidden = false;
    renderActive(activeBox);
    renderHistory(historyBox);
    schedulePoll();
  }

  function scrollToAccount() {
    var panel = el('account-panel');
    if (panel) {
      panel.hidden = false;
      panel.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    var loginBtn = el('account-login-btn');
    setTimeout(function () { if (loginBtn) loginBtn.focus(); }, 600);
  }

  function renderActive(box) {
    var inv = activeInvoice();
    if (!inv) {
      box.hidden = false;
      box.innerHTML = '<p class="pay-note">Belum ada invoice. Pilih paket ' +
        '7 hari atau 30 hari di kartu atas, lalu klik ' +
        '<strong>💳 Bayar via DANA</strong> ya.</p>';
      return;
    }
    box.hidden = false;

    var html = '';
    html += '<div class="pay-invoice-head">' +
      '<div><p class="pay-invoice-label">Kode Invoice</p>' +
      '<p class="pay-invoice-code">' + esc(inv.invoice_code || '-') + '</p></div>' +
      chipHtml(inv.status) + '</div>';

    html += '<div class="pay-amount-box">' +
      '<p class="pay-invoice-label">Paket</p>' +
      '<p class="pay-package-name">' + esc(inv.package_name || 'Premium') +
      (inv.duration_days ? ' · ' + esc(inv.duration_days) + ' hari' : '') + '</p>' +
      '<p class="pay-invoice-label" style="margin-top:10px">Nominal yang harus ditransfer (persis)</p>' +
      '<div class="pay-amount-row"><p class="pay-amount">' +
      esc(formatRupiah(inv.amount_idr)) + '</p>' +
      '<button class="btn btn-ghost btn-small" type="button" data-pay-copy="' +
      esc(String(Math.round(Number(inv.amount_idr) || 0))) +
      '" data-pay-copy-label="Nominal">📋 Salin Nominal</button></div></div>';

    if (inv.status === 'pending_payment') {
      html += renderPayInstructions(inv);
      html += renderProofForm(inv);
    } else if (inv.status === 'pending_verification') {
      html += '<div class="pay-status-box"><p>⏳ <strong>Bukti sudah terkirim' +
        (inv.proof_uploaded_at ? ' ' + esc(fmtDateTime(inv.proof_uploaded_at)) : '') +
        '.</strong> Admin sedang mencocokkan transfermu dengan riwayat DANA. ' +
        'Jangan transfer lagi ya — tunggu hasil verifikasinya di sini.</p>' +
        (inv.reference_number
          ? '<p class="pay-note">Nomor referensi: <strong>' +
            esc(inv.reference_number) + '</strong></p>' : '') +
        '<p class="pay-note">Klik <strong>Perbarui Status</strong> untuk ' +
        'mengecek apakah sudah disetujui.</p></div>';
    } else if (inv.status === 'approved') {
      html += '<div class="pay-status-box pay-status-ok"><p>🎉 <strong>' +
        'Pembayaran disetujui — Premium-mu aktif!</strong>' +
        (inv.premium_expires_at
          ? ' Berlaku sampai <strong>' + esc(fmtDate(inv.premium_expires_at)) +
            '</strong>.' : '') +
        ' Status menempel ke akun Google-mu.</p></div>';
    } else if (inv.status === 'rejected') {
      html += '<div class="pay-status-box pay-status-bad"><p>❌ <strong>' +
        'Pembayaran ditolak admin.</strong> Transfer tidak ditemukan/tidak ' +
        'cocok di riwayat DANA.</p>' +
        (inv.admin_note
          ? '<p class="pay-note">Catatan admin: ' + esc(inv.admin_note) + '</p>' : '') +
        '<p class="pay-note">Kalau kamu merasa sudah transfer dengan benar, ' +
        'hubungi admin lewat WhatsApp sambil menyebut kode invoice di atas. ' +
        'Untuk mencoba lagi, buat invoice baru dari kartu paket.</p></div>';
    } else if (inv.status === 'expired') {
      html += '<div class="pay-status-box"><p>⌛ <strong>Invoice ini ' +
        'kedaluwarsa</strong> karena belum dibayar sampai batas waktunya. ' +
        'Buat invoice baru dari kartu paket di atas ya — jangan transfer ' +
        'ke invoice lama ini.</p></div>';
    } else if (inv.status === 'refunded') {
      html += '<div class="pay-status-box"><p>↩️ <strong>Dana untuk invoice ' +
        'ini sudah dikembalikan.</strong>' +
        (inv.admin_note
          ? ' Catatan admin: ' + esc(inv.admin_note) : '') + '</p></div>';
    }

    box.innerHTML = html;
    bindActiveActions(box, inv);
  }

  function renderPayInstructions(inv) {
    var html = '';
    if (!settings || settings.is_enabled === false || !settings.dana_number) {
      html += '<div class="pay-status-box"><p>⚠️ ' +
        esc(errorMessage('payment_not_configured')) + '</p></div>';
    } else {
      html += '<div class="pay-dana-box">' +
        '<p class="pay-invoice-label">Transfer ke DANA</p>' +
        '<div class="pay-amount-row"><p class="pay-dana-number">' +
        esc(settings.dana_number) + '</p>' +
        '<button class="btn btn-ghost btn-small" type="button" data-pay-copy="' +
        esc(settings.dana_number) +
        '" data-pay-copy-label="Nomor DANA">📋 Salin Nomor</button></div>' +
        (settings.dana_name
          ? '<p class="pay-note">Atas nama: <strong>' +
            esc(settings.dana_name) + '</strong> — pastikan nama ini muncul ' +
            'di aplikasi DANA sebelum transfer ya.</p>' : '') +
        (qrUrl
          ? '<div class="pay-qr-wrap"><img class="pay-qr" src="' + esc(qrUrl) +
            '" alt="Kode QR DANA admin StikerKu">' +
            '<p class="pay-note">Atau pindai QR ini dari aplikasi DANA.</p></div>'
          : '') +
        (settings.instructions
          ? '<p class="pay-instructions">' + esc(settings.instructions) + '</p>'
          : '') +
        '</div>';
    }
    if (inv.expires_at) {
      html += '<p class="pay-deadline">⏰ Batas waktu bayar: <strong>' +
        esc(fmtDateTime(inv.expires_at)) + '</strong>. Lewat dari itu invoice ' +
        'kedaluwarsa dan harus buat baru.</p>';
    }
    html += '<ol class="pay-steps">' +
      '<li>Transfer <strong>persis ' + esc(formatRupiah(inv.amount_idr)) +
      '</strong> ke nomor DANA di atas.</li>' +
      '<li>Screenshot bukti transfernya.</li>' +
      '<li>Unggah screenshot itu di form bawah ini.</li>' +
      '<li>Admin mencocokkan dengan riwayat DANA — setelah disetujui, ' +
      'Premium aktif otomatis di akunmu.</li></ol>';
    return html;
  }

  function renderProofForm(inv) {
    return '<form class="pay-proof-form" id="pay-proof-form">' +
      '<h4>📤 Kirim Bukti Transfer</h4>' +
      '<label class="pay-field"><span>Screenshot bukti transfer ' +
      '(JPG/PNG/WebP, maks 2 MB)</span>' +
      '<input class="pay-file-input" id="pay-proof-file" type="file" ' +
      'accept="image/jpeg,image/png,image/webp"></label>' +
      '<label class="pay-field"><span>Nomor referensi / ID transaksi ' +
      '(opsional, dari detail transfer DANA)</span>' +
      '<input class="pay-text-input" id="pay-proof-ref" type="text" ' +
      'maxlength="64" autocomplete="off" placeholder="Contoh: 20261216..."></label>' +
      '<button class="btn btn-primary btn-block" type="submit" ' +
      'id="pay-submit-btn">Kirim Bukti</button>' +
      '<p class="pay-note">Screenshot saja belum membuktikan uang masuk — ' +
      'admin tetap mencocokkannya dengan riwayat DANA. Bukti palsu akan ditolak.</p>' +
      '</form>';
  }

  function renderHistory(box) {
    if (!invoices.length) { box.hidden = true; box.innerHTML = ''; return; }
    box.hidden = false;
    var html = '<h4 class="pay-history-title">🧾 Riwayat Invoice Kamu</h4>' +
      '<ul class="pay-history-list">';
    invoices.forEach(function (inv) {
      if (!inv) return;
      html += '<li class="pay-history-item">' +
        '<div class="pay-history-main">' +
        '<p class="pay-history-code">' + esc(inv.invoice_code || '-') + '</p>' +
        '<p class="pay-note">' + esc(inv.package_name || 'Premium') +
        (inv.duration_days ? ' · ' + esc(inv.duration_days) + ' hari' : '') +
        ' · ' + esc(formatRupiah(inv.amount_idr)) +
        (inv.created_at ? ' · ' + esc(fmtDate(inv.created_at)) : '') + '</p>' +
        (inv.status === 'approved' && inv.premium_expires_at
          ? '<p class="pay-note">⭐ Premium berlaku sampai ' +
            esc(fmtDate(inv.premium_expires_at)) + '</p>' : '') +
        (inv.status === 'rejected' && inv.admin_note
          ? '<p class="pay-note">Catatan admin: ' + esc(inv.admin_note) + '</p>' : '') +
        '</div>' + chipHtml(inv.status) + '</li>';
    });
    html += '</ul>';
    box.innerHTML = html;
  }

  /* ================= Aksi ================= */

  function copyText(text, label) {
    var done = function () { toast('success', '📋 ' + label + ' tersalin: ' + text); };
    var fail = function () {
      toast('error', 'Gagal menyalin otomatis — salin manual ya: ' + text);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(function () {
        fallbackCopy(text) ? done() : fail();
      });
    } else {
      fallbackCopy(text) ? done() : fail();
    }
  }

  function fallbackCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      var ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return !!ok;
    } catch (e) { return false; }
  }

  function bindActiveActions(box, inv) {
    Array.prototype.forEach.call(
      box.querySelectorAll('[data-pay-copy]'), function (btn) {
        btn.addEventListener('click', function () {
          copyText(btn.getAttribute('data-pay-copy') || '',
            btn.getAttribute('data-pay-copy-label') || 'Teks');
        });
      });
    var form = el('pay-proof-form');
    if (form) {
      form.addEventListener('submit', function (ev) {
        ev.preventDefault();
        submitProof(inv);
      });
    }
  }

  function refresh(scroll) {
    if (!client || busy) return Promise.resolve();
    setBusy(true);
    return resolveSession().then(function (user) {
      if (!user) { render(); return null; }
      return Promise.all([loadSettings(), loadInvoices()]).then(function () {
        render();
        if (scroll) {
          var section = el('bayar');
          if (section) section.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      });
    }).catch(function () {
      render();
    }).then(function () { setBusy(false); });
  }

  // Selagi menunggu verifikasi, cek berkala (30 dtk) agar persetujuan
  // admin langsung terasa tanpa pengguna menekan apa pun.
  var pollTimer = null;
  function schedulePoll() {
    if (pollTimer) { clearTimeout(pollTimer); pollTimer = null; }
    var inv = activeInvoice();
    if (!currentUser || !inv || inv.status !== 'pending_verification') return;
    pollTimer = setTimeout(function () {
      if (document.visibilityState === 'visible' && !busy) refresh(false);
      else schedulePoll();
    }, 30000);
  }

  function buy(packageId) {
    if (busy) return;
    if (!client) {
      toast('error', 'Layanan pembayaran belum termuat. Muat ulang halaman ini ya.');
      return;
    }
    setBusy(true);
    resolveSession().then(function (user) {
      if (!user) {
        setBusy(false);
        render();
        toast('error', 'Login Google dulu ya — Premium hasil pembayaran ' +
          'menempel ke akunmu.');
        scrollToAccount();
        return null;
      }
      return client.rpc('create_payment_invoice', { p_package_id: packageId })
        .then(function (res) {
          var data = res && res.data;
          if (res.error || !data || !data.ok || !data.invoice) {
            setBusy(false);
            toast('error', errorMessage(data && data.error,
              'Invoice gagal dibuat. Coba lagi sebentar ya.'));
            // Keadaan mungkin berubah di server (mis. invoice pending
            // lain) — segarkan tampilan agar pengguna melihatnya.
            refresh(false);
            return null;
          }
          toast('success', '🧾 Invoice ' + (data.invoice.invoice_code || '') +
            ' dibuat. Transfer persis ' + formatRupiah(data.invoice.amount_idr) +
            ' ke DANA di bawah ini ya.');
          setBusy(false);
          return refresh(true);
        });
    }).catch(function () {
      setBusy(false);
      toast('error', 'Gagal menghubungi server. Periksa koneksimu lalu coba lagi ya.');
    });
  }

  function randomHex(bytes) {
    var arr = new Uint8Array(bytes);
    if (window.crypto && window.crypto.getRandomValues) {
      window.crypto.getRandomValues(arr);
    } else {
      for (var i = 0; i < bytes; i++) arr[i] = Math.floor(Math.random() * 256);
    }
    var out = '';
    for (var j = 0; j < arr.length; j++) {
      out += ('0' + arr[j].toString(16)).slice(-2);
    }
    return out;
  }

  function submitProof(inv) {
    if (busy || !inv) return;
    var fileInput = el('pay-proof-file');
    var refInput = el('pay-proof-ref');
    var file = fileInput && fileInput.files && fileInput.files[0];
    if (!file) {
      toast('error', 'Pilih screenshot bukti transfer dulu ya.');
      if (fileInput) fileInput.focus();
      return;
    }
    var meta = validateProofMeta({ type: file.type, size: file.size, name: file.name });
    if (!meta.ok) { toast('error', meta.error); return; }
    var reference = refInput ? refInput.value.trim().slice(0, 64) : '';

    setBusy(true);
    var submitBtn = el('pay-submit-btn');
    if (submitBtn) submitBtn.textContent = 'Memeriksa bukti…';

    // Magic bytes: isi berkas harus benar-benar gambar sesuai klaimnya,
    // bukan berkas lain yang diganti namanya.
    file.slice(0, 12).arrayBuffer().then(function (buf) {
      var detected = detectImageType(new Uint8Array(buf));
      var detectedMime = detected === 'jpeg' ? 'image/jpeg'
        : detected === 'png' ? 'image/png'
        : detected === 'webp' ? 'image/webp' : null;
      if (!detectedMime || detectedMime !== meta.mime) {
        throw { payError: 'Isi berkas ini bukan gambar JPG/PNG/WebP yang ' +
          'valid. Pakai screenshot asli dari aplikasi DANA ya.' };
      }
      return resolveSession();
    }).then(function (user) {
      if (!user || !user.id) {
        throw { payError: errorMessage('not_logged_in') };
      }
      if (submitBtn) submitBtn.textContent = 'Mengunggah bukti…';
      var path = user.id + '/' + inv.id + '-' + randomHex(8) + '.' + meta.ext;
      return client.storage.from('payment-proofs').upload(path, file, {
        contentType: meta.mime, upsert: false
      }).then(function (ures) {
        if (ures.error) {
          throw { payError: 'Bukti gagal diunggah. Periksa koneksimu ' +
            'lalu coba lagi ya.' };
        }
        if (submitBtn) submitBtn.textContent = 'Mendaftarkan bukti…';
        return client.rpc('submit_payment_proof', {
          p_invoice_id: inv.id,
          p_proof_path: path,
          p_reference_number: reference || null
        });
      });
    }).then(function (res) {
      var data = res && res.data;
      if (res.error || !data || !data.ok) {
        throw { payError: errorMessage(data && data.error,
          'Bukti gagal didaftarkan. Coba kirim ulang ya.'), payRefresh: true };
      }
      setBusy(false);
      toast('success', '📤 Bukti terkirim! Admin akan mencocokkannya ' +
        'dengan riwayat DANA. Premium aktif setelah disetujui ya.');
      return refresh(true);
    }).catch(function (err) {
      setBusy(false);
      if (submitBtn) submitBtn.textContent = 'Kirim Bukti';
      toast('error', (err && err.payError) ||
        'Gagal mengirim bukti. Periksa koneksimu lalu coba lagi ya.');
      // Hanya segarkan bila server menolak (status mungkin berubah);
      // galat lokal/jaringan tidak menghapus pilihan berkas pengguna.
      if (err && err.payRefresh) refresh(false);
    });
  }

  /* ================= Inisialisasi ================= */

  function init() {
    Array.prototype.forEach.call(
      document.querySelectorAll('[data-buy-package]'), function (btn) {
        btn.addEventListener('click', function () {
          buy(btn.getAttribute('data-buy-package'));
        });
      });
    var refreshBtn = el('pay-refresh-btn');
    if (refreshBtn) {
      refreshBtn.addEventListener('click', function () {
        refresh(false).then(function () {
          if (currentUser) toast('success', 'Status pembayaran diperbarui.');
        });
      });
    }
    loadPackages();
    render(); // keadaan awal (belum login / memuat) sebelum sesi terbaca
    refresh(false);
    if (client) {
      // Login selesai (mis. baru kembali dari Google) → muat data bayar.
      client.auth.onAuthStateChange(function (event, session) {
        if (session && session.user) {
          var changed = !currentUser || currentUser.id !== session.user.id;
          currentUser = session.user;
          if (changed) refresh(false);
        } else if (event === 'SIGNED_OUT') {
          currentUser = null;
          invoices = [];
          settings = null;
          render();
        }
      });
    }
  }

  if (hasDom) {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', init);
    } else init();
  }

  if (typeof window !== 'undefined') {
    window.StikerPayment = {
      refresh: function () { return refresh(false); },
      _test: {
        formatRupiah: formatRupiah,
        statusLabel: statusLabel,
        statusClass: statusClass,
        validateProofMeta: validateProofMeta,
        detectImageType: detectImageType,
        esc: esc,
        errorMessage: errorMessage
      }
    };
  }
})();
