/* ============================================================================
 * STIKERKU.ID — admin.js (Super Admin)
 * Panel pemilik: statistik, pengguna, Premium per pengguna, kode premium,
 * stiker terbaru + pembuatnya, pengumuman web, ekspor CSV.
 * Keamanan ditegakkan SERVER: semua data lewat RPC Supabase yang
 * memeriksa assert_admin() — bukan admin = ditolak, apa pun tampilan ini.
 * ========================================================================== */
(function () {
  'use strict';

  var cfg = window.STIKERKU_SUPABASE;
  if (!cfg || !window.supabase) return;
  var client = window.supabase.createClient(cfg.url, cfg.anonKey, {
    auth: { flowType: 'implicit', detectSessionInUrl: false, persistSession: true }
  });

  function el(id) { return document.getElementById(id); }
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

  function loadAll() {
    return Promise.all([loadOverview(), loadUsers(), loadCodes(), loadStickers(), loadAnnouncement(), loadGalleryModeration()]);
  }

  function bindPanel() {
    el('admin-users-table').addEventListener('click', function (ev) {
      var btn = ev.target.closest('button[data-act]');
      if (!btn) return;
      var uid = btn.getAttribute('data-uid');
      btn.disabled = true;
      var done = function () { btn.disabled = false; };
      if (btn.getAttribute('data-act') === 'grant') {
        var days = parseInt(btn.getAttribute('data-days'), 10);
        rpc('admin_set_premium', { p_user_id: uid, p_days: days }).then(function (d) {
          toast('success', 'Premium aktif sampai ' + fmtDate(d.expires_at));
          return Promise.all([loadUsers(), loadOverview()]);
        }).catch(function () { toast('error', 'Gagal mengaktifkan Premium.'); }).then(done, done);
      } else {
        if (!window.confirm('Cabut Premium pengguna ini sekarang?')) { done(); return; }
        rpc('admin_revoke_premium', { p_user_id: uid }).then(function () {
          toast('success', 'Premium dicabut.');
          return Promise.all([loadUsers(), loadOverview()]);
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

    function createCode(days) {
      rpc('admin_create_code', { p_days: days }).then(function (d) {
        toast('success', 'Kode baru: ' + d.code);
        return Promise.all([loadCodes(), loadOverview()]);
      }).catch(function () { toast('error', 'Gagal membuat kode.'); });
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

    el('admin-announce-form').addEventListener('submit', function (ev) {
      ev.preventDefault();
      rpc('admin_set_announcement', {
        p_text: el('admin-announce-text').value.trim(),
        p_enabled: el('admin-announce-enabled').checked
      }).then(function () {
        toast('success', 'Pengumuman tersimpan.');
      }).catch(function () { toast('error', 'Gagal menyimpan pengumuman.'); });
    });
  }

  // Sesi: getSession, atau pulihkan dari cadangan lokal auth.js.
  function currentSession() {
    return client.auth.getSession().then(function (res) {
      var session = res.data && res.data.session;
      if (session) return session;
      try {
        var b = JSON.parse(window.localStorage.getItem('stikerku_auth_backup') || 'null');
        if (b && b.access_token && b.refresh_token &&
            (!b.expires_at || b.expires_at * 1000 > Date.now())) {
          return client.auth.setSession({
            access_token: b.access_token, refresh_token: b.refresh_token
          }).then(function (r2) { return (r2.data && r2.data.session) || null; })
            .catch(function () { return null; });
        }
      } catch (e) { /* abaikan */ }
      return null;
    }).catch(function () { return null; });
  }

  // Kembali dari Google: token di hash → setSession lalu bersihkan URL.
  function handleHash() {
    var h = new URLSearchParams((window.location.hash || '').replace(/^#/, ''));
    var at = h.get('access_token');
    var rt = h.get('refresh_token');
    if (!at || !rt) return Promise.resolve();
    window.history.replaceState(null, '', window.location.pathname);
    return client.auth.setSession({ access_token: at, refresh_token: rt })
      .catch(function () { /* abaikan */ });
  }

  document.addEventListener('DOMContentLoaded', function () {
    el('admin-login-btn').addEventListener('click', function () {
      client.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: window.location.origin + window.location.pathname }
      });
    });
    bindPanel();
    handleHash().then(currentSession).then(function (session) {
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
        el('admin-gate').hidden = true;
        el('admin-panel').hidden = false;
        return loadAll();
      });
    }).catch(function () {
      gate('Gagal memeriksa akses',
        'Server sedang tidak terjangkau. Muat ulang halaman ini sebentar lagi ya.', true);
    });
  });
})();
