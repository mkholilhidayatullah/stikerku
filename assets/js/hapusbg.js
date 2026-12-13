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
    origPreview.src = URL.createObjectURL(f);
    origPreview.hidden = false;
    origNote.textContent = 'Foto siap: ' + f.name;
    runBtn.disabled = false;
  });

  runBtn.addEventListener('click', function () {
    if (busy || !photoFile) return;
    var code = premiumCode();
    if (!code && !(window.StikerApi && window.StikerApi.isPremiumLocal())) {
      window.StikerUI.toast('error', 'Kode premium tidak ditemukan di perangkat ini. Masukkan kodemu sekali lagi di halaman Premium ya.');
      setStatus('⭐ Kode premium belum tersimpan di perangkat ini — masukkan kodemu di halaman Premium, lalu kembali ke sini.');
      return;
    }
    busy = true;
    runBtn.disabled = true;
    setStatus('✂️ Sedang memotong latar… (biasanya 5–20 detik)');
    var form = new FormData();
    form.append('media', photoFile, photoFile.name || 'foto.jpg');
    form.append('premiumCode', code);
    if (window.StikerApi) { var pf3 = window.StikerApi.premiumFields(); if (pf3.premiumToken) form.append('premiumToken', pf3.premiumToken); }
    fetch(API_BASE + '/api/removebg', { method: 'POST', body: form })
      .then(function (r) {
        if (!r.ok) {
          return r.json().catch(function () { return {}; }).then(function (j) {
            throw new Error(j.error || 'Pemotong latar gagal. Coba lagi ya.');
          });
        }
        return r.blob();
      })
      .then(function (blob) {
        var url = URL.createObjectURL(blob);
        var img = new Image();
        img.onload = function () {
          ctx.clearRect(0, 0, 512, 512);
          var s = Math.min(512 / img.width, 512 / img.height);
          var w = img.width * s, h = img.height * s;
          ctx.drawImage(img, (512 - w) / 2, (512 - h) / 2, w, h);
          resultPanel.hidden = false;
          setStatus('✅ Latar terpotong! Unduh hasilnya di bawah.');
          window.StikerUI.toast('success', 'Latar berhasil dihapus!');
          busy = false;
          runBtn.disabled = false;
          resultPanel.scrollIntoView({ behavior: 'smooth', block: 'start' });
        };
        img.onerror = function () {
          busy = false;
          runBtn.disabled = false;
          setStatus('😔 Hasil dari server tidak bisa dibaca. Coba lagi ya.');
        };
        img.src = url;
      })
      .catch(function (e) {
        busy = false;
        runBtn.disabled = false;
        setStatus('😔 ' + (e.message || 'Gagal terhubung ke server. Coba lagi ya.'));
      });
  });

  function download(type) {
    canvas.toBlob(function (blob) {
      if (!blob) { window.StikerUI.toast('error', 'Gagal membuat berkas. Coba lagi ya.'); return; }
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'tanpa-latar-stikerku.' + (type === 'webp' ? 'webp' : 'png');
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
      window.StikerUI.toast('success', 'Tersimpan! Hasilnya berlatar transparan.');
    }, type === 'webp' ? 'image/webp' : 'image/png', 0.92);
  }
  document.getElementById('hb-download-webp').addEventListener('click', function () { download('webp'); });
  document.getElementById('hb-download-png').addEventListener('click', function () { download('png'); });
})();
