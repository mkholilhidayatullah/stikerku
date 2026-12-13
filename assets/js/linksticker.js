/* ============================================================================
 * STIKERKU.ID — linksticker.js
 * Tempel Tautan Jadi Stiker: kirim job kind 'link' (tautan + detik mulai +
 * durasi) ke API antrean saluran; server mengunduh segmennya (yt-dlp +
 * ffmpeg) lalu menerbitkannya sebagai stiker bersuara.
 * ========================================================================== */
(function () {
  'use strict';

  var API_BASE = 'https://stikerku.pages.dev';
  var urlEl = document.getElementById('ls-url');
  var startEl = document.getElementById('ls-start');
  var durEl = document.getElementById('ls-duration');
  var submit = document.getElementById('ls-submit');
  var statusEl = document.getElementById('ls-status');
  var openChannel = document.getElementById('ls-open-channel');
  if (!urlEl || !submit) return;

  var busy = false;

  function setStatus(msg) {
    statusEl.hidden = !msg;
    statusEl.textContent = msg || '';
  }

  function premiumCode() {
    try {
      if (window.localStorage.getItem('stikerku_premium') === '1') {
        return window.localStorage.getItem('stikerku_premium_code') || '';
      }
    } catch (e) { /* abaikan */ }
    return '';
  }

  function poll(jobId, onFailed) {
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
            setStatus('🎉 Stikermu TERBIT di saluran ' + (data.channelName || 'Stikerku.id') + '! Buka salurannya untuk menyimpan stikermu.');
            openChannel.hidden = false;
            if (window.StikerUI) window.StikerUI.toast('success', 'Stiker dari tautan terbit di saluran!');
          } else if (data.state === 'failed' || data.state === 'expired') {
            clearInterval(timer);
            if (onFailed && onFailed()) return; // retry otomatis sekali
            busy = false;
            submit.disabled = false;
            setStatus('😔 ' + (window.StikerApi ? window.StikerApi.friendlyError(data.error, 'Stikermu gagal dibuat. Coba lagi ya.') : (data.error || 'Stikermu gagal dibuat. Coba lagi ya.')));
          } else if (data.state === 'processing' || data.state === 'relaying') {
            setStatus('⚙️ Server sedang mengunduh & membuat stikermu… (bisa ±1 menit)');
          } else {
            setStatus(data.priority ? '⭐ Antrean prioritas Premium — stikermu didahulukan…' : '⏳ Stikermu masuk antrean…');
          }
        })
        .catch(function () { /* jaringan berkedip: terus mencoba */ });
      if (tries > 120) {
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
    var url = urlEl.value.trim();
    if (!/^https?:\/\//i.test(url)) {
      if (window.StikerUI) window.StikerUI.toast('error', 'Tempel tautan video yang benar dulu ya.');
      urlEl.focus();
      return;
    }
    var start = Math.max(0, Math.min(7200, parseInt(startEl.value, 10) || 0));
    // ⭐ Premium: durasi segmen sampai 60 detik (server menegakkan ulang).
    var maxDur = (premiumCode() || (window.StikerApi && window.StikerApi.isPremiumLocal())) ? 60 : 25;
    var duration = Math.max(3, Math.min(maxDur, parseInt(durEl.value, 10) || 10));
    busy = true;
    submit.disabled = true;
    openChannel.hidden = true;
    setStatus('Mengirim tautanmu ke antrean…');
    var settings = { kind: 'link', url: url, start: start, duration: duration };
    var code = premiumCode();
    if (code) settings.premiumCode = code;
    if (window.StikerApi) { var pf = window.StikerApi.premiumFields(); if (pf.premiumToken) settings.premiumToken = pf.premiumToken; }
    // Retry andal (12 Des 2026): segmen YouTube dari detik 0 sempat
    // gagal sekali lalu berhasil. Kirim ulang otomatis MAKS 1x —
    // kegagalan jaringan/5xx memakai kunci idempoten yang SAMA (tidak
    // duplikat), kegagalan job memakai kunci baru + geser mulai 1 detik
    // bila mulai dari 0 (jalur unduh segmen awal yang rapuh).
    var attempt = 0;
    var idem = window.StikerApi ? window.StikerApi.idempotencyKey() : String(Date.now());
    function submitJob() {
      var form = new FormData();
      form.append('settings', JSON.stringify(settings));
      fetch(API_BASE + '/api/channel-jobs', { method: 'POST', body: form, headers: { 'Idempotency-Key': idem } })
        .then(function (r) { return r.json().then(function (j) { return { status: r.status, body: j }; }); })
        .then(function (res) {
          if (!res.body.ok) {
            if (attempt < 1 && res.status >= 500) { attempt++; setStatus('⏳ Server sibuk, mencoba lagi otomatis…'); setTimeout(submitJob, 3000); return; }
            busy = false;
            submit.disabled = false;
            setStatus('😔 ' + (window.StikerApi ? window.StikerApi.friendlyError(res.body.error, 'Gagal mengirim. Coba lagi ya.') : (res.body.error || 'Gagal mengirim. Coba lagi ya.')));
            return;
          }
          setStatus(res.body.priority ? '⭐ Antrean prioritas Premium — stikermu didahulukan…' : '⏳ Stikermu masuk antrean…');
          if (window.StikerCreatorRecord) window.StikerCreatorRecord.created(res.body.jobId, 'link');
          poll(res.body.jobId, function () {
            if (attempt >= 1) return false;
            attempt++;
            if (!settings.start) settings.start = 1;
            idem = window.StikerApi ? window.StikerApi.idempotencyKey() : String(Date.now());
            setStatus('⏳ Percobaan pertama gagal, mencoba lagi otomatis…');
            setTimeout(submitJob, 2000);
            return true;
          });
        })
        .catch(function () {
          if (attempt < 1) { attempt++; setStatus('⏳ Koneksi berkedip, mencoba lagi otomatis…'); setTimeout(submitJob, 3000); return; }
          busy = false;
          submit.disabled = false;
          setStatus('😔 Gagal terhubung ke server. Periksa koneksimu lalu coba lagi.');
        });
    }
    submitJob();
  });
})();
