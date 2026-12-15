/* ============================================================================
 * STIKERKU.ID — emojimix.js (⭐ Premium)
 * Emoji Mix: pilih dua emoji → job kind 'emoji' ke antrean saluran.
 * Server mengambil gabungan resminya dari Tenor Emoji Kitchen dan
 * menerbitkannya sebagai stiker polos. Kode premium divalidasi server.
 * ========================================================================== */
(function () {
  'use strict';

  var API_BASE = 'https://stikerku.pages.dev';
  var PALETTE = ['😀', '😂', '😍', '🥰', '😎', '🤩', '😭', '😡', '🥺', '🤔', '😴', '🤯', '🐱', '🐶', '🦊', '🐼', '🔥', '❤️', '💔', '⭐', '🌈', '🍕', '🍓', '🎉', '👻', '💀', '🤖', '👽', '💩', '🙈'];

  var lockEl = document.getElementById('em-lock');
  var toolEl = document.getElementById('em-tool');
  var premium = window.StikerPremium && window.StikerPremium.isPremium();
  if (!premium) {
    if (lockEl) lockEl.hidden = false;
    // Premium akun bisa baru tersinkron sesudah halaman dibuka
    // (perangkat baru): muat ulang sekali agar fitur terbuka.
    document.addEventListener('stikerku:premium-changed', function () {
      if (window.StikerPremium && window.StikerPremium.isPremium()) window.location.reload();
    });
    return;
  }
  if (toolEl) toolEl.hidden = false;

  var gridA = document.getElementById('em-grid-a');
  var gridB = document.getElementById('em-grid-b');
  var pairEl = document.getElementById('em-pair');
  var submit = document.getElementById('em-submit');
  var statusEl = document.getElementById('em-status');
  var openChannel = document.getElementById('em-open-channel');
  var selA = '😀';
  var selB = '😂';
  var busy = false;
  // Generasi job: naik tiap kiriman baru. Respons polling/POST dari job
  // lama (mis. baru tiba sesudah timeout polling lalu pengguna mengirim
  // lagi) tidak boleh menimpa busy/status job yang sedang berjalan.
  var jobGen = 0;

  function safeToast(kind, msg) {
    try { if (window.StikerUI) window.StikerUI.toast(kind, msg); } catch (e) { /* abaikan */ }
  }
  function restoreBusy() { busy = false; submit.disabled = false; }

  // POST awal dibatasi waktu: tanpa ini fetch yang menggantung membuat
  // tombol mati selamanya. AbortError ditangani pemanggil.
  function fetchWithTimeout(url, opts, ms) {
    if (typeof AbortController === 'undefined') return fetch(url, opts);
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, ms);
    opts = opts || {};
    opts.signal = ctrl.signal;
    return fetch(url, opts).then(function (r) { clearTimeout(timer); return r; },
      function (e) { clearTimeout(timer); throw e; });
  }

  function setStatus(msg) {
    statusEl.hidden = !msg;
    statusEl.textContent = msg || '';
  }

  function premiumCode() {
    try { return window.localStorage.getItem('stikerku_premium_code') || ''; }
    catch (e) { return ''; }
  }

  function buildGrid(grid, get, set) {
    PALETTE.forEach(function (e) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'emoji-pick' + (get() === e ? ' active' : '');
      b.textContent = e;
      b.setAttribute('aria-label', 'Pilih emoji ' + e);
      b.addEventListener('click', function () {
        set(e);
        Array.prototype.forEach.call(grid.children, function (c) {
          c.classList.toggle('active', c.textContent === e);
        });
        pairEl.textContent = selA + ' ➕ ' + selB;
      });
      grid.appendChild(b);
    });
  }
  buildGrid(gridA, function () { return selA; }, function (e) { selA = e; });
  buildGrid(gridB, function () { return selB; }, function (e) { selB = e; });

  function poll(jobId, gen) {
    var tries = 0;
    var timer = setInterval(function () {
      tries += 1;
      fetch(API_BASE + '/api/channel-jobs/' + jobId)
        .then(function (r) { return r.json(); })
        .then(function (data) {
          if (gen !== jobGen) { clearInterval(timer); return; } // job lama: abaikan
          if (data.state === 'published') {
            clearInterval(timer);
            try {
              if (window.StikerCreatorRecord) window.StikerCreatorRecord.published(jobId);
              setStatus('🎉 Emoji mix-mu TERBIT di saluran ' + (data.channelName || 'Stikerku.id') + '! Buka salurannya untuk menyimpan.');
              openChannel.hidden = false;
              safeToast('success', 'Emoji mix terbit di saluran!');
            } finally { restoreBusy(); }
          } else if (data.state === 'failed' || data.state === 'expired') {
            clearInterval(timer);
            try {
              setStatus('😔 ' + (window.StikerApi ? window.StikerApi.friendlyError(data.error, 'Gagal membuat. Coba lagi ya.') : (data.error || 'Gagal membuat. Coba lagi ya.')));
            } finally { restoreBusy(); }
          } else if (data.state === 'processing' || data.state === 'relaying') {
            setStatus('⚙️ Emoji-mu sedang digabung…');
          } else {
            setStatus('⭐ Antrean prioritas Premium — stikermu didahulukan…');
          }
        })
        .catch(function () { /* jaringan berkedip: terus mencoba */ });
      if (tries > 90) {
        clearInterval(timer);
        if (gen !== jobGen) return; // sudah ada job baru: jangan sentuh busy/status
        try {
          setStatus('Stikermu masih diproses lebih lama dari biasa. Cek salurannya sebentar lagi ya.');
          openChannel.hidden = false;
        } finally { restoreBusy(); }
      }
    }, 3000);
  }

  submit.addEventListener('click', function () {
    if (busy) return;
    var code = premiumCode();
    if (!code && !(window.StikerApi && window.StikerApi.isPremiumLocal())) {
      safeToast('error', 'Kode premium tidak ditemukan di perangkat ini. Masukkan kodemu sekali lagi di halaman Premium ya.');
      setStatus('⭐ Kode premium belum tersimpan di perangkat ini — masukkan kodemu di halaman Premium, lalu kembali ke sini.');
      return;
    }
    var gen = ++jobGen;
    busy = true;
    submit.disabled = true;
    openChannel.hidden = true;
    setStatus('Mengirim pasangan emoji ke antrean…');
    var handedToPoll = false;
    try {
      var form = new FormData();
      form.append('settings', JSON.stringify({ kind: 'emoji', emojiA: selA, emojiB: selB, premiumCode: code, premiumToken: (window.StikerApi ? window.StikerApi.premiumFields().premiumToken : undefined) }));
      fetchWithTimeout(API_BASE + '/api/channel-jobs', { method: 'POST', body: form, headers: { 'Idempotency-Key': window.StikerApi ? window.StikerApi.idempotencyKey() : String(Date.now()) } }, 60000)
        .then(function (r) { return r.json().then(function (j) { return { status: r.status, body: j }; }); })
        .then(function (res) {
          if (gen !== jobGen) return;
          if (!res.body.ok) {
            setStatus('😔 ' + (window.StikerApi ? window.StikerApi.friendlyError(res.body.error, 'Gagal mengirim. Coba lagi ya.') : (res.body.error || 'Gagal mengirim. Coba lagi ya.')));
            return;
          }
          setStatus('⭐ Antrean prioritas Premium — stikermu didahulukan…');
          if (window.StikerCreatorRecord) window.StikerCreatorRecord.created(res.body.jobId, 'emoji');
          handedToPoll = true; // busy kini milik polling, bukan POST ini
          poll(res.body.jobId, gen);
        })
        .catch(function (e) {
          if (gen !== jobGen) return;
          setStatus(e && e.name === 'AbortError'
            ? '😔 Server lama merespons (lebih dari 60 detik). Periksa koneksimu lalu coba lagi.'
            : '😔 Gagal terhubung ke server. Periksa koneksimu lalu coba lagi.');
        })
        .finally(function () {
          // Tombol selalu pulih kecuali polling yang meneruskan busy.
          if (!handedToPoll && gen === jobGen) restoreBusy();
        });
    } catch (e) {
      if (gen === jobGen) { restoreBusy(); setStatus('😔 Gagal mengirim. Coba lagi ya.'); }
    }
  });
})();
