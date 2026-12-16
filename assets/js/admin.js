/* ============================================================================
 * STIKERKU.ID — admin.js (Super Admin)
 * Panel pemilik: statistik, pembayaran Premium DANA (verifikasi manual),
 * pengaturan DANA + paket, log tindakan admin, pengguna, Premium per
 * pengguna, kode premium, stiker terbaru + pembuatnya, moderasi galeri,
 * pengumuman web, ekspor CSV.
 * Keamanan ditegakkan SERVER: semua data lewat RPC Supabase yang
 * memeriksa assert_admin() — bukan admin = ditolak, apa pun tampilan ini.
 * ========================================================================== */
(function () {
  'use strict';

  function el(id) { return document.getElementById(id); }
  var cfg = window.STIKERKU_SUPABASE;
  if (!cfg || !window.supabase || !window.supabase.createClient) {
    // CDN Supabase gagal termuat: gate tidak boleh macet di
    // "Memeriksa akses…" — tampilkan alasannya + tombol yang merespons.
    var showGateFallback = function () {
      var msg = 'Layanan login belum termuat (koneksi/CDN bermasalah). ' +
        'Periksa koneksi internetmu lalu muat ulang halaman ini ya.';
      if (el('admin-gate')) el('admin-gate').hidden = false;
      if (el('admin-panel')) el('admin-panel').hidden = true;
      if (el('admin-gate-title')) el('admin-gate-title').textContent = 'Login belum bisa dimuat 🙏';
      if (el('admin-gate-desc')) el('admin-gate-desc').textContent = msg;
      var btn = el('admin-login-btn');
      if (btn) {
        btn.hidden = false;
        btn.addEventListener('click', function () {
          if (window.StikerUI) window.StikerUI.toast('error', msg);
        });
      }
    };
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', showGateFallback);
    } else showGateFallback();
    return;
  }
  var client = window.supabase.createClient(cfg.url, cfg.anonKey, {
    auth: { flowType: 'implicit', detectSessionInUrl: false, persistSession: true }
  });

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function fmtDateTime(iso) {
    if (!iso) return '—';
    try {
      return new Date(iso).toLocaleString('id-ID', {
        day: 'numeric', month: 'short', year: 'numeric',
        hour: '2-digit', minute: '2-digit'
      });
    } catch (e) { return iso; }
  }
  function fmtDate(iso) {
    if (!iso) return '—';
    try {
      return new Date(iso).toLocaleDateString('id-ID', {
        day: 'numeric', month: 'short', year: 'numeric'
      });
    } catch (e) { return iso; }
  }
  function toast(kind, msg) {
    if (window.StikerUI) window.StikerUI.toast(kind, msg);
  }

  var usersCache = [];

  function gate(title, desc, showLogin) {
    el('admin-gate').hidden = false;
    el('admin-panel').hidden = true;
    el('admin-gate-title').textContent = title;
    el('admin-gate-desc').textContent = desc;
    el('admin-login-btn').hidden = !showLogin;
  }

  function rpc(name, args) {
    return client.rpc(name, args || {}).then(function (res) {
      if (res.error) throw res.error;
      return res.data;
    });
  }

  function statCard(label, value) {
    return '<div class="admin-stat"><strong>' + esc(value) + '</strong><span>' + esc(label) + '</span></div>';
  }

  function loadOverview() {
    return rpc('admin_overview').then(function (d) {
      el('admin-stats').innerHTML =
        statCard('Total pengguna', d.total_users) +
        statCard('Premium aktif', d.premium_active) +
        statCard('Pengguna baru 7 hari', d.new_users_7d) +
        statCard('Kode total', d.codes_total) +
        statCard('Kode terpakai', d.codes_used) +
        statCard('Kode belum terpakai', d.codes_unused) +
        statCard('Stiker tercatat', d.stickers_recorded);
    });
  }

  function premiumCell(u) {
    if (u.premium_expires_at && Date.parse(u.premium_expires_at) > Date.now()) {
      return '⭐ sampai ' + fmtDate(u.premium_expires_at);
    }
    return 'Gratis';
  }

  function renderUsers(users) {
    usersCache = users || [];
    var html = '<thead><tr><th>Pengguna</th><th>Bergabung</th><th>Status</th><th>Stiker</th><th>Aksi Premium</th></tr></thead><tbody>';
    if (!usersCache.length) {
      html += '<tr><td colspan="5">Belum ada pengguna yang cocok.</td></tr>';
    }
    usersCache.forEach(function (u) {
      html += '<tr>' +
        '<td><strong>' + esc(u.name || '—') + '</strong><br><span class="admin-dim">' + esc(u.email) + '</span></td>' +
        '<td>' + esc(fmtDate(u.joined_at)) + '</td>' +
        '<td>' + esc(premiumCell(u)) + '</td>' +
        '<td>' + esc(u.stickers_made || 0) + '</td>' +
        '<td class="admin-actions">' +
          '<button class="btn btn-small" data-act="grant" data-days="7" data-uid="' + esc(u.user_id) + '">+7 hari</button>' +
          '<button class="btn btn-small" data-act="grant" data-days="30" data-uid="' + esc(u.user_id) + '">+30 hari</button>' +
          '<button class="btn btn-small btn-ghost" data-act="revoke" data-uid="' + esc(u.user_id) + '">Cabut</button>' +
        '</td></tr>';
    });
    el('admin-users-table').innerHTML = html + '</tbody>';
  }

  function loadUsers() {
    var q = el('admin-user-search').value.trim();
    return rpc('admin_list_users', { p_search: q, p_limit: 200 }).then(renderUsers);
  }

  function renderCodes(codes) {
    var html = '<thead><tr><th>Kode</th><th>Durasi</th><th>Status</th><th>Dibuat</th></tr></thead><tbody>';
    if (!codes || !codes.length) html += '<tr><td colspan="4">Belum ada kode.</td></tr>';
    (codes || []).forEach(function (c) {
      html += '<tr><td><code>' + esc(c.code) + '</code></td>' +
        '<td>' + esc(c.days) + ' hari</td>' +
        '<td>' + (c.used_by
          ? 'Terpakai: ' + esc(c.used_by) + (c.used_until ? ' (s.d. ' + esc(fmtDate(c.used_until)) + ')' : '')
          : 'Belum terpakai') + '</td>' +
        '<td>' + esc(fmtDate(c.created_at)) + '</td></tr>';
    });
    el('admin-codes-table').innerHTML = html + '</tbody>';
  }

  function loadCodes() {
    return rpc('admin_list_codes').then(renderCodes);
  }

  var KIND_LABEL = {
    video: '🎬 Video', photo: '🖼️ Foto', text: '🔤 Teks', link: '🔗 Tautan',
    tts: '🗣️ Suara dari Tulisan', emoji: '😍 Emoji Mix'
  };

  function renderStickers(rows) {
    var html = '<thead><tr><th>Pembuat</th><th>Jenis</th><th>Dibuat</th><th>Status</th></tr></thead><tbody>';
    if (!rows || !rows.length) {
      html += '<tr><td colspan="4">Belum ada catatan stiker. Stiker baru dari pengguna yang login akan muncul di sini.</td></tr>';
    }
    (rows || []).forEach(function (r) {
      html += '<tr><td><strong>' + esc(r.creator_name || '—') + '</strong><br>' +
        '<span class="admin-dim">' + esc(r.creator_email || '') + '</span></td>' +
        '<td>' + esc(KIND_LABEL[r.kind] || r.kind || '—') + '</td>' +
        '<td>' + esc(fmtDateTime(r.created_at)) + '</td>' +
        '<td>' + (r.status === 'terbit'
          ? '✅ Terbit ' + esc(fmtDateTime(r.published_at))
          : '⏳ ' + esc(r.status || 'dibuat')) + '</td></tr>';
    });
    el('admin-stickers-table').innerHTML = html + '</tbody>';
  }

  function loadStickers() {
    return rpc('admin_list_stickers', { p_limit: 100 }).then(renderStickers);
  }

  function loadAnnouncement() {
    return client.from('site_settings').select('value').eq('key', 'announcement')
      .maybeSingle().then(function (res) {
        var v = (res.data && res.data.value) || {};
        el('admin-announce-text').value = v.text || '';
        el('admin-announce-enabled').checked = !!v.enabled;
      }).catch(function () { /* abaikan */ });
  }

  // Moderasi galeri: daftar publik dari /api/gallery (sudah tersaring
  // server), daftar tersembunyi dari RPC admin. Hapus = sembunyikan
  // (berkas asli tetap ada), Pulihkan = tampilkan lagi.
  function galleryCard(it, hidden) {
    var card = document.createElement('div');
    card.className = 'admin-gallery-card';
    var img = document.createElement('img');
    img.alt = 'Stiker ' + (KIND_LABEL[it.kind] || it.kind || '');
    img.loading = 'lazy';
    if (hidden) {
      // Berkas tersembunyi ditolak publik; admin mengambilnya dengan
      // token sesi sendiri agar proxy bisa memverifikasi is_admin.
      img.alt = 'Stiker tersembunyi';
      client.auth.getSession().then(function (res) {
        var token = res.data && res.data.session && res.data.session.access_token;
        return fetch('https://stikerku.pages.dev/api/gallery/' + encodeURIComponent(it.sticker_id), {
          headers: token ? { Authorization: 'Bearer ' + token } : {}
        });
      }).then(function (r) { return r.ok ? r.blob() : null; })
        .then(function (blob) { if (blob) img.src = URL.createObjectURL(blob); })
        .catch(function () { /* pratinjau gagal: kartu tetap bisa dipulihkan */ });
    } else {
      img.src = 'https://stikerku.pages.dev/api/gallery/' + encodeURIComponent(it.id);
    }
    var meta = document.createElement('span');
    meta.className = 'admin-dim';
    meta.textContent = hidden
      ? 'Dihapus ' + fmtDateTime(it.hidden_at)
      : (KIND_LABEL[it.kind] || it.kind || 'Stiker') + ' • ' + fmtDateTime(it.publishedAt);
    var btn = document.createElement('button');
    btn.className = 'btn btn-small' + (hidden ? '' : ' btn-ghost');
    btn.type = 'button';
    btn.textContent = hidden ? '↩️ Pulihkan' : '🗑️ Hapus';
    btn.setAttribute('data-gallery-act', hidden ? 'unhide' : 'hide');
    btn.setAttribute('data-sticker-id', hidden ? it.sticker_id : it.id);
    if (!hidden) {
      var pick = document.createElement('label');
      pick.className = 'admin-gallery-pick';
      var cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.className = 'admin-gallery-check';
      cb.setAttribute('data-sticker-id', it.id);
      pick.appendChild(cb);
      pick.appendChild(document.createTextNode(' Pilih'));
      card.appendChild(pick);
    }
    card.appendChild(img);
    card.appendChild(meta);
    card.appendChild(btn);
    return card;
  }

  function renderGalleryGrid(gridEl, items, hidden, emptyText) {
    gridEl.innerHTML = '';
    if (!items.length) {
      var p = document.createElement('p');
      p.className = 'admin-gallery-empty';
      p.textContent = emptyText;
      gridEl.appendChild(p);
      return;
    }
    items.forEach(function (it) { gridEl.appendChild(galleryCard(it, hidden)); });
  }

  function loadGalleryModeration() {
    return Promise.all([
      fetch('https://stikerku.pages.dev/api/gallery').then(function (r) { return r.json(); })
        .then(function (d) { return (d && d.items) || []; })
        .catch(function () { return []; }),
      rpc('admin_list_hidden_gallery').catch(function () { return null; })
    ]).then(function (results) {
      renderGalleryGrid(el('admin-gallery-grid'), results[0], false,
        'Galeri publik kosong.');
      if (results[1] === null) {
        renderGalleryGrid(el('admin-gallery-hidden-grid'), [], true,
          'Moderasi belum aktif di server. Jalankan supabase/gallery-moderation.sql sekali di Supabase.');
      } else {
        renderGalleryGrid(el('admin-gallery-hidden-grid'), results[1], true,
          'Tidak ada stiker tersembunyi.');
      }
    });
  }

  /* ------------------------------------------------------------------
   * Pembayaran Premium via DANA (manual): invoice, verifikasi bukti,
   * pengaturan DANA + QR, paket, dan log tindakan admin.
   * Keputusan uang tetap di tangan admin: persetujuan WAJIB dicocokkan
   * dengan riwayat transaksi DANA asli — screenshot bukan bukti masuk.
   * ------------------------------------------------------------------ */
  var PAY_STATUS_LABEL = {
    pending_payment: 'Menunggu Pembayaran',
    pending_verification: 'Menunggu Verifikasi',
    approved: 'Disetujui',
    rejected: 'Ditolak',
    expired: 'Kedaluwarsa',
    refunded: 'Dikembalikan'
  };
  var PAY_STATUS_STYLE = {
    pending_payment: 'background:#E0F4FF;color:#075985',
    pending_verification: 'background:#FEF3C7;color:#92400E',
    approved: 'background:#DCFCE7;color:#166534',
    rejected: 'background:#FEE2E2;color:#991B1B',
    expired: 'background:#E5E7EB;color:#374151',
    refunded: 'background:#EDE9FE;color:#5B21B6'
  };
  var invoicesCache = [];
  var paymentSettingsCache = null; // {dana_number, dana_name, qr_path, instructions, is_enabled}

  function fmtRupiah(n) {
    var v = Number(n);
    if (!isFinite(v)) return '—';
    return 'Rp' + v.toLocaleString('id-ID');
  }

  function payStatusChip(status) {
    var label = PAY_STATUS_LABEL[status] || status || '—';
    var style = PAY_STATUS_STYLE[status] || 'background:#E5E7EB;color:#374151';
    return '<span style="display:inline-block;padding:2px 10px;border-radius:999px;' +
      'font-size:12px;font-weight:700;white-space:nowrap;' + style + '">' +
      esc(label) + '</span>';
  }

  function checkOk(d) {
    if (d && d.ok === false) {
      var err = new Error(d.error || 'rpc_failed');
      err.rpcError = d.error || 'rpc_failed';
      err.rpcStatus = d.status || null;
      throw err;
    }
    return d;
  }

  function renderInvoices(invoices) {
    invoicesCache = invoices || [];
    var pending = invoicesCache.filter(function (inv) {
      return inv.status === 'pending_verification';
    }).length;
    var summary = el('admin-invoice-summary');
    if (summary) {
      summary.textContent = invoicesCache.length
        ? invoicesCache.length + ' invoice tampil' +
          (pending ? ' — ⚠️ ' + pending + ' menunggu verifikasi, periksa DANA aslimu dulu ya.' : '.')
        : '';
    }
    var html = '<thead><tr><th>Invoice</th><th>Pengguna</th><th>Nominal</th>' +
      '<th>Waktu Dibuat</th><th>Referensi</th><th>Status</th><th>Aksi</th></tr></thead><tbody>';
    if (!invoicesCache.length) {
      html += '<tr><td colspan="7">Belum ada invoice untuk filter ini.</td></tr>';
    }
    invoicesCache.forEach(function (inv) {
      var highlight = inv.status === 'pending_verification'
        ? ' style="background:rgba(245,158,11,.16)"' : '';
      var actions = '';
      if (inv.proof_path) {
        actions += '<button class="btn btn-small btn-ghost" type="button" data-pay-act="proof" ' +
          'data-invoice-id="' + esc(inv.id) + '">🧾 Lihat Bukti</button>';
      }
      if (inv.status === 'pending_verification') {
        actions += '<button class="btn btn-small btn-yellow" type="button" data-pay-act="approve" ' +
          'data-invoice-id="' + esc(inv.id) + '">✅ Setujui</button>';
      }
      if (inv.status === 'pending_payment' || inv.status === 'pending_verification') {
        actions += '<button class="btn btn-small btn-ghost" type="button" data-pay-act="reject" ' +
          'data-invoice-id="' + esc(inv.id) + '">❌ Tolak</button>';
      }
      if (inv.status === 'approved') {
        actions += '<button class="btn btn-small btn-ghost" type="button" data-pay-act="refund" ' +
          'data-invoice-id="' + esc(inv.id) + '">↩️ Refund</button>';
      }
      if (!actions) actions = '<span class="admin-dim">—</span>';

      var invoiceCell = '<strong><code>' + esc(inv.invoice_code || inv.id) + '</code></strong><br>' +
        '<span class="admin-dim">' + esc(inv.package_name || inv.package_id || 'Paket Premium') +
        (inv.duration_days ? ' • ' + esc(inv.duration_days) + ' hari' : '') + '</span>';
      if (inv.expires_at && (inv.status === 'pending_payment' || inv.status === 'pending_verification')) {
        invoiceCell += '<br><span class="admin-dim">Kedaluwarsa: ' + esc(fmtDateTime(inv.expires_at)) + '</span>';
      }
      if (inv.premium_expires_at) {
        invoiceCell += '<br><span class="admin-dim">⭐ Premium s.d. ' + esc(fmtDate(inv.premium_expires_at)) + '</span>';
      }
      if (inv.admin_note) {
        invoiceCell += '<br><span class="admin-dim">Catatan admin: ' + esc(inv.admin_note) + '</span>';
      }

      var statusCell = payStatusChip(inv.status);
      if (inv.approved_at) {
        statusCell += '<br><span class="admin-dim">' + esc(fmtDateTime(inv.approved_at)) +
          (inv.approved_by ? '<br>oleh ' + esc(inv.approved_by) : '') + '</span>';
      }

      html += '<tr' + highlight + '>' +
        '<td>' + invoiceCell + '</td>' +
        '<td><strong>' + esc(inv.user_name || '—') + '</strong><br>' +
          '<span class="admin-dim">' + esc(inv.user_email || '') + '</span></td>' +
        '<td><strong>' + esc(fmtRupiah(inv.amount_idr)) + '</strong></td>' +
        '<td>' + esc(fmtDateTime(inv.created_at)) +
          (inv.proof_uploaded_at
            ? '<br><span class="admin-dim">Bukti: ' + esc(fmtDateTime(inv.proof_uploaded_at)) + '</span>'
            : '') + '</td>' +
        '<td>' + (inv.reference_number
          ? '<code>' + esc(inv.reference_number) + '</code>'
          : '<span class="admin-dim">—</span>') + '</td>' +
        '<td>' + statusCell + '</td>' +
        '<td class="admin-actions">' + actions + '</td></tr>';
    });
    el('admin-invoices-table').innerHTML = html + '</tbody>';
  }

  function loadInvoices() {
    var status = el('admin-invoice-status').value || null;
    return rpc('admin_list_invoices', { p_status: status, p_limit: 100 })
      .then(checkOk)
      .then(function (d) { renderInvoices((d && d.invoices) || []); });
  }

  function findInvoice(id) {
    for (var i = 0; i < invoicesCache.length; i++) {
      if (String(invoicesCache[i].id) === String(id)) return invoicesCache[i];
    }
    return null;
  }

  function refreshAfterPaymentAction() {
    return Promise.allSettled([loadInvoices(), loadOverview(), loadAudit(), loadUsers()]);
  }

  function paymentActionError(err, fallbackMsg) {
    if (err && err.rpcError === 'invalid_status') {
      toast('error', 'Status invoice sudah berubah' +
        (err.rpcStatus ? ' (sekarang: ' + (PAY_STATUS_LABEL[err.rpcStatus] || err.rpcStatus) + ')' : '') +
        '. Daftar dimuat ulang ya.');
      loadInvoices().catch(function () {});
    } else if (err && err.rpcError === 'not_found') {
      toast('error', 'Invoice tidak ditemukan. Daftar dimuat ulang ya.');
      loadInvoices().catch(function () {});
    } else {
      toast('error', fallbackMsg);
    }
  }

  function signedUrl(bucket, path, seconds) {
    return client.storage.from(bucket).createSignedUrl(path, seconds)
      .then(function (res) {
        if (res.error) throw res.error;
        return res.data && res.data.signedUrl;
      });
  }

  function fillPaymentSettings(s) {
    paymentSettingsCache = s || {};
    el('admin-dana-number').value = paymentSettingsCache.dana_number || '';
    el('admin-dana-name').value = paymentSettingsCache.dana_name || '';
    el('admin-dana-instructions').value = paymentSettingsCache.instructions || '';
    el('admin-dana-enabled').checked = !!paymentSettingsCache.is_enabled;
    var img = el('admin-dana-qr-preview');
    var note = el('admin-dana-qr-current');
    if (!paymentSettingsCache.qr_path) {
      img.hidden = true;
      img.removeAttribute('src');
      note.textContent = 'QR saat ini: belum ada. Unggah gambar QR DANA di atas lalu simpan.';
      return Promise.resolve();
    }
    note.textContent = 'QR saat ini: ' + paymentSettingsCache.qr_path;
    return signedUrl('payment-assets', paymentSettingsCache.qr_path, 3600)
      .then(function (url) {
        if (url) { img.src = url; img.hidden = false; }
      })
      .catch(function () {
        img.hidden = true;
        note.textContent = 'QR tersimpan (' + paymentSettingsCache.qr_path +
          '), tapi pratinjaunya gagal dimuat. Muat ulang halaman untuk mencoba lagi.';
      });
  }

  function loadPaymentSettings() {
    return rpc('admin_get_payment_settings')
      .then(checkOk)
      .then(function (d) { return fillPaymentSettings((d && d.settings) || {}); });
  }

  function renderPackages(packages) {
    var wrap = el('admin-packages');
    if (!packages || !packages.length) {
      wrap.innerHTML = '<p class="admin-dim">Belum ada paket Premium di server.</p>';
      return;
    }
    wrap.innerHTML = '';
    packages.forEach(function (pkg) {
      var row = document.createElement('div');
      row.setAttribute('data-package-row', String(pkg.id));
      row.style.cssText = 'border:1px solid rgba(127,127,127,.35);border-radius:12px;' +
        'padding:12px;margin-bottom:12px';
      row.innerHTML =
        '<strong>' + esc(pkg.name || pkg.id) + '</strong> ' +
        '<span class="admin-dim">(' + esc(pkg.id) + ')</span>' +
        '<div style="display:flex;flex-wrap:wrap;gap:10px;margin-top:10px">' +
          '<label class="panel-hint" style="flex:1 1 150px">Harga (Rp)' +
            '<input class="code-input" type="number" min="0" step="500" inputmode="numeric" ' +
              'data-pkg-field="price" value="' + esc(pkg.price_idr == null ? '' : pkg.price_idr) + '" ' +
              'style="margin-top:4px"></label>' +
          '<label class="panel-hint" style="flex:1 1 120px">Durasi (hari)' +
            '<input class="code-input" type="number" min="1" step="1" inputmode="numeric" ' +
              'data-pkg-field="duration" value="' + esc(pkg.duration_days == null ? '' : pkg.duration_days) + '" ' +
              'style="margin-top:4px"></label>' +
        '</div>' +
        '<label class="admin-check"><input type="checkbox" data-pkg-field="active"' +
          (pkg.is_active ? ' checked' : '') + '> Paket aktif (bisa dibeli)</label>' +
        '<button class="btn btn-small btn-yellow" type="button" data-package-save="' +
          esc(pkg.id) + '">Simpan Paket</button>';
      wrap.appendChild(row);
    });
  }

  function loadPackages() {
    return client.from('premium_packages')
      .select('id,name,price_idr,duration_days,is_active,sort_order')
      .order('sort_order', { ascending: true })
      .then(function (res) {
        if (res.error) throw res.error;
        renderPackages(res.data || []);
      });
  }

  function auditDetailText(detail) {
    if (detail == null) return '—';
    if (typeof detail === 'string') return detail;
    try { return JSON.stringify(detail); } catch (e) { return String(detail); }
  }

  function renderAudit(logs) {
    var html = '<thead><tr><th>Waktu</th><th>Admin</th><th>Aksi</th><th>Detail</th></tr></thead><tbody>';
    if (!logs || !logs.length) {
      html += '<tr><td colspan="4">Belum ada tindakan admin yang tercatat.</td></tr>';
    }
    (logs || []).forEach(function (log) {
      var detail = auditDetailText(log.detail);
      var short = detail.length > 240 ? detail.slice(0, 240) + '…' : detail;
      html += '<tr>' +
        '<td>' + esc(fmtDateTime(log.created_at)) + '</td>' +
        '<td>' + esc(log.admin_email || '—') + '</td>' +
        '<td><code>' + esc(log.action || '—') + '</code>' +
          (log.invoice_id
            ? '<br><span class="admin-dim">Invoice: ' + esc(log.invoice_id) + '</span>' : '') + '</td>' +
        '<td><span class="admin-dim" title="' + esc(detail) + '">' + esc(short) + '</span></td></tr>';
    });
    el('admin-audit-table').innerHTML = html + '</tbody>';
  }

  function loadAudit() {
    return rpc('admin_list_audit', { p_limit: 50 })
      .then(checkOk)
      .then(function (d) { renderAudit((d && d.logs) || []); });
  }

  var QR_TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
  var QR_MAX_BYTES = 2 * 1024 * 1024;

  function validateQrFile(file) {
    if (!file) return null;
    if (!QR_TYPES[file.type]) return 'QR harus berupa gambar JPEG, PNG, atau WebP ya.';
    if (file.size > QR_MAX_BYTES) return 'Ukuran QR maksimal 2 MB ya (file ini ' +
      (file.size / (1024 * 1024)).toFixed(1) + ' MB).';
    if (!file.size) return 'File QR kosong, pilih gambar lain ya.';
    return null;
  }

  function bindPayment() {
    if (!el('admin-invoices-table')) return; // halaman lama tanpa section pembayaran
    var payBusy = false;

    function setPayBusy(busy) {
      payBusy = busy;
      Array.prototype.forEach.call(
        el('admin-invoices-table').querySelectorAll('button[data-pay-act]'),
        function (b) { b.disabled = busy; });
      el('admin-invoice-reload').disabled = busy;
      el('admin-invoice-status').disabled = busy;
    }

    el('admin-invoice-status').addEventListener('change', function () {
      if (payBusy) return;
      loadInvoices().catch(function () {
        el('admin-invoices-table').innerHTML =
          '<tbody><tr><td>Pembayaran gagal dimuat.</td></tr></tbody>';
        toast('error', 'Pembayaran gagal dimuat. Coba muat ulang ya.');
      });
    });
    el('admin-invoice-reload').addEventListener('click', function () {
      if (payBusy) return;
      setPayBusy(true);
      loadInvoices()
        .catch(function () { toast('error', 'Pembayaran gagal dimuat. Coba lagi ya.'); })
        .then(function () { setPayBusy(false); }, function () { setPayBusy(false); });
    });

    el('admin-invoices-table').addEventListener('click', function (ev) {
      var btn = ev.target.closest('button[data-pay-act]');
      if (!btn || payBusy) return;
      var act = btn.getAttribute('data-pay-act');
      var inv = findInvoice(btn.getAttribute('data-invoice-id'));
      if (!inv) {
        toast('error', 'Invoice tidak ada di daftar. Muat ulang dulu ya.');
        return;
      }
      var who = (inv.user_name || 'pengguna') +
        (inv.user_email ? ' (' + inv.user_email + ')' : '');
      var label = 'Invoice ' + (inv.invoice_code || inv.id) + ' • ' +
        fmtRupiah(inv.amount_idr) + ' • ' + who;

      if (act === 'proof') {
        if (!inv.proof_path) return;
        // Buka tab kosong SEBELUM async agar tidak diblokir popup blocker.
        var tab = window.open('', '_blank');
        setPayBusy(true);
        signedUrl('payment-proofs', inv.proof_path, 600)
          .then(function (url) {
            if (!url) throw new Error('signed_url_empty');
            if (tab) tab.location.href = url;
            else window.open(url, '_blank');
          })
          .catch(function () {
            if (tab) tab.close();
            toast('error', 'Bukti transfer gagal dibuka. Coba lagi ya.');
          })
          .then(function () { setPayBusy(false); }, function () { setPayBusy(false); });
        return;
      }

      if (act === 'approve') {
        var okApprove = window.confirm(
          '⚠️ WAJIB CEK DANA ASLI DULU!\n\n' +
          'Cocokkan dulu dengan riwayat transaksi DANA asli kamu: nominal, pengirim, dan waktunya harus benar-benar masuk. ' +
          'Screenshot bukti transfer BUKAN bukti uang masuk — screenshot bisa dipalsukan.\n\n' +
          label + '\n' +
          'Referensi: ' + (inv.reference_number || '—') + '\n\n' +
          'Uang ' + fmtRupiah(inv.amount_idr) + ' sudah benar-benar masuk ke DANA kamu? ' +
          'Setujui dan aktifkan Premium pengguna ini?');
        if (!okApprove) return;
        setPayBusy(true);
        rpc('admin_approve_payment', { p_invoice_id: inv.id })
          .then(checkOk)
          .then(function (d) {
            toast('success', 'Pembayaran disetujui. Premium aktif' +
              (d && d.premium_expires_at ? ' sampai ' + fmtDate(d.premium_expires_at) : '') + ' ⭐');
            return refreshAfterPaymentAction();
          })
          .catch(function (err) { paymentActionError(err, 'Gagal menyetujui pembayaran. Coba lagi ya.'); })
          .then(function () { setPayBusy(false); }, function () { setPayBusy(false); });
        return;
      }

      if (act === 'reject') {
        var note = window.prompt(
          'Tolak pembayaran ini?\n\n' + label + '\n\n' +
          'Catatan untuk pengguna (opsional, boleh dikosongkan):', '');
        if (note === null) return; // batal
        setPayBusy(true);
        rpc('admin_reject_payment', { p_invoice_id: inv.id, p_note: note.trim() || null })
          .then(checkOk)
          .then(function () {
            toast('success', 'Pembayaran ditolak.');
            return refreshAfterPaymentAction();
          })
          .catch(function (err) { paymentActionError(err, 'Gagal menolak pembayaran. Coba lagi ya.'); })
          .then(function () { setPayBusy(false); }, function () { setPayBusy(false); });
        return;
      }

      if (act === 'refund') {
        var okRefund = window.confirm(
          'Tandai invoice ini sebagai DIKEMBALIKAN (refund)?\n\n' + label + '\n\n' +
          'Pastikan uangnya sudah benar-benar kamu kembalikan lewat DANA. ' +
          'Catatan: Premium pengguna TIDAK otomatis dicabut oleh refund ini — ' +
          'kalau perlu dicabut, cabut manual di section Pengguna di bawah.');
        if (!okRefund) return;
        var refundNote = window.prompt(
          'Catatan refund (opsional, boleh dikosongkan):', '');
        if (refundNote === null) return; // batal
        setPayBusy(true);
        rpc('admin_refund_payment', { p_invoice_id: inv.id, p_note: refundNote.trim() || null })
          .then(checkOk)
          .then(function () {
            toast('success', 'Invoice ditandai dikembalikan. Ingat: Premium tidak otomatis dicabut.');
            return refreshAfterPaymentAction();
          })
          .catch(function (err) { paymentActionError(err, 'Gagal menandai refund. Coba lagi ya.'); })
          .then(function () { setPayBusy(false); }, function () { setPayBusy(false); });
      }
    });

    // Pengaturan DANA + upload QR.
    el('admin-dana-qr-file').addEventListener('change', function () {
      var file = el('admin-dana-qr-file').files[0];
      var problem = validateQrFile(file);
      if (problem) {
        toast('error', problem);
        el('admin-dana-qr-file').value = '';
        return;
      }
      if (file) {
        var img = el('admin-dana-qr-preview');
        img.src = URL.createObjectURL(file);
        img.hidden = false;
        el('admin-dana-qr-current').textContent =
          'QR baru dipilih (' + file.name + ') — tekan Simpan Pengaturan DANA untuk memasangnya.';
      }
    });

    var savingDana = false;
    el('admin-dana-form').addEventListener('submit', function (ev) {
      ev.preventDefault();
      if (savingDana) return;
      var number = el('admin-dana-number').value.trim();
      var name = el('admin-dana-name').value.trim();
      var instructions = el('admin-dana-instructions').value.trim();
      var enabled = el('admin-dana-enabled').checked;
      var file = el('admin-dana-qr-file').files[0] || null;
      if (enabled && !number) {
        toast('error', 'Isi nomor DANA dulu sebelum mengaktifkan pembayaran ya.');
        el('admin-dana-number').focus();
        return;
      }
      var problem = validateQrFile(file);
      if (problem) { toast('error', problem); return; }

      savingDana = true;
      var saveBtn = el('admin-dana-save');
      saveBtn.disabled = true;
      saveBtn.textContent = file ? 'Mengunggah QR…' : 'Menyimpan…';
      var unlockDana = function () {
        savingDana = false;
        saveBtn.disabled = false;
        saveBtn.textContent = 'Simpan Pengaturan DANA';
      };

      var qrPathPromise;
      if (file) {
        var path = 'qr-dana-' + Date.now() + '.' + QR_TYPES[file.type];
        qrPathPromise = client.storage.from('payment-assets')
          .upload(path, file, { contentType: file.type, upsert: false })
          .then(function (res) {
            if (res.error) throw res.error;
            return path;
          });
      } else {
        qrPathPromise = Promise.resolve(
          paymentSettingsCache ? (paymentSettingsCache.qr_path || null) : null);
      }

      qrPathPromise.then(function (qrPath) {
        saveBtn.textContent = 'Menyimpan…';
        return rpc('admin_update_payment_settings', {
          p_dana_number: number || null,
          p_dana_name: name || null,
          p_qr_path: qrPath,
          p_instructions: instructions || null,
          p_is_enabled: enabled
        }).then(checkOk).then(function (d) {
          el('admin-dana-qr-file').value = '';
          toast('success', enabled
            ? 'Pengaturan DANA tersimpan, pembayaran AKTIF 💙'
            : 'Pengaturan DANA tersimpan, pembayaran NONAKTIF.');
          var after = (d && d.settings)
            ? fillPaymentSettings(d.settings)
            : loadPaymentSettings();
          return Promise.resolve(after).then(function () {
            return loadAudit().catch(function () {});
          });
        });
      }).catch(function () {
        toast('error', 'Gagal menyimpan pengaturan DANA. Periksa koneksi lalu coba lagi ya.');
      }).then(unlockDana, unlockDana);
    });

    // Paket Premium: simpan per paket.
    var savingPackage = false;
    el('admin-packages').addEventListener('click', function (ev) {
      var btn = ev.target.closest('button[data-package-save]');
      if (!btn || savingPackage) return;
      var row = btn.closest('[data-package-row]');
      if (!row) return;
      var packageId = btn.getAttribute('data-package-save');
      var price = parseInt(row.querySelector('[data-pkg-field="price"]').value, 10);
      var duration = parseInt(row.querySelector('[data-pkg-field="duration"]').value, 10);
      var active = row.querySelector('[data-pkg-field="active"]').checked;
      if (!isFinite(price) || price < 0) {
        toast('error', 'Harga paket harus angka Rp0 atau lebih ya.');
        return;
      }
      if (!isFinite(duration) || duration < 1) {
        toast('error', 'Durasi paket minimal 1 hari ya.');
        return;
      }
      if (!window.confirm('Simpan paket ' + packageId + '?\n\n' +
        'Harga: ' + fmtRupiah(price) + '\nDurasi: ' + duration + ' hari\n' +
        'Status: ' + (active ? 'Aktif (bisa dibeli)' : 'Nonaktif') + '\n\n' +
        'Berlaku untuk invoice baru; invoice lama tidak berubah.')) return;
      savingPackage = true;
      btn.disabled = true;
      rpc('admin_update_package', {
        p_package_id: packageId,
        p_price_idr: price,
        p_duration_days: duration,
        p_is_active: active
      }).then(checkOk).then(function () {
        toast('success', 'Paket ' + packageId + ' tersimpan: ' +
          fmtRupiah(price) + ' / ' + duration + ' hari.');
        return Promise.allSettled([loadPackages(), loadAudit()]);
      }).catch(function () {
        toast('error', 'Gagal menyimpan paket. Coba lagi ya.');
        btn.disabled = false;
      }).then(function () { savingPackage = false; },
              function () { savingPackage = false; });
    });

    el('admin-audit-reload').addEventListener('click', function () {
      var btn = el('admin-audit-reload');
      btn.disabled = true;
      loadAudit()
        .catch(function () { toast('error', 'Log gagal dimuat. Coba lagi ya.'); })
        .then(function () { btn.disabled = false; }, function () { btn.disabled = false; });
    });
  }

  function loadAll() {
    // allSettled: satu RPC gagal tidak menyembunyikan seluruh panel —
    // bagian lain tetap tampil, bagian gagal diberi tanda jelas.
    var sections = [
      ['Statistik', loadOverview, function () {
        el('admin-stats').innerHTML = '<p class="admin-dim">Statistik gagal dimuat.</p>';
      }],
      ['Pembayaran Premium', loadInvoices, function () {
        el('admin-invoices-table').innerHTML =
          '<tbody><tr><td>Pembayaran gagal dimuat. Tekan Muat Ulang untuk mencoba lagi.</td></tr></tbody>';
      }],
      ['Pengaturan DANA', loadPaymentSettings, function () {
        // Kunci simpan: form kosong yang tersimpan bisa menimpa nomor/QR
        // yang sebenarnya ada di server.
        el('admin-dana-save').disabled = true;
        el('admin-dana-qr-current').textContent =
          'Pengaturan DANA gagal dimuat — tombol simpan dikunci agar data lama tidak tertimpa. Muat ulang halaman ya.';
      }],
      ['Paket Premium', loadPackages, function () {
        el('admin-packages').innerHTML =
          '<p class="admin-dim">Paket gagal dimuat. Muat ulang halaman untuk mencoba lagi.</p>';
      }],
      ['Log tindakan admin', loadAudit, function () {
        el('admin-audit-table').innerHTML =
          '<tbody><tr><td>Log gagal dimuat. Tekan Muat Ulang Log untuk mencoba lagi.</td></tr></tbody>';
      }],
      ['Pengguna', loadUsers, function () {
        el('admin-users-table').innerHTML = '<tbody><tr><td>Pengguna gagal dimuat.</td></tr></tbody>';
      }],
      ['Kode premium', loadCodes, function () {
        el('admin-codes-table').innerHTML = '<tbody><tr><td>Kode gagal dimuat.</td></tr></tbody>';
      }],
      ['Stiker terbaru', loadStickers, function () {
        el('admin-stickers-table').innerHTML = '<tbody><tr><td>Stiker gagal dimuat.</td></tr></tbody>';
      }],
      ['Pengumuman', loadAnnouncement, function () { /* formulir tetap bisa dipakai */ }],
      ['Moderasi galeri', loadGalleryModeration, function () {
        renderGalleryGrid(el('admin-gallery-grid'), [], false, 'Galeri gagal dimuat.');
      }]
    ];
    return Promise.allSettled(sections.map(function (sec) { return sec[1](); }))
      .then(function (results) {
        var failed = [];
        results.forEach(function (r, i) {
          if (r.status === 'rejected') {
            failed.push(sections[i][0]);
            try { sections[i][2](); } catch (e) { /* abaikan */ }
          }
        });
        if (failed.length) {
          toast('error', 'Sebagian data gagal dimuat: ' + failed.join(', ') +
            '. Bagian lain tetap bisa dipakai; muat ulang untuk mencoba lagi.');
        }
        return results;
      });
  }

  function bindPanel() {
    bindPayment();
    var userActionBusy = false;
    el('admin-users-table').addEventListener('click', function (ev) {
      var btn = ev.target.closest('button[data-act]');
      if (!btn || userActionBusy) return; // kunci klik ganda grant/cabut
      var uid = btn.getAttribute('data-uid');
      userActionBusy = true;
      var allBtns = el('admin-users-table').querySelectorAll('button[data-act]');
      Array.prototype.forEach.call(allBtns, function (b) { b.disabled = true; });
      var done = function () {
        userActionBusy = false;
        Array.prototype.forEach.call(
          el('admin-users-table').querySelectorAll('button[data-act]'),
          function (b) { b.disabled = false; });
      };
      if (btn.getAttribute('data-act') === 'grant') {
        var days = parseInt(btn.getAttribute('data-days'), 10);
        rpc('admin_set_premium', { p_user_id: uid, p_days: days }).then(function (d) {
          toast('success', 'Premium aktif sampai ' + fmtDate(d.expires_at));
          return Promise.allSettled([loadUsers(), loadOverview()]);
        }).catch(function () { toast('error', 'Gagal mengaktifkan Premium.'); }).then(done, done);
      } else {
        if (!window.confirm('Cabut Premium pengguna ini sekarang?')) { done(); return; }
        rpc('admin_revoke_premium', { p_user_id: uid }).then(function () {
          toast('success', 'Premium dicabut.');
          return Promise.allSettled([loadUsers(), loadOverview()]);
        }).catch(function () { toast('error', 'Gagal mencabut Premium.'); }).then(done, done);
      }
    });

    var searchTimer = null;
    el('admin-user-search').addEventListener('input', function () {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(function () { loadUsers().catch(function () {}); }, 350);
    });

    el('admin-export-csv').addEventListener('click', function () {
      var lines = ['nama,email,bergabung,status_premium,premium_sampai,stiker_dibuat'];
      usersCache.forEach(function (u) {
        var active = u.premium_expires_at && Date.parse(u.premium_expires_at) > Date.now();
        lines.push([u.name || '', u.email || '', u.joined_at || '',
          active ? 'Premium' : 'Gratis', u.premium_expires_at || '', u.stickers_made || 0]
          .map(function (v) { var s = String(v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; }).join(','));
      });
      var blob = new Blob([lines.join('\n')], { type: 'text/csv' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'pengguna-stikerku.csv';
      a.click();
      URL.revokeObjectURL(a.href);
    });

    var creatingCode = false;
    function createCode(days) {
      if (creatingCode) return; // kunci klik ganda buat kode
      creatingCode = true;
      el('admin-code-7').disabled = true;
      el('admin-code-30').disabled = true;
      var unlockCode = function () {
        creatingCode = false;
        el('admin-code-7').disabled = false;
        el('admin-code-30').disabled = false;
      };
      rpc('admin_create_code', { p_days: days }).then(function (d) {
        toast('success', 'Kode baru: ' + d.code);
        return Promise.allSettled([loadCodes(), loadOverview()]);
      }).catch(function () { toast('error', 'Gagal membuat kode.'); })
        .then(unlockCode, unlockCode);
    }
    el('admin-code-7').addEventListener('click', function () { createCode(7); });
    el('admin-code-30').addEventListener('click', function () { createCode(30); });

    ['admin-gallery-grid', 'admin-gallery-hidden-grid'].forEach(function (gridId) {
      el(gridId).addEventListener('click', function (ev) {
        var btn = ev.target.closest('button[data-gallery-act]');
        if (!btn) return;
        var act = btn.getAttribute('data-gallery-act');
        var sid = btn.getAttribute('data-sticker-id');
        var question = act === 'hide'
          ? 'Hapus stiker ini dari galeri publik? Berkas aslinya tidak dihapus, bisa dipulihkan kapan pun.'
          : 'Pulihkan stiker ini ke galeri publik?';
        if (!window.confirm(question)) return;
        btn.disabled = true;
        rpc(act === 'hide' ? 'admin_hide_gallery' : 'admin_unhide_gallery',
          { p_sticker_id: sid }).then(function () {
          toast('success', act === 'hide'
            ? 'Stiker dihapus dari galeri. Bisa dipulihkan dari daftar tersembunyi.'
            : 'Stiker dipulihkan ke galeri.');
          return loadGalleryModeration();
        }).catch(function () {
          btn.disabled = false;
          toast('error', 'Gagal. Moderasi mungkin belum aktif di server.');
        });
      });
    });

    // Hapus massal: checkbox di kartu galeri publik.
    function refreshBulkBtn() {
      var n = el('admin-gallery-grid')
        .querySelectorAll('.admin-gallery-check:checked').length;
      var b = el('admin-gallery-hide-selected');
      if (b) {
        b.disabled = n === 0;
        b.textContent = '🗑️ Hapus terpilih (' + n + ')';
      }
    }
    el('admin-gallery-grid').addEventListener('change', refreshBulkBtn);
    el('admin-gallery-hide-selected').addEventListener('click', function () {
      var ids = Array.prototype.map.call(
        el('admin-gallery-grid').querySelectorAll('.admin-gallery-check:checked'),
        function (cb) { return cb.getAttribute('data-sticker-id'); });
      if (!ids.length) return;
      if (!window.confirm('Hapus ' + ids.length + ' stiker terpilih dari galeri publik? ' +
        'Berkas aslinya tidak dihapus, bisa dipulihkan kapan pun.')) return;
      var btn = el('admin-gallery-hide-selected');
      btn.disabled = true;
      var done = 0, failed = 0;
      ids.reduce(function (chain, sid) {
        return chain.then(function () {
          return rpc('admin_hide_gallery', { p_sticker_id: sid })
            .then(function () { done++; })
            .catch(function () { failed++; });
        });
      }, Promise.resolve()).then(function () {
        toast(failed ? 'error' : 'success',
          done + ' stiker dihapus dari galeri' + (failed ? ', ' + failed + ' gagal.' : '.'));
        return loadGalleryModeration();
      }).then(refreshBulkBtn);
    });

    var savingAnnounce = false;
    el('admin-announce-form').addEventListener('submit', function (ev) {
      ev.preventDefault();
      if (savingAnnounce) return; // kunci klik ganda simpan pengumuman
      savingAnnounce = true;
      var submitBtn = el('admin-announce-form')
        .querySelector('button[type="submit"], button');
      if (submitBtn) submitBtn.disabled = true;
      var unlockAnnounce = function () {
        savingAnnounce = false;
        if (submitBtn) submitBtn.disabled = false;
      };
      rpc('admin_set_announcement', {
        p_text: el('admin-announce-text').value.trim(),
        p_enabled: el('admin-announce-enabled').checked
      }).then(function () {
        toast('success', 'Pengumuman tersimpan.');
      }).catch(function () { toast('error', 'Gagal menyimpan pengumuman.'); })
        .then(unlockAnnounce, unlockAnnounce);
    });
  }

  // Token cadangan dari hash OAuth / backup auth.js. Bila setSession()
  // gagal (jaringan/carrier/API key), supabase-js tidak memasang token
  // ke permintaan RPC sehingga panel mengira belum login padahal header
  // profil tampil (bug 16 Des 2026). Token ini dipakai sebagai header
  // Authorization manual; server tetap memverifikasi JWT + is_admin().
  var fallbackToken = null;
  function useFallbackToken(token) {
    if (!token) return;
    fallbackToken = token;
    client = window.supabase.createClient(cfg.url, cfg.anonKey, {
      auth: { flowType: 'implicit', detectSessionInUrl: false, persistSession: true },
      global: { headers: { Authorization: 'Bearer ' + token } }
    });
  }
  function persistSessionManually(at, rt) {
    try {
      var ref = new URL(cfg.url).hostname.split('.')[0];
      var parts = at.split('.');
      var claims = {};
      if (parts.length > 1) {
        claims = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')));
      }
      var expiresAt = claims.exp || (Math.floor(Date.now() / 1000) + 3600);
      var user = { id: claims.sub || '', email: claims.email || '',
                   user_metadata: claims.user_metadata || {} };
      window.localStorage.setItem('sb-' + ref + '-auth-token', JSON.stringify({
        access_token: at, token_type: 'bearer',
        expires_in: Math.max(0, expiresAt - Math.floor(Date.now() / 1000)),
        expires_at: expiresAt, refresh_token: rt, user: user
      }));
      window.localStorage.setItem('stikerku_auth_backup', JSON.stringify({
        access_token: at, refresh_token: rt, expires_at: expiresAt, user: user
      }));
    } catch (e) { /* abaikan */ }
  }

  // Sesi: getSession, atau pulihkan dari cadangan lokal auth.js.
  // Token akses kedaluwarsa tetap dicoba: setSession memakai
  // refresh_token untuk memperbaruinya.
  function currentSession() {
    return client.auth.getSession().then(function (res) {
      var session = res.data && res.data.session;
      if (session) return session;
      var b = null;
      try {
        b = JSON.parse(window.localStorage.getItem('stikerku_auth_backup') || 'null');
      } catch (e) { /* abaikan */ }
      if (b && b.access_token && b.refresh_token) {
        return client.auth.setSession({
          access_token: b.access_token, refresh_token: b.refresh_token
        }).then(function (r2) {
          var s2 = r2.data && r2.data.session;
          if (s2) return s2;
          useFallbackToken(b.access_token);
          return { access_token: b.access_token };
        }).catch(function () {
          useFallbackToken(b.access_token);
          return { access_token: b.access_token };
        });
      }
      if (fallbackToken) return { access_token: fallbackToken };
      return null;
    }).catch(function () {
      return fallbackToken ? { access_token: fallbackToken } : null;
    });
  }

  // Kembali dari Google: token di hash → simpan manual + setSession,
  // lalu bersihkan URL. Kegagalan setSession tidak membuang login.
  function handleHash() {
    var h = new URLSearchParams((window.location.hash || '').replace(/^#/, ''));
    var at = h.get('access_token');
    var rt = h.get('refresh_token');
    if (!at || !rt) return Promise.resolve();
    window.history.replaceState(null, '', window.location.pathname);
    persistSessionManually(at, rt);
    useFallbackToken(at);
    return client.auth.setSession({ access_token: at, refresh_token: rt })
      .catch(function () { /* token cadangan tetap dipakai */ });
  }

  document.addEventListener('DOMContentLoaded', function () {
    var adminSigningIn = false;
    el('admin-login-btn').addEventListener('click', function () {
      if (adminSigningIn) return;
      adminSigningIn = true;
      el('admin-login-btn').disabled = true;
      var failLogin = function () {
        adminSigningIn = false;
        el('admin-login-btn').disabled = false;
        gate('Login gagal dimulai',
          'Periksa koneksimu lalu coba login lagi ya.', true);
      };
      try {
        Promise.resolve(client.auth.signInWithOAuth({
          provider: 'google',
          options: { redirectTo: window.location.origin + window.location.pathname }
        })).then(function (res) { if (res && res.error) failLogin(); })
          .catch(failLogin);
      } catch (e) { failLogin(); }
    });
    bindPanel();
    var panelOpen = false;
    var checking = false;
    function checkAccess() {
      if (panelOpen || checking) return Promise.resolve();
      checking = true;
      return handleHash().then(currentSession).then(function (session) {
        if (!session) {
          gate('Login dulu ya 👑',
            'Panel ini khusus pemilik StikerKu. Login dengan akun Google pemilik untuk masuk.', true);
          return;
        }
        return rpc('is_admin').then(function (ok) {
          if (!ok) {
            gate('Bukan area publik 🙏',
              'Akunmu sudah login, tapi panel ini khusus pemilik StikerKu. ' +
              'Kalau kamu pengguna, semua fiturmu ada di Profil dan Studio ya.', false);
            return;
          }
          panelOpen = true;
          el('admin-gate').hidden = true;
          el('admin-panel').hidden = false;
          return loadAll();
        });
      }).catch(function () {
        gate('Gagal memeriksa akses',
          'Server sedang tidak terjangkau. Muat ulang halaman ini sebentar lagi ya.', true);
      }).then(function () { checking = false; },
              function () { checking = false; });
    }
    // Sesi bisa tiba sesudah pemeriksaan pertama (setSession/refresh
    // lambat): periksa ulang saat event login masuk.
    try {
      client.auth.onAuthStateChange(function (event, session) {
        if (session && (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED')) {
          checkAccess();
        }
      });
    } catch (e) { /* abaikan */ }
    checkAccess();
  });
})();
