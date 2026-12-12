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
            setStatus('🎉 Stikermu TERBIT di saluran ' + (data.channelName || 'Stikerku.id') + '! Buka salurannya untuk menyimpan stikermu.');
            openChannel.hidden = false;
            if (window.StikerUI) window.StikerUI.toast('success', 'Stiker dari tautan terbit di saluran!');
          } else if (data.state === 'failed') {
            clearInterval(timer);
            busy = false;
            submit.disabled = false;
            setStatus('😔 ' + (data.error || 'Stikermu gagal dibuat. Coba lagi ya.'));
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
    var maxDur = premiumCode() ? 60 : 25;
    var duration = Math.max(3, Math.min(maxDur, parseInt(durEl.value, 10) || 10));
    busy = true;
    submit.disabled = true;
    openChannel.hidden = true;
    setStatus('Mengirim tautanmu ke antrean…');
    var settings = { kind: 'link', url: url, start: start, duration: duration };
    var code = premiumCode();
    if (code) settings.premiumCode = code;
    var form = new FormData();
    form.append('settings', JSON.stringify(settings));
    fetch(API_BASE + '/api/channel-jobs', { method: 'POST', body: form })
      .then(function (r) { return r.json().then(function (j) { return { status: r.status, body: j }; }); })
      .then(function (res) {
        if (!res.body.ok) {
          busy = false;
          submit.disabled = false;
          setStatus('😔 ' + (res.body.error || 'Gagal mengirim. Coba lagi ya.'));
          return;
        }
        setStatus(res.body.priority ? '⭐ Antrean prioritas Premium — stikermu didahulukan…' : '⏳ Stikermu masuk antrean…');
        if (window.StikerCreatorRecord) window.StikerCreatorRecord.created(res.body.jobId, 'link');
        poll(res.body.jobId);
      })
      .catch(function () {
        busy = false;
        submit.disabled = false;
        setStatus('😔 Gagal terhubung ke server. Periksa koneksimu lalu coba lagi.');
      });
  });
})();
