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
    captionCopy = $('clip-caption-copy'),
    endEl = $('clip-end'), langEl = $('clip-language'), genreEl = $('clip-genre'),
    srtEl = $('clip-srt'), promptEl = $('clip-prompt'), ratioEl = $('clip-ratio'),
    layoutEl = $('clip-layout'), captionsEl = $('clip-captions'),
    hookStyleEl = $('clip-hook-style'), hookInputEl = $('clip-hook-input'),
    brandEl = $('clip-brand'), brandPosEl = $('clip-brand-pos'),
    censorEl = $('clip-censor'), vocabEl = $('clip-vocab'),
    audioEl = $('clip-audio-enhance'), emojiEl = $('clip-emoji'),
    zoomEl = $('clip-auto-zoom'), colorEl = $('clip-color-fix'), fadeEl = $('clip-fade'),
    summaryEl = $('clip-summary');
  if (!submit || !Core) return;

  var jobId = null, jobWords = [], jobDuration = 30, pollTimer = null;
  var selectedMoment = null, hookTitle = '', hashtags = [], resultFileUrl = '';

  function syncPreview() {
    if (!previewEl || !fontEl) return;
    var f = (Core.FONTS || []).filter(function (x) { return x.key === fontEl.value; })[0];
    if (f) previewEl.style.fontFamily = f.family;
  }
  if (fontEl) { fontEl.addEventListener('change', syncPreview); syncPreview(); }

  /* ---------- Pengaturan ala Opus: resep/genre/rasio/layout/gaya/hook ---------- */
  var currentRecipe = 'panjang';
  function fillSelect(el, items, value) {
    if (!el) return;
    el.textContent = '';
    items.forEach(function (it) {
      var o = document.createElement('option');
      o.value = it.key; o.textContent = it.name; el.appendChild(o);
    });
    if (value) el.value = value;
  }
  fillSelect(langEl, Core.LANGUAGES, 'id');
  fillSelect(genreEl, Core.GENRES, 'otomatis');
  fillSelect(ratioEl, Core.RATIOS, '9:16');
  fillSelect(layoutEl, Core.LAYOUTS, 'wajah');
  fillSelect(animEl, Core.ANIMS, 'pop');
  fillSelect(styleEl, Core.STYLES, 'karaoke');
  fillSelect(hookStyleEl, Core.HOOK_STYLES, 'klasik');

  function cardRow(wrapId, items, getValue, setValue, render) {
    var wrap = $(wrapId); if (!wrap) return function () {};
    function paint() {
      wrap.textContent = '';
      items.forEach(function (it) {
        var b = document.createElement('button');
        b.type = 'button';
        b.style.cssText = 'flex:none;min-width:104px;padding:10px;border-radius:14px;cursor:pointer;' +
          'border:2px solid ' + (getValue() === it.key ? '#7C3AED' : 'rgba(128,128,128,.35)') + ';background:rgba(128,128,128,.08);color:inherit';
        render(b, it);
        b.addEventListener('click', function () { setValue(it.key); paint(); syncAll(); });
        wrap.appendChild(b);
      });
    }
    paint(); return paint;
  }
  var paintRecipes = cardRow('clip-recipes', Core.RECIPES,
    function () { return currentRecipe; },
    function (k) { applyRecipe(k); },
    function (b, it) {
      b.innerHTML = '<strong style="display:block;font-size:13px"></strong><span style="display:block;font-size:11px;opacity:.75;margin-top:4px"></span>';
      b.children[0].textContent = it.name; b.children[1].textContent = it.desc;
    });
  var paintStyles = cardRow('clip-style-cards', Core.STYLES,
    function () { return styleEl.value; },
    function (k) { styleEl.value = k; },
    function (b, it) {
      b.innerHTML = '<span style="display:block;font-weight:800;font-size:15px;padding:6px 4px;border-radius:8px"></span><span style="display:block;font-size:11px;opacity:.75;margin-top:4px"></span>';
      var sample = b.children[0];
      sample.textContent = 'TO GET STARTED';
      sample.style.color = it.fg; sample.style.background = it.bg || '#222';
      b.children[1].textContent = it.name;
    });
  var paintHooks = cardRow('clip-hook-cards', Core.HOOK_STYLES,
    function () { return hookStyleEl.value; },
    function (k) { hookStyleEl.value = k; },
    function (b, it) {
      b.innerHTML = '<span style="display:block;font-weight:800;font-size:13px;padding:8px 4px;border-radius:8px">HOOK</span><span style="display:block;font-size:11px;opacity:.75;margin-top:4px"></span>';
      b.children[0].style.background = it.bg; b.children[0].style.color = it.fg;
      b.children[1].textContent = it.name;
    });

  function collectSettings() {
    return {
      recipe: currentRecipe, genre: genreEl.value, language: langEl.value,
      ratio: ratioEl.value, layout: layoutEl.value,
      style: styleEl.value, font: fontEl.value, anim: animEl.value,
      hookStyle: hookStyleEl.value, hookText: hookInputEl.value.trim(),
      brandText: brandEl.value.trim(), brandPos: brandPosEl.value,
      censorWords: censorEl.value.trim(), vocab: vocabEl.value.trim(),
      prompt: promptEl.value.trim(),
      captions: captionsEl.checked, removeSilence: silenceEl.checked,
      audioEnhance: audioEl.checked, emojiAuto: emojiEl.checked,
      autoZoom: zoomEl.checked, colorFix: colorEl.checked, fadeFx: fadeEl.checked,
    };
  }
  function applySettings(set) {
    if (!set) return;
    if (set.genre) genreEl.value = set.genre;
    if (set.language) langEl.value = set.language;
    if (set.ratio) ratioEl.value = set.ratio;
    if (set.layout) layoutEl.value = set.layout;
    if (set.style) styleEl.value = set.style;
    if (set.font) fontEl.value = set.font;
    if (set.anim) animEl.value = set.anim;
    if (set.hookStyle) hookStyleEl.value = set.hookStyle;
    if (set.hookText != null) hookInputEl.value = set.hookText;
    if (set.brandText != null) brandEl.value = set.brandText;
    if (set.brandPos) brandPosEl.value = set.brandPos;
    if (set.censorWords != null) censorEl.value = set.censorWords;
    if (set.vocab != null) vocabEl.value = set.vocab;
    if (set.prompt != null) promptEl.value = set.prompt;
    [['captions', captionsEl], ['removeSilence', silenceEl], ['audioEnhance', audioEl],
     ['emojiAuto', emojiEl], ['autoZoom', zoomEl], ['colorFix', colorEl], ['fadeFx', fadeEl]
    ].forEach(function (pair) { if (set[pair[0]] != null) pair[1].checked = !!set[pair[0]]; });
    paintStyles(); paintHooks(); syncAll();
  }
  function applyRecipe(key) {
    currentRecipe = key;
    applySettings(Core.recipeByKey(key).set);
    var st = $('clip-recipe-status');
    if (st) { st.hidden = false; st.textContent = '✅ Resep “' + Core.recipeByKey(key).name + '” dipakai.'; }
  }
  var saveBtn = $('clip-recipe-save'), loadBtn = $('clip-recipe-load');
  if (saveBtn) saveBtn.addEventListener('click', function () {
    try { localStorage.setItem('stikerku_clipper_recipe', JSON.stringify(collectSettings())); } catch (e) {}
    var st = $('clip-recipe-status');
    st.hidden = false; st.textContent = '💾 Resep saya tersimpan di perangkat ini.';
  });
  if (loadBtn) loadBtn.addEventListener('click', function () {
    var st = $('clip-recipe-status'); st.hidden = false;
    try {
      var saved = JSON.parse(localStorage.getItem('stikerku_clipper_recipe') || 'null');
      if (saved) { applySettings(saved); st.textContent = '📂 Resep saya dipakai.'; return; }
    } catch (e) {}
    st.textContent = 'Belum ada resep tersimpan — atur dulu lalu ketuk Simpan.';
  });

  function syncAll() {
    syncPreview();
    var st = Core.STYLES.filter(function (x) { return x.key === styleEl.value; })[0];
    var word = $('clip-preview-word');
    if (word && st) word.style.color = st.fg;
    if (previewEl) previewEl.style.display = captionsEl.checked ? '' : 'none';
    var hk = Core.HOOK_STYLES.filter(function (x) { return x.key === hookStyleEl.value; })[0];
    var hookBox = $('clip-preview-hook');
    if (hookBox && hk) {
      hookBox.style.display = hk.key === 'tanpa' ? 'none' : '';
      hookBox.style.background = hk.bg; hookBox.style.color = hk.fg;
      hookBox.textContent = (hookInputEl.value.trim() || 'Hook kamu di sini').toUpperCase();
    }
    var brandBox = $('clip-preview-brand');
    if (brandBox) brandBox.textContent = brandEl.value.trim();
    var prev = $('clip-preview');
    var ratio = Core.RATIOS.filter(function (x) { return x.key === ratioEl.value; })[0];
    if (prev && ratio) {
      prev.style.aspectRatio = ratio.w + '/' + ratio.h;
      prev.style.maxWidth = ratio.key === '16:9' ? '420px' : '270px';
    }
    if (summaryEl) summaryEl.textContent = '⚡ ' + Core.creditSummary({
      premium: isPremium(), duration: effectiveDuration(), ratio: ratioEl.value,
    });
    reframeEl.value = Core.layoutToReframe(layoutEl.value);
  }
  function effectiveDuration() {
    var start = +startEl.value || 0, end = +endEl.value || 0;
    if (end > start) return Math.min(60, Math.max(3, end - start));
    return +durEl.value || 30;
  }
  [genreEl, langEl, ratioEl, layoutEl, animEl, fontEl, captionsEl, silenceEl, audioEl,
   emojiEl, zoomEl, colorEl, fadeEl, durEl, startEl, endEl].forEach(function (el) {
    if (el) el.addEventListener('change', syncAll);
  });
  [hookInputEl, brandEl].forEach(function (el) {
    if (el) el.addEventListener('input', syncAll);
  });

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
        refreshHook(); saveHistory(j);
      } else if (j.status === 'failed') {
        clearInterval(pollTimer); submit.disabled = false; renderBtn.disabled = false;
      }
    }).catch(function (e) { setStatus('Gangguan jaringan: ' + e.message); });
  }
  function startPoll() { clearInterval(pollTimer); pollTimer = setInterval(poll, 3000); poll(); }

  /* Proyek & favorit lite (localStorage perangkat ini). */
  function loadHistory() {
    try { return JSON.parse(localStorage.getItem('stikerku_clipper_history') || '[]'); }
    catch (e) { return []; }
  }
  function paintHistory() {
    var wrap = $('clip-history'), list = $('clip-history-list');
    if (!wrap || !list) return;
    var items = loadHistory();
    wrap.hidden = !items.length; list.textContent = '';
    items.forEach(function (it, idx) {
      var row = document.createElement('div');
      row.style.cssText = 'display:flex;justify-content:space-between;align-items:center;gap:10px;padding:10px 12px;border-radius:12px;background:rgba(128,128,128,.08)';
      var label = document.createElement('span');
      label.textContent = (it.fav ? '❤️ ' : '🎬 ') + it.hook + ' · ' + it.ratio + ' · ' + it.date;
      var btn = document.createElement('button');
      btn.type = 'button'; btn.className = 'btn'; btn.textContent = it.fav ? '💔' : '❤️';
      btn.addEventListener('click', function () {
        var all = loadHistory(); all[idx].fav = !all[idx].fav;
        try { localStorage.setItem('stikerku_clipper_history', JSON.stringify(all)); } catch (e) {}
        paintHistory();
      });
      row.appendChild(label); row.appendChild(btn); list.appendChild(row);
    });
  }
  function saveHistory(j) {
    var items = loadHistory();
    items.unshift({
      hook: hookTitle || 'Clip tanpa judul', ratio: ratioEl.value, fav: false,
      date: new Date().toLocaleDateString('id-ID'),
    });
    try { localStorage.setItem('stikerku_clipper_history', JSON.stringify(items.slice(0, 20))); } catch (e) {}
    paintHistory();
  }
  paintHistory(); syncAll();

  submit.addEventListener('click', function () {
    var hasFile = fileEl.files && fileEl.files.length > 0;
    var err = Core.validateInput({
      url: urlEl.value, hasFile: hasFile, start: startEl.value, duration: duration,
    });
    if (err) { setStatus(err); return; }
    var settings = collectSettings();
    var reframe = Core.layoutToReframe(settings.layout);
    var removeSilence = settings.removeSilence;
    var duration = effectiveDuration();
    submit.disabled = true; editWrap.hidden = true; resultWrap.hidden = true;
    setStatus('Mengirim job…', 5);
    var srtPromise = (srtEl && srtEl.files && srtEl.files[0])
      ? srtEl.files[0].text() : Promise.resolve('');
    srtPromise.then(function (srtText) {
    var opts;
    if (hasFile) {
      var form = new FormData();
      form.append('video', fileEl.files[0]);
      form.append('start', startEl.value); form.append('duration', duration);
      form.append('style', styleEl.value); form.append('mode', Core.legacyMode(reframe));
      form.append('reframe', reframe); form.append('removeSilence', removeSilence ? '1' : '0');
      form.append('font', fontEl.value); form.append('anim', animEl.value); form.append('premium', isPremium() ? '1' : '0');
      Object.keys(settings).forEach(function (k) {
        form.append(k, typeof settings[k] === 'boolean' ? (settings[k] ? '1' : '0') : settings[k]);
      });
      if (srtText) form.append('srtText', srtText);
      opts = { method: 'POST', body: form };
    } else {
      opts = {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(Object.assign({}, settings, { url: urlEl.value.trim(), start: +startEl.value, duration: duration, style: styleEl.value, mode: Core.legacyMode(reframe), reframe: reframe, removeSilence: removeSilence, font: fontEl.value, anim: animEl.value, premium: isPremium(), srtText: srtText })),
      };
    }
    fetch(API_BASE + '/api/clipper-jobs', opts).then(function (r) { return r.json(); }).then(function (j) {
      if (!j.ok) throw new Error(j.error || 'Job ditolak.');
      jobId = j.id; jobDuration = duration;
      applyJobExtras(j);
      setStatus(j.message + (typeof j.quotaLeft === 'number' ? ' (sisa kuota hari ini: ' + j.quotaLeft + ')' : ''), j.progress);
      startPoll();
    }).catch(function (e) { submit.disabled = false; setStatus(e.message); });
    }).catch(function (e) { submit.disabled = false; setStatus('SRT tidak terbaca: ' + e.message); });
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
        ratio: ratioEl.value, layout: layoutEl.value, genre: genreEl.value,
        prompt: promptEl.value, hookStyle: hookStyleEl.value,
        hookText: hookInputEl.value, brandText: brandEl.value, brandPos: brandPosEl.value,
        censorWords: censorEl.value, vocab: vocabEl.value, captions: captionsEl.checked,
        emojiAuto: emojiEl.checked, audioEnhance: audioEl.checked,
        autoZoom: zoomEl.checked, colorFix: colorEl.checked, fadeFx: fadeEl.checked,
      })),
    }).then(function (r) { return r.json(); }).then(function (j) {
      if (!j.ok) throw new Error(j.error || 'Render ditolak.');
      editWrap.hidden = true; setStatus(j.message, j.progress); startPoll();
    }).catch(function (e) { renderBtn.disabled = false; setStatus(e.message); });
  });
})();
