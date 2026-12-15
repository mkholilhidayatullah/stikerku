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
  // Generasi job: respons polling/POST job lama (mis. tiba sesudah
  // timeout polling lalu pengguna mengirim lagi) tidak boleh menimpa
  // busy/status job yang sedang berjalan.
  var jobGen = 0;

  function restoreBusy() { busy = false; submit.disabled = false; }

  // POST awal dibatasi waktu agar tombol tidak mati selamanya bila
  // fetch menggantung.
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
    // Tangkap gaya+teks permintaan ini: respons yang baru tiba sesudah
    // pengguna ganti gaya (mis. ke Kutipan Chat/Animasi) atau mengubah
    // teks tidak boleh menampilkan pratinjau lama.
    var reqStyle = style;
    var reqText = text;
    preview.onload = function () {
      if (style !== reqStyle || input.value.trim() !== reqText) return;
      preview.hidden = false;
      previewNote.textContent = 'Pratinjau gaya ' + (reqStyle === 'brat' ? 'Brat' : 'TTP') + ' — hasil akhir bisa sedikit berbeda.';
    };
    preview.onerror = function () {
      if (style !== reqStyle || input.value.trim() !== reqText) return;
      preview.hidden = true;
      previewNote.textContent = 'Pratinjau belum bisa dimuat (pembuat stiker sibuk) — kamu tetap bisa menerbitkan.';
    };
    preview.src = 'https://api.nexray.eu.cc/maker/' + reqStyle + '?text=' + encodeURIComponent(reqText);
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
      if (window.localStorage.getItem('stikerku_premium') !== '1') return '';
      // Kode yang masa Premium-nya sudah lewat tidak boleh meloloskan
      // gerbang gaya Animasi. Tanpa tanggal = premium perangkat lama,
      // tetap berlaku seperti di premium.js/site.js. Tanggal rusak
      // dianggap kedaluwarsa (jangan lolos karena data korup).
      var exp = window.localStorage.getItem('stikerku_premium_expires');
      if (exp && !(Date.parse(exp) >= Date.now())) return '';
      return window.localStorage.getItem('stikerku_premium_code') || '';
    } catch (e) { /* abaikan */ }
    return '';
  }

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
              setStatus('🎉 Stikermu TERBIT di saluran ' + (data.channelName || 'Stikerku.id') + '! Buka salurannya untuk menyimpan stikermu.');
              openChannel.hidden = false;
              if (window.StikerUI) window.StikerUI.toast('success', 'Stiker teks terbit di saluran!');
            } finally { restoreBusy(); }
          } else if (data.state === 'failed' || data.state === 'expired') {
            clearInterval(timer);
            try {
              setStatus('😔 ' + (window.StikerApi ? window.StikerApi.friendlyError(data.error, 'Stikermu gagal dibuat. Coba lagi ya.') : (data.error || 'Stikermu gagal dibuat. Coba lagi ya.')));
            } finally { restoreBusy(); }
          } else if (data.state === 'processing' || data.state === 'relaying') {
            setStatus('⚙️ Stikermu sedang dibuat…');
          } else {
            setStatus(data.priority ? '⭐ Antrean prioritas Premium — stikermu didahulukan…' : '⏳ Stikermu masuk antrean…');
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
    var text = input.value.trim();
    if (!text) {
      if (window.StikerUI) window.StikerUI.toast('error', 'Tulis dulu teks stikernya ya.');
      input.focus();
      return;
    }
    var code = premiumCode();
    if (style === 'anim' && !code && !(window.StikerApi && window.StikerApi.isPremiumLocal())) {
      if (window.StikerUI) window.StikerUI.toast('error', 'Gaya Animasi khusus Premium. Aktifkan Premium dulu ya.');
      setStatus('⭐ Gaya Animasi khusus pelanggan Premium — aktifkan di halaman Premium (mulai Rp4.000).');
      return;
    }
    var gen = ++jobGen;
    busy = true;
    submit.disabled = true;
    openChannel.hidden = true;
    setStatus('Mengirim stikermu ke antrean…');
    var handedToPoll = false;
    try {
      var settings = { kind: 'text', textStyle: style, text: text };
      if (style === 'qc') settings.qcName = qcName.value.trim() || 'Teman';
      if (code) settings.premiumCode = code;
      if (window.StikerApi) { var pf = window.StikerApi.premiumFields(); if (pf.premiumToken) settings.premiumToken = pf.premiumToken; }
      var form = new FormData();
      form.append('settings', JSON.stringify(settings));
      fetchWithTimeout(API_BASE + '/api/channel-jobs', { method: 'POST', body: form, headers: { 'Idempotency-Key': window.StikerApi ? window.StikerApi.idempotencyKey() : String(Date.now()) } }, 60000)
        .then(function (r) { return r.json().then(function (j) { return { status: r.status, body: j }; }); })
        .then(function (res) {
          if (gen !== jobGen) return;
          if (!res.body.ok) {
            setStatus('😔 ' + (window.StikerApi ? window.StikerApi.friendlyError(res.body.error, 'Gagal mengirim. Coba lagi ya.') : (res.body.error || 'Gagal mengirim. Coba lagi ya.')));
            return;
          }
          setStatus(res.body.priority ? '⭐ Antrean prioritas Premium — stikermu didahulukan…' : '⏳ Stikermu masuk antrean…');
          if (window.StikerCreatorRecord) window.StikerCreatorRecord.created(res.body.jobId, 'text');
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

  refreshCounter();
})();
