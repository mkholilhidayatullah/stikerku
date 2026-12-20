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
  var quotaEl = document.getElementById('ls-quota');
  var openChannel = document.getElementById('ls-open-channel');
  if (!urlEl || !submit) return;

  var busy = false;
  var adminVerified = false;
  // Generasi job: respons polling/POST/retry job lama (mis. tiba
  // sesudah timeout polling lalu pengguna mengirim lagi) tidak boleh
  // menimpa busy/status job yang sedang berjalan.
  var jobGen = 0;

  function restoreBusy() { busy = false; submit.disabled = false; }

  // POST awal dibatasi waktu agar tombol tidak mati selamanya bila
  // fetch menggantung. Timeout masuk jalur retry otomatis yang sama.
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

  // Kuota gratis Buat Stiker dari Tautan: 3x/hari (server yang
  // menegakkan; tampilan ini membaca sisa resmi dari /api/link-quota
  // dan dari respons pembuatan/status job). Premium tanpa batas harian.
  function renderQuota(quota, premiumVerified) {
    if (quota && quota.admin) adminVerified = true;
    if (!quotaEl) return;
    if (adminVerified) {
      quotaEl.hidden = false;
      quotaEl.textContent = '🛡️ Admin: Buat Stiker dari Tautan tanpa batas harian.';
      return;
    }
    if (premiumVerified || (quota && quota.premium) ||
        (window.StikerApi && window.StikerApi.isPremiumLocal())) {
      quotaEl.hidden = false;
      quotaEl.textContent = '⭐ Premium: Buat Stiker dari Tautan tanpa batas harian.';
      return;
    }
    if (!quota || typeof quota.remaining !== 'number') return;
    quotaEl.hidden = false;
    if (quota.remaining > 0) {
      quotaEl.textContent = '🎟️ Gratis: sisa ' + quota.remaining + ' dari ' +
        (quota.limit || 3) + ' hari ini.';
    } else {
      quotaEl.innerHTML = '🎟️ Kuota gratis hari ini habis (' + (quota.limit || 3) +
        'x/hari). Besok bisa lagi, atau <a href="premium.html">aktifkan ⭐ Premium</a> untuk tanpa batas harian.';
    }
  }

  function fetchQuota() {
    if (window.StikerApi && window.StikerApi.isPremiumLocal()) { renderQuota(null, true); return; }
    var headers = {};
    var tok = window.StikerApi && window.StikerApi.accountToken ? window.StikerApi.accountToken() : '';
    if (tok) headers.Authorization = 'Bearer ' + tok;
    fetchWithTimeout(API_BASE + '/api/link-quota', { headers: headers }, 15000)
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (data) {
        if (data && data.ok) { if (data.adminVerified) adminVerified = true; renderQuota(data.quota, data.premiumVerified); }
      })
      .catch(function () { /* kuota tidak terbaca: sembunyikan, server tetap menegakkan */ });
  }
  fetchQuota();

  function premiumCode() {
    try {
      if (window.localStorage.getItem('stikerku_premium') !== '1') return '';
      // Kode yang masa Premium-nya sudah lewat tidak boleh meloloskan
      // durasi 60 detik. Tanpa tanggal = premium perangkat lama, tetap
      // berlaku seperti di premium.js/site.js. Tanggal rusak dianggap
      // kedaluwarsa (jangan lolos karena data korup).
      var exp = window.localStorage.getItem('stikerku_premium_expires');
      if (exp && !(Date.parse(exp) >= Date.now())) return '';
      return window.localStorage.getItem('stikerku_premium_code') || '';
    } catch (e) { /* abaikan */ }
    return '';
  }

  function poll(jobId, gen, onFailed) {
    var tries = 0;
    var timer = setInterval(function () {
      tries += 1;
      fetch(API_BASE + '/api/channel-jobs/' + jobId)
        .then(function (r) { return r.json(); })
        .then(function (data) {
          if (gen !== jobGen) { clearInterval(timer); return; } // job lama: abaikan, termasuk retry-nya
          if (data.quota) renderQuota(data.quota, data.priority);
          if (data.state === 'published') {
            clearInterval(timer);
            try {
              if (window.StikerCreatorRecord) window.StikerCreatorRecord.published(jobId);
              setStatus('🎉 Stikermu TERBIT di saluran ' + (data.channelName || 'Stikerku.id') + '! Buka salurannya untuk menyimpan stikermu.');
              openChannel.hidden = false;
              if (window.StikerUI) window.StikerUI.toast('success', 'Stiker dari tautan terbit di saluran!');
            } finally { restoreBusy(); }
          } else if (data.state === 'failed' || data.state === 'expired') {
            clearInterval(timer);
            if (onFailed && onFailed()) return; // retry otomatis sekali, busy diteruskan
            try {
              setStatus('😔 ' + (window.StikerApi ? window.StikerApi.friendlyError(data.error, 'Stikermu gagal dibuat. Coba lagi ya.') : (data.error || 'Stikermu gagal dibuat. Coba lagi ya.')));
            } finally { restoreBusy(); }
          } else if (data.state === 'processing' || data.state === 'relaying') {
            setStatus('⚙️ Server sedang mengunduh & membuat stikermu… (bisa ±1 menit)');
          } else {
            setStatus(data.priority ? '⭐ Antrean prioritas Premium — stikermu didahulukan…' : '⏳ Stikermu masuk antrean…');
          }
        })
        .catch(function () { /* jaringan berkedip: terus mencoba */ });
      if (tries > 120) {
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
    var url = urlEl.value.trim();
    if (!/^https?:\/\//i.test(url)) {
      if (window.StikerUI) window.StikerUI.toast('error', 'Tempel tautan video yang benar dulu ya.');
      urlEl.focus();
      return;
    }
    var start = Math.max(0, Math.min(7200, parseInt(startEl.value, 10) || 0));
    // ⭐ Premium: durasi segmen sampai 60 detik (server menegakkan ulang).
    var maxDur = (adminVerified || premiumCode() || (window.StikerApi && window.StikerApi.isPremiumLocal())) ? 60 : 25;
    var rawDur = parseInt(durEl.value, 10);
    var duration = Math.max(3, Math.min(maxDur, rawDur || 10));
    if (isNaN(rawDur) || rawDur !== duration) {
      // Jangan clamp diam-diam: beri tahu dan perbarui kotak isian
      // supaya yang terlihat sama dengan yang dikirim.
      durEl.value = String(duration);
      var clampMsg = isNaN(rawDur)
        ? 'Durasi kosong — dipakai ' + duration + ' detik ya.'
        : (rawDur > maxDur
          ? 'Durasi dibatasi ' + maxDur + ' detik' + (maxDur < 60 ? ' untuk gratis (⭐ Premium sampai 60)' : '') + ' — diubah jadi ' + duration + ' detik.'
          : 'Durasi minimal 3 detik — diubah jadi ' + duration + ' detik.');
      if (window.StikerUI) window.StikerUI.toast('error', clampMsg);
      setStatus('ℹ️ ' + clampMsg);
    } else {
      durEl.value = String(duration);
    }
    var gen = ++jobGen;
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
      if (gen !== jobGen) return; // retry job lama: jangan kirim/timpa apa pun
      var form = new FormData();
      form.append('settings', JSON.stringify(settings));
      fetchWithTimeout(API_BASE + '/api/channel-jobs', { method: 'POST', body: form, headers: { 'Idempotency-Key': idem } }, 60000)
        .then(function (r) { return r.json().then(function (j) { return { status: r.status, body: j }; }); })
        .then(function (res) {
          if (gen !== jobGen) return;
          if (!res.body.ok) {
            if (attempt < 1 && res.status >= 500) { attempt++; setStatus('⏳ Server sibuk, mencoba lagi otomatis…'); setTimeout(submitJob, 3000); return; }
            try {
              if (res.body.code === 'link_daily_limit') {
                renderQuota(res.body.quota || { limit: 3, remaining: 0 }, false);
                setStatus('🎟️ ' + (res.body.error || 'Kuota gratis hari ini sudah habis. Besok bisa lagi, atau aktifkan ⭐ Premium untuk tanpa batas harian.'));
                if (window.StikerUI) window.StikerUI.toast('error', 'Kuota gratis hari ini habis. Aktifkan Premium untuk tanpa batas ya.');
              } else {
                setStatus('😔 ' + (window.StikerApi ? window.StikerApi.friendlyError(res.body.error, 'Gagal mengirim. Coba lagi ya.') : (res.body.error || 'Gagal mengirim. Coba lagi ya.')));
              }
            } finally { restoreBusy(); }
            return;
          }
          if (res.body.quota) renderQuota(res.body.quota, res.body.priority);
          setStatus(res.body.priority ? '⭐ Antrean prioritas Premium — stikermu didahulukan…' : '⏳ Stikermu masuk antrean…');
          if (window.StikerCreatorRecord) window.StikerCreatorRecord.created(res.body.jobId, 'link');
          poll(res.body.jobId, gen, function () {
            if (attempt >= 1) return false;
            attempt++;
            if (!settings.start) settings.start = 1;
            idem = window.StikerApi ? window.StikerApi.idempotencyKey() : String(Date.now());
            setStatus('⏳ Percobaan pertama gagal, mencoba lagi otomatis…');
            setTimeout(submitJob, 2000);
            return true;
          });
        })
        .catch(function (e) {
          if (gen !== jobGen) return;
          if (attempt < 1) { attempt++; setStatus('⏳ Koneksi berkedip, mencoba lagi otomatis…'); setTimeout(submitJob, 3000); return; }
          try {
            setStatus(e && e.name === 'AbortError'
              ? '😔 Server lama merespons (lebih dari 60 detik). Periksa koneksimu lalu coba lagi.'
              : '😔 Gagal terhubung ke server. Periksa koneksimu lalu coba lagi.');
          } finally { restoreBusy(); }
        });
    }
    submitJob();
  });
})();
