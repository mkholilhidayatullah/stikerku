/* ============================================================================
 * STIKERKU.ID — teks.js
 * Stiker Teks: ketik + pilih gaya (brat/ttp/qc) → job kind 'text' ke API
 * antrean saluran (settings saja, tanpa berkas) → pantau status → terbit.
 * Pratinjau brat/ttp memakai URL gambar API pembuat yang sama (tampil
 * sebagai <img>); qc dibuat lewat POST di server sehingga pratinjaunya
 * baru terlihat setelah terbit (di saluran/galeri).
 * ========================================================================== */
(function () {
  'use strict';

  var API_BASE = 'https://stikerku.pages.dev';
  var MAX_TEXT = 100;

  var input = document.getElementById('teks-input');
  var counter = document.getElementById('teks-counter');
  var styleBtns = Array.prototype.slice.call(document.querySelectorAll('.teks-style'));
  var qcWrap = document.getElementById('qc-name-wrap');
  var qcName = document.getElementById('qc-name');
  var preview = document.getElementById('teks-preview');
  var previewNote = document.getElementById('teks-preview-note');
  var submit = document.getElementById('teks-submit');
  var statusEl = document.getElementById('teks-status');
  var openChannel = document.getElementById('teks-open-channel');

  var style = 'brat';
  var previewTimer = null;
  var busy = false;

  function setStatus(msg) {
    statusEl.hidden = !msg;
    statusEl.textContent = msg || '';
  }

  function refreshCounter() {
    counter.textContent = String(input.value.length);
  }

  function refreshPreview() {
    var text = input.value.trim();
    if (style === 'anim') {
      preview.hidden = true;
      previewNote.textContent = 'Gaya Animasi dirender di server (huruf berganti 8 warna) — hasilnya terlihat setelah terbit di saluran & galeri. Khusus Premium.';
      return;
    }
    if (style === 'qc') {
      preview.hidden = true;
      previewNote.textContent = 'Gaya Kutipan Chat dibuat di server — hasilnya terlihat setelah terbit di saluran & galeri.';
      return;
    }
    if (!text) {
      preview.hidden = true;
      previewNote.textContent = 'Pratinjau muncul di sini saat kamu mengetik.';
      return;
    }
    previewNote.textContent = 'Memuat pratinjau…';
    preview.onload = function () {
      preview.hidden = false;
      previewNote.textContent = 'Pratinjau gaya ' + (style === 'brat' ? 'Brat' : 'TTP') + ' — hasil akhir bisa sedikit berbeda.';
    };
    preview.onerror = function () {
      preview.hidden = true;
      previewNote.textContent = 'Pratinjau belum bisa dimuat (pembuat stiker sibuk) — kamu tetap bisa menerbitkan.';
    };
    preview.src = 'https://api.nexray.eu.cc/maker/' + style + '?text=' + encodeURIComponent(text);
  }

  function schedulePreview() {
    if (previewTimer) clearTimeout(previewTimer);
    previewTimer = setTimeout(refreshPreview, 450);
  }

  input.addEventListener('input', function () {
    if (input.value.length > MAX_TEXT) input.value = input.value.slice(0, MAX_TEXT);
    refreshCounter();
    schedulePreview();
  });

  styleBtns.forEach(function (btn) {
    btn.addEventListener('click', function () {
      style = btn.getAttribute('data-style');
      styleBtns.forEach(function (b) {
        var on = b === btn;
        b.classList.toggle('active', on);
        b.setAttribute('aria-checked', on ? 'true' : 'false');
      });
      qcWrap.hidden = style !== 'qc';
      refreshPreview();
    });
  });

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
            if (window.StikerUI) window.StikerUI.toast('success', 'Stiker teks terbit di saluran!');
          } else if (data.state === 'failed' || data.state === 'expired') {
            clearInterval(timer);
            busy = false;
            submit.disabled = false;
            setStatus('😔 ' + (window.StikerApi ? window.StikerApi.friendlyError(data.error, 'Stikermu gagal dibuat. Coba lagi ya.') : (data.error || 'Stikermu gagal dibuat. Coba lagi ya.')));
          } else if (data.state === 'processing' || data.state === 'relaying') {
            setStatus('⚙️ Stikermu sedang dibuat…');
          } else {
            setStatus(data.priority ? '⭐ Antrean prioritas Premium — stikermu didahulukan…' : '⏳ Stikermu masuk antrean…');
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
    var text = input.value.trim();
    if (!text) {
      if (window.StikerUI) window.StikerUI.toast('error', 'Tulis dulu teks stikernya ya.');
      input.focus();
      return;
    }
    var code = premiumCode();
    if (style === 'anim' && !code && !(window.StikerApi && window.StikerApi.isPremiumLocal())) {
      if (window.StikerUI) window.StikerUI.toast('error', 'Gaya Animasi khusus Premium. Aktifkan Premium dulu ya.');
      setStatus('⭐ Gaya Animasi khusus pelanggan Premium — aktifkan di halaman Premium (mulai Rp7.000).');
      return;
    }
    busy = true;
    submit.disabled = true;
    openChannel.hidden = true;
    setStatus('Mengirim stikermu ke antrean…');
    var settings = { kind: 'text', textStyle: style, text: text };
    if (style === 'qc') settings.qcName = qcName.value.trim() || 'Teman';
    if (code) settings.premiumCode = code;
    if (window.StikerApi) { var pf = window.StikerApi.premiumFields(); if (pf.premiumToken) settings.premiumToken = pf.premiumToken; }
    var form = new FormData();
    form.append('settings', JSON.stringify(settings));
    fetch(API_BASE + '/api/channel-jobs', { method: 'POST', body: form, headers: { 'Idempotency-Key': window.StikerApi ? window.StikerApi.idempotencyKey() : String(Date.now()) } })
      .then(function (r) { return r.json().then(function (j) { return { status: r.status, body: j }; }); })
      .then(function (res) {
        if (!res.body.ok) {
          busy = false;
          submit.disabled = false;
          setStatus('😔 ' + (window.StikerApi ? window.StikerApi.friendlyError(res.body.error, 'Gagal mengirim. Coba lagi ya.') : (res.body.error || 'Gagal mengirim. Coba lagi ya.')));
          return;
        }
        setStatus(res.body.priority ? '⭐ Antrean prioritas Premium — stikermu didahulukan…' : '⏳ Stikermu masuk antrean…');
        if (window.StikerCreatorRecord) window.StikerCreatorRecord.created(res.body.jobId, 'text');
        poll(res.body.jobId);
      })
      .catch(function () {
        busy = false;
        submit.disabled = false;
        setStatus('😔 Gagal terhubung ke server. Periksa koneksimu lalu coba lagi.');
      });
  });

  refreshCounter();
})();
