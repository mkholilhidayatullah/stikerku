/* ============================================================================
 * STIKERKU.ID — hapusbg.js (⭐ Premium)
 * Hapus Latar Foto: unggah → POST /api/removebg (server memotong latar,
 * kode premium divalidasi di server) → hasil transparan digambar ke
 * canvas 512×512 (contain) → unduh WebP/PNG.
 * ========================================================================== */
(function () {
  'use strict';

  var API_BASE = 'https://stikerku.pages.dev';

  var lockEl = document.getElementById('hb-lock');
  var toolEl = document.getElementById('hb-tool');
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

  var fileInput = document.getElementById('hb-file');
  var origPreview = document.getElementById('hb-orig-preview');
  var origNote = document.getElementById('hb-orig-note');
  var runBtn = document.getElementById('hb-run');
  var statusEl = document.getElementById('hb-status');
  var resultPanel = document.getElementById('hb-result-panel');
  var canvas = document.getElementById('hb-canvas');
  var ctx = canvas.getContext('2d');
  var photoFile = null;
  var busy = false;
  // Generasi proses: naik tiap foto baru dipilih / proses dimulai, agar
  // hasil proses foto lama tidak tampil sesudah pengguna mengganti foto.
  var runGen = 0;

  function safeToast(kind, msg) {
    try { if (window.StikerUI) window.StikerUI.toast(kind, msg); } catch (e) { /* abaikan */ }
  }
  // Tombol hanya hidup bila ada foto yang valid untuk diproses.
  function restoreBusy() { busy = false; runBtn.disabled = !photoFile; }

  // POST dibatasi waktu (pemotong latar biasanya 5–20 detik, beri 120):
  // tanpa ini fetch menggantung membuat tombol mati selamanya.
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
    runGen += 1; // foto berganti: hasil proses lama tidak boleh tampil
    // Hasil lama disembunyikan begitu foto baru dipilih, jangan sampai
    // pengguna mengunduh hasil foto sebelumnya mengira itu foto baru.
    resultPanel.hidden = true;
    if (f.size > 10 * 1024 * 1024) {
      // Ditolak: bersihkan foto lama juga, supaya tombol proses tidak
      // diam-diam memproses foto sebelumnya.
      photoFile = null;
      origPreview.hidden = true;
      origPreview.removeAttribute('src');
      origNote.textContent = 'Belum ada foto dipilih.';
      runBtn.disabled = true;
      fileInput.value = '';
      if (!busy) setStatus('');
      safeToast('error', 'Foto terlalu besar (maks 10 MB).');
      return;
    }
    photoFile = f;
    origPreview.onerror = function () {
      if (photoFile !== f) return; // sudah diganti foto lain
      photoFile = null;
      origPreview.hidden = true;
      origNote.textContent = 'Foto tidak bisa dibaca. Coba foto lain ya.';
      runBtn.disabled = true;
      fileInput.value = '';
      safeToast('error', 'Foto tidak bisa dibaca. Coba foto lain ya.');
    };
    origPreview.src = URL.createObjectURL(f);
    origPreview.hidden = false;
    origNote.textContent = 'Foto siap: ' + f.name;
    runBtn.disabled = busy; // bila proses lama jalan, tunggu ia selesai
    if (!busy) setStatus('');
  });

  runBtn.addEventListener('click', function () {
    if (busy || !photoFile) return;
    var code = premiumCode();
    if (!code && !(window.StikerApi && window.StikerApi.isPremiumLocal())) {
      safeToast('error', 'Kode premium tidak ditemukan di perangkat ini. Masukkan kodemu sekali lagi di halaman Premium ya.');
      setStatus('⭐ Kode premium belum tersimpan di perangkat ini — masukkan kodemu di halaman Premium, lalu kembali ke sini.');
      return;
    }
    var gen = ++runGen;
    busy = true;
    runBtn.disabled = true;
    resultPanel.hidden = true;
    setStatus('✂️ Sedang memotong latar… (biasanya 5–20 detik)');
    try {
      var form = new FormData();
      form.append('media', photoFile, photoFile.name || 'foto.jpg');
      form.append('premiumCode', code);
      if (window.StikerApi) { var pf3 = window.StikerApi.premiumFields(); if (pf3.premiumToken) form.append('premiumToken', pf3.premiumToken); }
      fetchWithTimeout(API_BASE + '/api/removebg', { method: 'POST', body: form }, 120000)
        .then(function (r) {
          if (!r.ok) {
            return r.json().catch(function () { return {}; }).then(function (j) {
              throw new Error(j.error || 'Pemotong latar gagal. Coba lagi ya.');
            });
          }
          return r.blob();
        })
        .then(function (blob) {
          return new Promise(function (resolve, reject) {
            var img = new Image();
            img.onload = function () { resolve(img); };
            img.onerror = function () { reject(new Error('Hasil dari server tidak bisa dibaca. Coba lagi ya.')); };
            img.src = URL.createObjectURL(blob);
          });
        })
        .then(function (img) {
          if (gen !== runGen) return; // foto sudah diganti di tengah jalan
          ctx.clearRect(0, 0, 512, 512);
          var sc = Math.min(512 / img.width, 512 / img.height);
          var w = img.width * sc, h = img.height * sc;
          ctx.drawImage(img, (512 - w) / 2, (512 - h) / 2, w, h);
          resultPanel.hidden = false;
          setStatus('✅ Latar terpotong! Unduh hasilnya di bawah.');
          safeToast('success', 'Latar berhasil dihapus!');
          resultPanel.scrollIntoView({ behavior: 'smooth', block: 'start' });
        })
        .catch(function (e) {
          if (gen !== runGen) return;
          setStatus('😔 ' + (e && e.name === 'AbortError'
            ? 'Server lama merespons (lebih dari 120 detik). Coba lagi ya.'
            : ((e && e.message) || 'Gagal terhubung ke server. Coba lagi ya.')));
        })
        .finally(function () {
          // busy/tombol selalu pulih, termasuk sesudah timeout, galat
          // baca hasil, atau foto diganti di tengah proses.
          restoreBusy();
        });
    } catch (e) {
      restoreBusy();
      setStatus('😔 Gagal mengirim. Coba lagi ya.');
    }
  });

  function download(type) {
    canvas.toBlob(function (blob) {
      if (!blob) { safeToast('error', 'Gagal membuat berkas. Coba lagi ya.'); return; }
      var ext = /webp/i.test(blob.type || '') ? 'webp' : 'png';
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'tanpa-latar-stikerku.' + ext;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
      safeToast('success', 'Tersimpan! Hasilnya berlatar transparan.' + (type === 'webp' && ext !== 'webp' ? ' (format PNG, perambanmu belum mendukung WebP)' : ''));
    }, type === 'webp' ? 'image/webp' : 'image/png', 0.92);
  }
  document.getElementById('hb-download-webp').addEventListener('click', function () { download('webp'); });
  document.getElementById('hb-download-png').addEventListener('click', function () { download('png'); });
})();
