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

  function poll(jobId) {
    var tries = 0;
    var timer = setInterval(function () {
      tries += 1;
      fetch(API_BASE + '/api/channel-jobs/' + jobId)
        .then(function (r) { return r.json(); })
        .then(function (data) {
          if (data.state === 'published') {
            if (window.StikerCreatorRecord) window.StikerCreatorRecord.published(jobId);
            clearInterval(timer);
            busy = false;
            submit.disabled = false;
            setStatus('🎉 Emoji mix-mu TERBIT di saluran ' + (data.channelName || 'Stikerku.id') + '! Buka salurannya untuk menyimpan.');
            openChannel.hidden = false;
            window.StikerUI.toast('success', 'Emoji mix terbit di saluran!');
          } else if (data.state === 'failed' || data.state === 'expired') {
            clearInterval(timer);
            busy = false;
            submit.disabled = false;
            setStatus('😔 ' + (window.StikerApi ? window.StikerApi.friendlyError(data.error, 'Gagal membuat. Coba lagi ya.') : (data.error || 'Gagal membuat. Coba lagi ya.')));
          } else if (data.state === 'processing' || data.state === 'relaying') {
            setStatus('⚙️ Emoji-mu sedang digabung…');
          } else {
            setStatus('⭐ Antrean prioritas Premium — stikermu didahulukan…');
          }
        })
        .catch(function () { /* jaringan berkedip: terus mencoba */ });
      if (tries > 90) {
        clearInterval(timer);
        busy = false;
        submit.disabled = false;
        setStatus('Stikermu masih diproses lebih lama dari biasa. Cek salurannya sebentar lagi ya.');
        openChannel.hidden = false;
      }
    }, 3000);
  }

  submit.addEventListener('click', function () {
    if (busy) return;
    var code = premiumCode();
    if (!code && !(window.StikerApi && window.StikerApi.isPremiumLocal())) {
      window.StikerUI.toast('error', 'Kode premium tidak ditemukan di perangkat ini. Masukkan kodemu sekali lagi di halaman Premium ya.');
      setStatus('⭐ Kode premium belum tersimpan di perangkat ini — masukkan kodemu di halaman Premium, lalu kembali ke sini.');
      return;
    }
    busy = true;
    submit.disabled = true;
    openChannel.hidden = true;
    setStatus('Mengirim pasangan emoji ke antrean…');
    var form = new FormData();
    form.append('settings', JSON.stringify({ kind: 'emoji', emojiA: selA, emojiB: selB, premiumCode: code, premiumToken: (window.StikerApi ? window.StikerApi.premiumFields().premiumToken : undefined) }));
    fetch(API_BASE + '/api/channel-jobs', { method: 'POST', body: form, headers: { 'Idempotency-Key': window.StikerApi ? window.StikerApi.idempotencyKey() : String(Date.now()) } })
      .then(function (r) { return r.json().then(function (j) { return { status: r.status, body: j }; }); })
      .then(function (res) {
        if (!res.body.ok) {
          busy = false;
          submit.disabled = false;
          setStatus('😔 ' + (window.StikerApi ? window.StikerApi.friendlyError(res.body.error, 'Gagal mengirim. Coba lagi ya.') : (res.body.error || 'Gagal mengirim. Coba lagi ya.')));
          return;
        }
        setStatus('⭐ Antrean prioritas Premium — stikermu didahulukan…');
        if (window.StikerCreatorRecord) window.StikerCreatorRecord.created(res.body.jobId, 'emoji');
        poll(res.body.jobId);
      })
      .catch(function () {
        busy = false;
        submit.disabled = false;
        setStatus('😔 Gagal terhubung ke server. Periksa koneksimu lalu coba lagi.');
      });
  });
})();
