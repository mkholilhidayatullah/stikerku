/* ============================================================================
 * STIKERKU.ID — downloader.js
 * Halaman Downloader: tempel tautan -> kenali platform -> teruskan ke
 * Bot WhatsApp StikerKu yang memproses unduhannya.
 * Situs statis ini JUJUR: file TIDAK diunduh oleh halaman ini; proses unduh
 * dilakukan bot WhatsApp (fitur auto-download), halaman ini hanya jembatan.
 * ========================================================================== */
(function () {
  'use strict';

  var WA_NUMBER = '6285713451380';
  var RECENT_KEY = 'stikerku_recent_links';
  var RECENT_MAX = 8;

  var PLATFORMS = [
    { key: 'youtube',   label: 'YouTube',    hosts: ['youtube.com', 'youtu.be', 'music.youtube.com'], color: '#FF5A5A', emoji: '▶️' },
    { key: 'tiktok',    label: 'TikTok',     hosts: ['tiktok.com'],                                    color: '#7FD1F0', emoji: '🎵' },
    { key: 'instagram', label: 'Instagram',  hosts: ['instagram.com', 'instagr.am'],                   color: '#FF8FAB', emoji: '📸' },
    { key: 'facebook',  label: 'Facebook',   hosts: ['facebook.com', 'fb.watch', 'fb.com'],            color: '#7C9FF5', emoji: '👍' },
    { key: 'pinterest', label: 'Pinterest',  hosts: ['pinterest.com', 'pin.it'],                       color: '#F06A6A', emoji: '📌' },
    { key: 'x',         label: 'X (Twitter)', hosts: ['x.com', 'twitter.com'],                         color: '#9AA3B2', emoji: '✖️' }
  ];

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

  function waLinkFor(url) {
    var text = 'Halo Bot StikerKu! Tolong unduhkan ini ya:\n' + url;
    return 'https://wa.me/' + WA_NUMBER + '?text=' + encodeURIComponent(text);
  }

  document.addEventListener('DOMContentLoaded', function () {
    var form = document.getElementById('dl-form');
    if (!form) return;
    var input = document.getElementById('dl-input');
    var result = document.getElementById('dl-result');
    var errorBox = document.getElementById('dl-error');
    var recentWrap = document.getElementById('dl-recent');
    var recentList = document.getElementById('dl-recent-list');

    function renderRecent() {
      var arr = loadRecent();
      if (!arr.length) { recentWrap.hidden = true; return; }
      recentWrap.hidden = false;
      recentList.innerHTML = '';
      arr.forEach(function (e) {
        var li = document.createElement('li');
        var a = document.createElement('a');
        a.href = waLinkFor(e.url);
        a.target = '_blank';
        a.rel = 'noopener';
        a.innerHTML = '<span class="recent-badge"></span><span class="recent-url"></span>';
        a.querySelector('.recent-badge').textContent = e.label;
        a.querySelector('.recent-url').textContent = e.url;
        li.appendChild(a);
        recentList.appendChild(li);
      });
    }

    function showError(msg) {
      result.hidden = true;
      errorBox.hidden = false;
      errorBox.querySelector('[data-error-text]').textContent = msg;
    }

    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var raw = (input.value || '').trim();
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
      errorBox.hidden = true;
      result.hidden = false;
      result.querySelector('[data-platform-emoji]').textContent = platform.emoji;
      result.querySelector('[data-platform-label]').textContent = platform.label;
      result.querySelector('[data-platform-url]').textContent = raw;
      result.querySelector('.platform-card').style.setProperty('--platform-color', platform.color);
      var btn = result.querySelector('[data-wa-button]');
      btn.href = waLinkFor(raw);
      saveRecent({ url: raw, label: platform.label });
      renderRecent();
      window.StikerUI.toast('success', 'Tautan ' + platform.label + ' dikenali! Tinggal lanjut ke Bot WhatsApp.');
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
  window.StikerDownloader = { detectPlatform: detectPlatform };
})();
