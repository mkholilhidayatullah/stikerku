/* Clipper StikerKu: tautan/upload → saran momen → transkrip → koreksi →
   render MP4 9:16 → bagikan ke TikTok/Shorts/Reels/FB. */
(function () {
  'use strict';
  var API_BASE = 'https://stikerku.pages.dev';
  var Core = window.ClipperCore;
  var $ = function (id) { return document.getElementById(id); };
  var urlEl = $('clip-url'), fileEl = $('clip-file'), startEl = $('clip-start'),
    durEl = $('clip-duration'), styleEl = $('clip-style'), reframeEl = $('clip-reframe'),
    silenceEl = $('clip-remove-silence'),
    fontEl = $('clip-font'), animEl = $('clip-anim'), previewEl = $('clip-font-preview'),
    submit = $('clip-submit'), statusEl = $('clip-status'), barEl = $('clip-bar'),
    momentsWrap = $('clip-moments'), momentList = $('clip-moment-list'),
    momentSelected = $('clip-moment-selected'),
    editWrap = $('clip-edit'), textEl = $('clip-transcript'), renderBtn = $('clip-render'),
    hookWrap = $('clip-hook'), hookText = $('clip-hook-text'),
    hookCopy = $('clip-hook-copy'), hookStatus = $('clip-hook-status'),
    resultWrap = $('clip-result'), videoEl = $('clip-video'), dlEl = $('clip-download'),
    shareStatus = $('clip-share-status'),
    captionPlatform = $('clip-caption-platform'), captionText = $('clip-caption-text'),
    captionCopy = $('clip-caption-copy');
  if (!submit || !Core) return;

  var jobId = null, jobWords = [], jobDuration = 30, pollTimer = null;
  var selectedMoment = null, hookTitle = '', hashtags = [], resultFileUrl = '';

  function syncPreview() {
    if (!previewEl || !fontEl) return;
    var f = (Core.FONTS || []).filter(function (x) { return x.key === fontEl.value; })[0];
    if (f) previewEl.style.fontFamily = f.family;
  }
  if (fontEl) { fontEl.addEventListener('change', syncPreview); syncPreview(); }

  function isPremium() {
    try {
      if (localStorage.getItem('stikerku_premium') !== '1') return false;
      var x = localStorage.getItem('stikerku_premium_expires');
      return !(x && Date.parse(x) < Date.now());
    } catch (e) { return false; }
  }
  function setStatus(msg, progress) {
    statusEl.hidden = false; statusEl.textContent = msg;
    if (typeof progress === 'number') { barEl.hidden = false; barEl.firstElementChild.style.width = progress + '%'; }
  }

  /* ---------- Hook + hashtag + caption per platform ---------- */
  function refreshHook() {
    var text = Core.hookCopyText(hookTitle, hashtags);
    if (hookWrap) hookWrap.hidden = !text;
    if (hookText) hookText.value = text;
    refreshCaption();
  }
  function refreshCaption() {
    if (!captionText || !captionPlatform) return;
    captionText.value = Core.platformCaption(captionPlatform.value, hookTitle, hashtags);
  }
  if (captionPlatform) captionPlatform.addEventListener('change', refreshCaption);
  function setHook(title, tags) {
    if (String(title || '').trim()) hookTitle = String(title).trim();
    var clean = Core.normalizeHashtags(tags);
    if (clean.length) hashtags = clean;
    refreshHook();
  }
  function copyText(text, el) {
    function fallback() {
      if (!el) return false;
      el.focus(); el.select();
      try { return document.execCommand('copy'); } catch (e) { return false; }
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(function () { return true; }, fallback);
    }
    return Promise.resolve(fallback());
  }
  if (hookCopy) hookCopy.addEventListener('click', function () {
    copyText(hookText.value, hookText).then(function (ok) {
      hookStatus.hidden = false;
      hookStatus.textContent = ok ? '✅ Hook + hashtag tersalin.' : 'Gagal menyalin otomatis — tekan lama teksnya lalu salin manual.';
    });
  });
  if (captionCopy) captionCopy.addEventListener('click', function () {
    copyText(captionText.value, captionText).then(function (ok) {
      shareStatus.hidden = false;
      shareStatus.textContent = ok
        ? '✅ Caption ' + Core.platformByKey(captionPlatform.value).name + ' tersalin.'
        : 'Gagal menyalin otomatis — tekan lama teks caption lalu salin manual.';
    });
  });

  /* ---------- Saran momen ---------- */
  function ensureDurationOption(duration) {
    var value = String(Math.round(duration * 10) / 10);
    for (var i = 0; i < durEl.options.length; i++) {
      if (durEl.options[i].value === value) { durEl.value = value; return; }
    }
    var opt = document.createElement('option');
    opt.value = value;
    opt.textContent = Math.round(duration) + ' detik (saran momen)';
    opt.dataset.moment = '1';
    durEl.appendChild(opt);
    durEl.value = value;
  }
  function selectMoment(m, btn) {
    selectedMoment = m;
    startEl.value = m.start;
    ensureDurationOption(m.duration);
    Array.prototype.forEach.call(momentList.children, function (b) {
      b.setAttribute('aria-pressed', b === btn ? 'true' : 'false');
      b.style.outline = b === btn ? '3px solid #7C3AED' : '';
    });
    if (m.hook || m.hashtags.length) setHook(m.hook, m.hashtags);
    momentSelected.hidden = false;
    momentSelected.textContent = '✅ Rentang dipilih: ' + Core.momentRangeLabel(m) +
      ' (skor ' + m.score + '). Tekan “Buat Clip” untuk memproses rentang ini, atau Render bila transkripnya sudah dari rentang ini.';
    setStatus('Rentang momen ' + Core.momentRangeLabel(m) + ' dipilih.');
  }
  function renderMoments(list) {
    var moments = Core.normalizeMoments(list);
    if (!moments.length || !momentsWrap) return;
    momentList.textContent = '';
    moments.forEach(function (m) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'card-soft';
      btn.setAttribute('aria-pressed', 'false');
      btn.style.cssText = 'text-align:left;padding:14px 16px;cursor:pointer;width:100%';

      var head = document.createElement('div');
      head.style.cssText = 'display:flex;justify-content:space-between;align-items:center;gap:10px';
      var range = document.createElement('strong');
      range.textContent = '⏱️ ' + Core.momentRangeLabel(m);
      var score = document.createElement('span');
      score.className = 'chip';
      score.textContent = '🔥 Skor ' + m.score;
      head.appendChild(range); head.appendChild(score);
      btn.appendChild(head);

      if (m.reasons.length) {
        var reasons = document.createElement('p');
        reasons.className = 'panel-hint';
        reasons.style.margin = '8px 0 0';
        reasons.textContent = m.reasons.join(' · ');
        btn.appendChild(reasons);
      }
      if (m.hook) {
        var hook = document.createElement('p');
        hook.style.margin = '8px 0 0';
        hook.textContent = '🪝 ' + m.hook;
        btn.appendChild(hook);
      }
      btn.addEventListener('click', function () { selectMoment(m, btn); });
      momentList.appendChild(btn);
    });
    momentsWrap.hidden = false;
  }

  /* ---------- Bagikan per platform ---------- */
  function shareToPlatform(platform) {
    var p = Core.platformByKey(platform);
    if (captionPlatform) { captionPlatform.value = p.key; refreshCaption(); }
    var caption = captionText ? captionText.value : Core.platformCaption(p.key, hookTitle, hashtags);
    shareStatus.hidden = false;
    shareStatus.textContent = 'Menyiapkan MP4 untuk ' + p.name + '…';

    function fallbackDownload() {
      return copyText(caption, captionText).then(function (copied) {
        dlEl.click();
        shareStatus.textContent = '⬇️ MP4 9:16 diunduh' + (copied ? ' dan caption ' + p.name + ' tersalin' : '') +
          ' — buka ' + p.name + ', upload videonya, lalu tempel captionnya.';
      });
    }
    if (!resultFileUrl || !window.fetch || !navigator.share) { fallbackDownload(); return; }
    fetch(resultFileUrl).then(function (r) {
      if (!r.ok) throw new Error('unduh gagal');
      return r.blob();
    }).then(function (blob) {
      var file = new File([blob], 'stikerku-clipper-9x16.mp4', { type: 'video/mp4' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        return navigator.share({ files: [file], title: hookTitle || 'Clip StikerKu', text: caption })
          .then(function () {
            shareStatus.textContent = '✅ Terkirim ke menu bagikan — pilih ' + p.name + ' untuk upload. Caption ikut terkirim; bila tidak terbawa, salin dari kotak caption di bawah.';
          });
      }
      return fallbackDownload();
    }).catch(function (e) {
      if (e && e.name === 'AbortError') { shareStatus.textContent = 'Bagikan dibatalkan.'; return; }
      fallbackDownload();
    });
  }
  Array.prototype.forEach.call(document.querySelectorAll('.clip-share-btn'), function (btn) {
    btn.addEventListener('click', function () { shareToPlatform(btn.dataset.platform); });
  });

  /* ---------- Job ---------- */
  function applyJobExtras(j) {
    if (j.moments) renderMoments(j.moments);
    if (j.hookTitle || j.hashtags) setHook(j.hookTitle, j.hashtags);
  }
  function poll() {
    fetch(API_BASE + '/api/clipper-jobs/' + jobId).then(function (r) { return r.json(); }).then(function (j) {
      if (!j.ok) throw new Error(j.error || 'Job hilang.');
      setStatus(j.message, j.progress);
      applyJobExtras(j);
      if (j.status === 'menunggu_koreksi') {
        clearInterval(pollTimer);
        jobWords = j.words || []; jobDuration = j.duration || jobDuration;
        textEl.value = Core.wordsToText(jobWords);
        editWrap.hidden = false;
        submit.disabled = false; /* boleh proses ulang rentang momen terpilih */
        if (j.transcriptSource === 'manual') {
          setStatus('Transkrip otomatis belum aktif di server — ketik isi ucapannya di bawah, lalu render.', 50);
        }
      } else if (j.status === 'ready') {
        clearInterval(pollTimer);
        resultFileUrl = API_BASE + j.fileUrl;
        videoEl.src = resultFileUrl; dlEl.href = resultFileUrl;
        resultWrap.hidden = false; submit.disabled = false; renderBtn.disabled = false;
        refreshHook();
      } else if (j.status === 'failed') {
        clearInterval(pollTimer); submit.disabled = false; renderBtn.disabled = false;
      }
    }).catch(function (e) { setStatus('Gangguan jaringan: ' + e.message); });
  }
  function startPoll() { clearInterval(pollTimer); pollTimer = setInterval(poll, 3000); poll(); }

  submit.addEventListener('click', function () {
    var hasFile = fileEl.files && fileEl.files.length > 0;
    var err = Core.validateInput({
      url: urlEl.value, hasFile: hasFile, start: startEl.value, duration: durEl.value,
    });
    if (err) { setStatus(err); return; }
    var reframe = Core.normalizeReframe(reframeEl.value);
    var removeSilence = !!(silenceEl && silenceEl.checked);
    submit.disabled = true; editWrap.hidden = true; resultWrap.hidden = true;
    setStatus('Mengirim job…', 5);
    var opts;
    if (hasFile) {
      var form = new FormData();
      form.append('video', fileEl.files[0]);
      form.append('start', startEl.value); form.append('duration', durEl.value);
      form.append('style', styleEl.value); form.append('mode', Core.legacyMode(reframe));
      form.append('reframe', reframe); form.append('removeSilence', removeSilence ? '1' : '0');
      form.append('font', fontEl.value); form.append('anim', animEl.value); form.append('premium', isPremium() ? '1' : '0');
      opts = { method: 'POST', body: form };
    } else {
      opts = {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: urlEl.value.trim(), start: +startEl.value, duration: +durEl.value, style: styleEl.value, mode: Core.legacyMode(reframe), reframe: reframe, removeSilence: removeSilence, font: fontEl.value, anim: animEl.value, premium: isPremium() }),
      };
    }
    fetch(API_BASE + '/api/clipper-jobs', opts).then(function (r) { return r.json(); }).then(function (j) {
      if (!j.ok) throw new Error(j.error || 'Job ditolak.');
      jobId = j.id; jobDuration = +durEl.value;
      applyJobExtras(j);
      setStatus(j.message + (typeof j.quotaLeft === 'number' ? ' (sisa kuota hari ini: ' + j.quotaLeft + ')' : ''), j.progress);
      startPoll();
    }).catch(function (e) { submit.disabled = false; setStatus(e.message); });
  });

  renderBtn.addEventListener('click', function () {
    var words = Core.applyCorrection(jobWords, textEl.value, jobDuration);
    renderBtn.disabled = true;
    fetch(API_BASE + '/api/clipper-jobs/' + jobId + '/render', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(Core.buildRenderPayload({
        words: words, style: styleEl.value,
        reframe: reframeEl.value, removeSilence: !!(silenceEl && silenceEl.checked),
        font: fontEl.value, anim: animEl.value,
        start: selectedMoment ? selectedMoment.start : +startEl.value,
        duration: selectedMoment ? selectedMoment.duration : +durEl.value,
        hookTitle: hookTitle, hashtags: hashtags,
      })),
    }).then(function (r) { return r.json(); }).then(function (j) {
      if (!j.ok) throw new Error(j.error || 'Render ditolak.');
      editWrap.hidden = true; setStatus(j.message, j.progress); startPoll();
    }).catch(function (e) { renderBtn.disabled = false; setStatus(e.message); });
  });
})();
