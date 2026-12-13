/* ============================================================================
 * STIKERKU.ID — tts.js (⭐ Premium)
 * Stiker Suara dari Tulisan: foto + teks → job kind 'tts' ke antrean
 * saluran. Server membuat audio dari teks (Google TTS) lalu menerbitkan
 * stiker bersuara seperti job foto+audio biasa. Kode premium wajib ada
 * (divalidasi ulang di server).
 * ========================================================================== */
(function () {
  'use strict';

  var API_BASE = 'https://stikerku.pages.dev';
  var MAX_TEXT = 250;

  var lockEl = document.getElementById('tts-lock');
  var toolEl = document.getElementById('tts-tool');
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

  var fileInput = document.getElementById('tts-file');
  var photoPreview = document.getElementById('tts-photo-preview');
  var photoNote = document.getElementById('tts-photo-note');
  var textInput = document.getElementById('tts-text');
  var counter = document.getElementById('tts-counter');
  var submit = document.getElementById('tts-submit');
  var statusEl = document.getElementById('tts-status');
  var openChannel = document.getElementById('tts-open-channel');
  var photoFile = null;
  var busy = false;

  function setStatus(msg) {
    statusEl.hidden = !msg;
    statusEl.textContent = msg || '';
  }

  function premiumCode() {
    try { return window.localStorage.getItem('stikerku_premium_code') || ''; }
    catch (e) { return ''; }
  }

  fileInput.addEventListener('change', function () {
    var f = fileInput.files && fileInput.files[0];
    if (!f) return;
    if (f.size > 10 * 1024 * 1024) {
      window.StikerUI.toast('error', 'Foto terlalu besar (maks 10 MB).');
      return;
    }
    photoFile = f;
    photoPreview.src = URL.createObjectURL(f);
    photoPreview.hidden = false;
    photoNote.textContent = 'Foto siap: ' + f.name;
  });

  textInput.addEventListener('input', function () {
    if (textInput.value.length > MAX_TEXT) textInput.value = textInput.value.slice(0, MAX_TEXT);
    counter.textContent = String(textInput.value.length);
  });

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
            setStatus('🎉 Stiker suaramu TERBIT di saluran ' + (data.channelName || 'Stikerku.id') + '! Buka salurannya untuk mendengarkan & menyimpan.');
            openChannel.hidden = false;
            window.StikerUI.toast('success', 'Stiker suara terbit di saluran!');
          } else if (data.state === 'failed' || data.state === 'expired') {
            clearInterval(timer);
            busy = false;
            submit.disabled = false;
            setStatus('😔 ' + (window.StikerApi ? window.StikerApi.friendlyError(data.error, 'Stikermu gagal dibuat. Coba lagi ya.') : (data.error || 'Stikermu gagal dibuat. Coba lagi ya.')));
          } else if (data.state === 'processing' || data.state === 'relaying') {
            setStatus('⚙️ Suaramu sedang dibuat & stikermu diterbitkan…');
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
    if (!photoFile) {
      window.StikerUI.toast('error', 'Pilih fotonya dulu ya.');
      return;
    }
    var text = textInput.value.trim();
    if (!text) {
      window.StikerUI.toast('error', 'Tulis dulu kalimat yang mau dibacakan ya.');
      textInput.focus();
      return;
    }
    var code = premiumCode();
    if (!code && !(window.StikerApi && window.StikerApi.isPremiumLocal())) {
      window.StikerUI.toast('error', 'Kode premium tidak ditemukan di perangkat ini. Masukkan kodemu sekali lagi di halaman Premium ya.');
      setStatus('⭐ Kode premium belum tersimpan di perangkat ini — masukkan kodemu di halaman Premium, lalu kembali ke sini.');
      return;
    }
    busy = true;
    submit.disabled = true;
    openChannel.hidden = true;
    setStatus('Mengirim stikermu ke antrean…');
    var form = new FormData();
    form.append('settings', JSON.stringify({ kind: 'tts', text: text, premiumCode: code, premiumToken: (window.StikerApi ? window.StikerApi.premiumFields().premiumToken : undefined) }));
    form.append('media', photoFile, photoFile.name || 'foto.jpg');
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
        if (window.StikerCreatorRecord) window.StikerCreatorRecord.created(res.body.jobId, 'tts');
        poll(res.body.jobId);
      })
      .catch(function () {
        busy = false;
        submit.disabled = false;
        setStatus('😔 Gagal terhubung ke server. Periksa koneksimu lalu coba lagi.');
      });
  });
})();
