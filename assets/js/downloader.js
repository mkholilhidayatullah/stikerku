/* ============================================================================
 * STIKERKU.ID — downloader.js
 * Halaman Downloader: tempel tautan -> kenali platform -> unduh SUNGGUHAN
 * lewat API unduh StikerKu (layanan kecil di server pemilik, folder
 * stikerku-api). Bila API belum aktif / sedang bermasalah / platform
 * menolak, halaman ini jujur menampilkannya dan menawarkan cadangan
 * Bot WhatsApp StikerKu (fitur auto-download) seperti sebelumnya.
 * ========================================================================== */
(function () {
  'use strict';

  /* ------------------------------------------------------------------------
   * ALAMAT API UNDUH — WAJIB DIGANTI setelah stikerku-api terpasang di
   * server (KiosPanel). Contoh: 'https://unduh.contoh-domain.com' atau
   * 'http://ALAMAT-SERVER:PORT'. TANPA garis miring di akhir.
   * Selama masih berisi tulisan PLACEHOLDER, halaman otomatis memakai
   * mode cadangan Bot WhatsApp (tidak memanggil jaringan sama sekali).
   * ---------------------------------------------------------------------- */
  var API_BASE = 'https://stikerku.pages.dev';

  var WA_NUMBER = '6285713451380';
  var RECENT_KEY = 'stikerku_recent_links';
  var RECENT_MAX = 8;
  var API_TIMEOUT_MS = 150000;

  var PLATFORMS = [
    { key: 'youtube',   label: 'YouTube',    hosts: ['youtube.com', 'youtu.be', 'music.youtube.com'], color: '#FF5A5A', emoji: '▶️' },
    { key: 'tiktok',    label: 'TikTok',     hosts: ['tiktok.com'],                                    color: '#7FD1F0', emoji: '🎵' },
    { key: 'instagram', label: 'Instagram',  hosts: ['instagram.com', 'instagr.am'],                   color: '#FF8FAB', emoji: '📸' },
    { key: 'facebook',  label: 'Facebook',   hosts: ['facebook.com', 'fb.watch', 'fb.com'],            color: '#7C9FF5', emoji: '👍' },
    { key: 'pinterest', label: 'Pinterest',  hosts: ['pinterest.com', 'pin.it'],                       color: '#F06A6A', emoji: '📌' },
    { key: 'x',         label: 'X (Twitter)', hosts: ['x.com', 'twitter.com'],                         color: '#9AA3B2', emoji: '✖️' }
  ];

  function apiConfigured() {
    return !!API_BASE && API_BASE.indexOf('PLACEHOLDER') === -1;
  }

  function detectPlatform(rawUrl) {
    var url;
    try { url = new URL(rawUrl); } catch (e) { return null; }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    var host = url.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');
    for (var i = 0; i < PLATFORMS.length; i++) {
      for (var j = 0; j < PLATFORMS[i].hosts.length; j++) {
        var h = PLATFORMS[i].hosts[j];
        if (host === h || host.slice(-(h.length + 1)) === '.' + h) return PLATFORMS[i];
      }
    }
    return null;
  }

  function isProbablyUrl(text) {
    return /^https?:\/\/\S+\.\S+/i.test((text || '').trim());
  }

  function loadRecent() {
    try {
      var arr = JSON.parse(window.localStorage.getItem(RECENT_KEY) || '[]');
      return Array.isArray(arr) ? arr : [];
    } catch (e) { return []; }
  }

  function saveRecent(entry) {
    var arr = loadRecent().filter(function (e) { return e.url !== entry.url; });
    arr.unshift(entry);
    arr = arr.slice(0, RECENT_MAX);
    try { window.localStorage.setItem(RECENT_KEY, JSON.stringify(arr)); } catch (e) { /* abaikan */ }
    return arr;
  }

  /* mediaUrl dari server WAJIB ada & bentuknya masuk akal sebelum
     dianggap sukses: absolut http(s) dipakai apa adanya, relatif
     digabung ke API_BASE. Tanpa mediaUrl / bentuk aneh (skema lain,
     protocol-relative) = gagal -> pesan + cadangan Bot WhatsApp,
     bukan tombol unduh ke alamat rusak seperti "API_BASEundefined". */
  function resolveMediaUrl(mediaUrl) {
    if (typeof mediaUrl !== 'string') return null;
    var u = mediaUrl.trim();
    if (!u || /[\s\\]/.test(u)) return null;
    if (/^https?:\/\//i.test(u)) {
      try {
        var parsed = new URL(u);
        return (parsed.protocol === 'http:' || parsed.protocol === 'https:') ? u : null;
      } catch (e) { return null; }
    }
    if (u.slice(0, 2) === '//' || /^[a-z][a-z0-9+.-]*:/i.test(u)) return null;
    return API_BASE.replace(/\/+$/, '') + (u.charAt(0) === '/' ? u : '/' + u);
  }

  function waLinkFor(url) {
    var text = 'Halo Bot StikerKu! Tolong unduhkan ini ya:\n' + url;
    return 'https://wa.me/' + WA_NUMBER + '?text=' + encodeURIComponent(text);
  }

  document.addEventListener('DOMContentLoaded', function () {
    var form = document.getElementById('dl-form');
    if (!form) return;
    var input = document.getElementById('dl-input');
    var progress = document.getElementById('dl-progress');
    var success = document.getElementById('dl-success');
    var result = document.getElementById('dl-result');
    var errorBox = document.getElementById('dl-error');
    var recentWrap = document.getElementById('dl-recent');
    var recentList = document.getElementById('dl-recent-list');
    var busy = false;

    function hideAll() {
      progress.hidden = true;
      success.hidden = true;
      result.hidden = true;
      errorBox.hidden = true;
    }

    function renderRecent() {
      var arr = loadRecent();
      if (!arr.length) { recentWrap.hidden = true; return; }
      recentWrap.hidden = false;
      recentList.innerHTML = '';
      arr.forEach(function (e) {
        var li = document.createElement('li');
        var a = document.createElement('a');
        a.href = '#';
        a.innerHTML = '<span class="recent-badge"></span><span class="recent-url"></span>';
        a.querySelector('.recent-badge').textContent = e.label;
        a.querySelector('.recent-url').textContent = e.url;
        a.addEventListener('click', function (ev) {
          ev.preventDefault();
          input.value = e.url;
          processUrl(e.url);
          input.scrollIntoView({ behavior: 'smooth', block: 'center' });
        });
        li.appendChild(a);
        recentList.appendChild(li);
      });
    }

    function showError(msg) {
      hideAll();
      errorBox.hidden = false;
      errorBox.querySelector('[data-error-text]').textContent = msg;
    }

    function fillPlatform(card, platform, raw) {
      card.querySelector('[data-platform-emoji]').textContent = platform.emoji;
      card.querySelector('[data-platform-label]').textContent = platform.label;
      card.querySelector('[data-platform-url]').textContent = raw;
      card.style.setProperty('--platform-color', platform.color);
    }

    function showProgress(platform, raw) {
      hideAll();
      fillPlatform(progress, platform, raw);
      progress.querySelector('[data-progress-text]').textContent =
        'Kiko lagi mengambil media dari ' + platform.label + '… biasanya 5–60 detik.';
      progress.hidden = false;
    }

    function showSuccess(platform, raw, data) {
      hideAll();
      fillPlatform(success, platform, raw);
      success.querySelector('[data-success-title]').textContent = data.title || 'Media ' + platform.label;
      success.querySelector('[data-success-file]').textContent = data.filename || '';
      var fileUrl = resolveMediaUrl(data.mediaUrl);
      if (!fileUrl) {
        showFallback(platform, raw,
          'Server unduh tidak mengembalikan tautan file yang valid, jadi unduhan langsung dibatalkan.');
        return;
      }
      var btn = success.querySelector('[data-download-button]');
      btn.href = fileUrl;
      btn.setAttribute('download', data.filename || '');
      success.hidden = false;
      // TANPA unduh otomatis (17 Des 2026): auto-click + ketuk tombol =
      // dua unduhan nama sama, Android bisa menghapus/menimpa yang
      // pertama sehingga file tidak dapat diakses (ERR_FILE_NOT_FOUND).
      // Pengguna mengetuk tombol Unduh File satu kali.
      window.StikerUI.toast('success', 'Siap! Ketuk tombol Unduh File untuk menyimpan ' + platform.label + '-nya.');
    }

    function showFallback(platform, raw, reason) {
      hideAll();
      fillPlatform(result, platform, raw);
      result.querySelector('[data-fallback-reason]').textContent = reason;
      result.querySelector('[data-wa-button]').href = waLinkFor(raw);
      result.hidden = false;
      window.StikerUI.toast('info', 'Unduh langsung belum berhasil — cadangan Bot WhatsApp ditampilkan.');
    }

    function friendlyError(status, platform) {
      if (status === 502 || status === 503 || status === 504) {
        return platform.label + ' sedang menolak diambil langsung (server unduh tidak mendapat jawaban dari platform). ' +
          'Pastikan tautannya publik, lalu coba lagi beberapa menit lagi — atau pakai cadangan Bot WhatsApp di bawah.';
      }
      if (status === 404) {
        return 'Media dari tautan itu tidak ditemukan. Mungkin sudah dihapus, privat, atau tautannya salah salin.';
      }
      if (status === 413) {
        return 'Medianya terlalu besar untuk diunduh langsung. Coba tautan yang lebih pendek/kecil, atau pakai Bot WhatsApp.';
      }
      return 'Server unduh sedang bermasalah (kode ' + status + '). Coba lagi sebentar lagi, atau pakai cadangan Bot WhatsApp di bawah.';
    }

    function callApi(raw, platform) {
      var ctrl = ('AbortController' in window) ? new AbortController() : null;
      var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, API_TIMEOUT_MS) : null;
      return fetch(API_BASE.replace(/\/+$/, '') + '/api/download', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: raw, quality: '720', maxHeight: 720 }),
        signal: ctrl ? ctrl.signal : undefined
      }).then(function (resp) {
        /* timeout TETAP aktif sampai resp.json() selesai dibaca:
           header cepat tapi body macet tidak boleh menggantung */
        return resp.json().catch(function (err) {
          if (err && err.name === 'AbortError') throw err;
          return null;
        }).then(function (data) {
          if (timer) clearTimeout(timer);
          if (!resp.ok || !data || !data.ok) {
            throw new Error(window.StikerApi ? window.StikerApi.friendlyError(data && data.error, friendlyError(resp.status, platform)) : ((data && data.error) || friendlyError(resp.status, platform)));
          }
          if (!resolveMediaUrl(data.mediaUrl)) {
            throw new Error('Server unduh tidak mengembalikan tautan file yang valid.');
          }
          return data;
        });
      }).catch(function (err) {
        if (timer) clearTimeout(timer);
        if (err && err.name === 'AbortError') {
          throw new Error('Server unduh terlalu lama menjawab (lebih dari ' + Math.round(API_TIMEOUT_MS / 1000) + ' detik).');
        }
        throw err;
      });
    }

    function processUrl(raw) {
      if (busy) return;
      if (!raw) {
        showError('Tempel dulu tautannya ya — kolomnya masih kosong.');
        return;
      }
      if (!isProbablyUrl(raw)) {
        showError('Hmm, itu sepertinya bukan tautan yang valid. Pastikan diawali http:// atau https:// lalu coba lagi.');
        return;
      }
      var platform = detectPlatform(raw);
      if (!platform) {
        showError('Platform dari tautan ini belum didukung. Yang didukung: YouTube, TikTok, Instagram, Facebook, Pinterest, dan X.');
        return;
      }
      saveRecent({ url: raw, label: platform.label });
      renderRecent();

      if (!apiConfigured()) {
        showFallback(platform, raw,
          'Mode unduh langsung belum diaktifkan di situs ini, jadi untuk sekarang Kiko teruskan ke Bot WhatsApp ya.');
        return;
      }
      busy = true;
      showProgress(platform, raw);
      callApi(raw, platform).then(function (data) {
        busy = false;
        showSuccess(platform, raw, data);
      }).catch(function (err) {
        busy = false;
        showFallback(platform, raw, 'Unduh langsung gagal: ' + (err.message || 'kesalahan jaringan.'));
      });
    }

    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      processUrl((input.value || '').trim());
    });

    var pasteBtn = document.getElementById('dl-paste');
    if (pasteBtn && navigator.clipboard && navigator.clipboard.readText) {
      pasteBtn.addEventListener('click', function () {
        navigator.clipboard.readText().then(function (text) {
          if (text) { input.value = text; input.focus(); }
        }).catch(function () {
          window.StikerUI.toast('error', 'Tidak bisa membaca clipboard. Tempel manual dengan tekan-lama kolomnya ya.');
        });
      });
    } else if (pasteBtn) {
      pasteBtn.hidden = true;
    }

    renderRecent();
  });

  // Diekspor kecil-kecilan untuk pengujian manual di konsol.
  window.StikerDownloader = { detectPlatform: detectPlatform, apiConfigured: apiConfigured, resolveMediaUrl: resolveMediaUrl, API_BASE: API_BASE };
})();
