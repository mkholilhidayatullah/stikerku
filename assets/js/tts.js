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
  // Generasi job: respons polling/POST job lama (mis. tiba sesudah
  // timeout polling lalu pengguna mengirim lagi) tidak boleh menimpa
  // busy/status job yang sedang berjalan.
  var jobGen = 0;

  function safeToast(kind, msg) {
    try { if (window.StikerUI) window.StikerUI.toast(kind, msg); } catch (e) { /* abaikan */ }
  }
  function restoreBusy() { busy = false; submit.disabled = false; }

  // POST awal (termasuk unggah foto) dibatasi waktu agar tombol tidak
  // mati selamanya bila fetch menggantung.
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

  fileInput.addEventListener('change', function () {
    var f = fileInput.files && fileInput.files[0];
    if (!f) return;
    if (f.size > 10 * 1024 * 1024) {
      // Ditolak: bersihkan foto lama juga, supaya kiriman berikutnya
      // tidak diam-diam memakai foto sebelumnya.
      photoFile = null;
      photoPreview.hidden = true;
      photoPreview.removeAttribute('src');
      photoNote.textContent = 'Belum ada foto dipilih.';
      fileInput.value = '';
      safeToast('error', 'Foto terlalu besar (maks 10 MB).');
      return;
    }
    photoFile = f;
    photoPreview.onerror = function () {
      if (photoFile !== f) return; // sudah diganti foto lain
      photoFile = null;
      photoPreview.hidden = true;
      photoNote.textContent = 'Foto tidak bisa dibaca. Coba foto lain ya.';
      fileInput.value = '';
      safeToast('error', 'Foto tidak bisa dibaca. Coba foto lain ya.');
    };
    photoPreview.src = URL.createObjectURL(f);
    photoPreview.hidden = false;
    photoNote.textContent = 'Foto siap: ' + f.name;
  });

  textInput.addEventListener('input', function () {
    if (textInput.value.length > MAX_TEXT) textInput.value = textInput.value.slice(0, MAX_TEXT);
    counter.textContent = String(textInput.value.length);
  });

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
              setStatus('🎉 Stiker suaramu TERBIT di saluran ' + (data.channelName || 'Stikerku.id') + '! Buka salurannya untuk mendengarkan & menyimpan.');
              openChannel.hidden = false;
              safeToast('success', 'Stiker suara terbit di saluran!');
            } finally { restoreBusy(); }
          } else if (data.state === 'failed' || data.state === 'expired') {
            clearInterval(timer);
            try {
              setStatus('😔 ' + (window.StikerApi ? window.StikerApi.friendlyError(data.error, 'Stikermu gagal dibuat. Coba lagi ya.') : (data.error || 'Stikermu gagal dibuat. Coba lagi ya.')));
            } finally { restoreBusy(); }
          } else if (data.state === 'processing' || data.state === 'relaying') {
            setStatus('⚙️ Suaramu sedang dibuat & stikermu diterbitkan…');
          } else {
            setStatus('⭐ Antrean prioritas Premium — stikermu didahulukan…');
          }
        })
        .catch(function () { /* jaringan berkedip: terus mencoba */ });
      if (tries > 90) {
        clearInterval(timer);
        if (gen !== jobGen) return;
        try {
          setStatus('Stikermu masih diproses lebih lama dari biasa. Cek salurannya sebentar lagi ya.');
          openChannel.hidden = false;
        } finally { restoreBusy(); }
      }
    }, 3000);
  }

  submit.addEventListener('click', function () {
    if (busy) return;
    if (!photoFile) {
      safeToast('error', 'Pilih fotonya dulu ya.');
      return;
    }
    var text = textInput.value.trim();
    if (!text) {
      safeToast('error', 'Tulis dulu kalimat yang mau dibacakan ya.');
      textInput.focus();
      return;
    }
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
    setStatus('Mengirim stikermu ke antrean…');
    var handedToPoll = false;
    try {
      var form = new FormData();
      form.append('settings', JSON.stringify({ kind: 'tts', text: text, premiumCode: code, premiumToken: (window.StikerApi ? window.StikerApi.premiumFields().premiumToken : undefined) }));
      form.append('media', photoFile, photoFile.name || 'foto.jpg');
      fetchWithTimeout(API_BASE + '/api/channel-jobs', { method: 'POST', body: form, headers: { 'Idempotency-Key': window.StikerApi ? window.StikerApi.idempotencyKey() : String(Date.now()) } }, 60000)
        .then(function (r) { return r.json().then(function (j) { return { status: r.status, body: j }; }); })
        .then(function (res) {
          if (gen !== jobGen) return;
          if (!res.body.ok) {
            setStatus('😔 ' + (window.StikerApi ? window.StikerApi.friendlyError(res.body.error, 'Gagal mengirim. Coba lagi ya.') : (res.body.error || 'Gagal mengirim. Coba lagi ya.')));
            return;
          }
          setStatus('⭐ Antrean prioritas Premium — stikermu didahulukan…');
          if (window.StikerCreatorRecord) window.StikerCreatorRecord.created(res.body.jobId, 'tts');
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
          if (!handedToPoll && gen === jobGen) restoreBusy();
        });
    } catch (e) {
      if (gen === jobGen) { restoreBusy(); setStatus('😔 Gagal mengirim. Coba lagi ya.'); }
    }
  });
})();
