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
    summaryEl = $('clip-summary'), countEl = $('clip-count'), analysisEl = $('clip-analysis');
  if (!submit || !Core) return;

  var jobId = null, jobWords = [], jobDuration = 30;
  var selectedMoment = null, hookTitle = '', hashtags = [], resultFileUrl = '';
  var currentMoments = [], selectedMomentKeys = {}, momentsSignature = '';
  function momentKey(m) { return m.start + '/' + m.duration; }
  function clipCount() { return Math.max(1, Math.min(5, +((countEl && countEl.value) || 1))); }
  function analysisDuration() { return Math.max(15, +((analysisEl && analysisEl.value) || 60)); }
  function selectedMoments() {
    return currentMoments.filter(function (m) { return selectedMomentKeys[momentKey(m)]; });
  }
  function syncRenderButton() {
    if (!renderBtn) return;
    var n = selectedMoments().length || clipCount();
    renderBtn.textContent = n > 1 ? '🔥 Render ' + n + ' Clip Terbaik' : '🎬 Render Clip';
  }
  var reduceMotion = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);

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
      sample.style.textShadow = '0 2px 0 rgba(0,0,0,.55),0 3px 8px rgba(0,0,0,.5)';
      sample.style.boxShadow = 'inset 0 1px 0 rgba(255,255,255,.18),0 4px 10px rgba(0,0,0,.25)';
      b.children[1].textContent = it.name;
    });
  var paintHooks = cardRow('clip-hook-cards', Core.HOOK_STYLES,
    function () { return hookStyleEl.value; },
    function (k) { hookStyleEl.value = k; },
    function (b, it) {
      b.innerHTML = '<span style="display:block;font-weight:800;font-size:13px;padding:8px 4px;border-radius:8px">HOOK</span><span style="display:block;font-size:11px;opacity:.75;margin-top:4px"></span>';
      b.children[0].style.background = it.bg; b.children[0].style.color = it.fg;
      b.children[0].style.boxShadow = '0 4px 10px rgba(0,0,0,.28),inset 0 1px 0 rgba(255,255,255,.3)';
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

  /* Pratinjau hidup: kata aktif bergeser (karaoke), animasi sesuai
     pilihan, hook masuk halus. Berhenti saat tab tersembunyi /
     pratinjau di luar layar / gerak dikurangi — hemat baterai. */
  var pvWordIdx = 1, pvVisible = true, lastAnimKey = '', lastHookKey = '';
  function paintPreviewWords() {
    var colors = Core.previewCaptionColors(styleEl.value);
    Array.prototype.forEach.call(document.querySelectorAll('.clip-pv-word'), function (w, i) {
      var active = i === pvWordIdx;
      w.classList.toggle('is-active', active && !reduceMotion);
      w.style.color = active ? colors.active : colors.base;
    });
    if (previewEl) {
      previewEl.style.background = colors.bg;
      previewEl.style.boxShadow = colors.bg === 'transparent' ? 'none' : '0 8px 22px rgba(0,0,0,.38)';
    }
  }
  if (!reduceMotion) {
    setInterval(function () {
      if (document.hidden || !pvVisible || !captionsEl.checked) return;
      var words = document.querySelectorAll('.clip-pv-word');
      if (!words.length) return;
      pvWordIdx = (pvWordIdx + 1) % words.length;
      paintPreviewWords();
    }, 650);
    if (window.IntersectionObserver && $('clip-preview')) {
      new IntersectionObserver(function (en) { pvVisible = !!(en[0] && en[0].isIntersecting); })
        .observe($('clip-preview'));
    }
  }
  function retrigger(el, cls) {
    if (!el || reduceMotion) return;
    el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls);
  }
  function syncAll() {
    syncPreview();
    paintPreviewWords();
    if (previewEl) previewEl.style.display = captionsEl.checked ? '' : 'none';
    var animKey = animEl.value + '|' + styleEl.value + '|' + fontEl.value;
    if (previewEl && animKey !== lastAnimKey) {
      if (lastAnimKey) previewEl.className = Core.previewAnimClass(animEl.value);
      lastAnimKey = animKey;
      if (previewEl.className) retrigger(previewEl, previewEl.className);
    }
    var hk = Core.HOOK_STYLES.filter(function (x) { return x.key === hookStyleEl.value; })[0];
    var hookBox = $('clip-preview-hook');
    if (hookBox && hk) {
      hookBox.style.display = hk.key === 'tanpa' ? 'none' : '';
      hookBox.style.background = hk.bg; hookBox.style.color = hk.fg;
      hookBox.textContent = (hookInputEl.value.trim() || 'Hook kamu di sini').toUpperCase();
      if (hk.key !== lastHookKey) { if (lastHookKey) retrigger(hookBox, 'clip-hook-in'); lastHookKey = hk.key; }
    }
    var brandBox = $('clip-preview-brand');
    if (brandBox) {
      brandBox.textContent = brandEl.value.trim();
      brandBox.style.left = brandBox.style.right = brandBox.style.bottom = '';
      brandBox.style.top = '8px'; brandBox.style.transform = '';
      if (brandPosEl.value === 'kiri-atas') brandBox.style.left = '12px';
      else if (brandPosEl.value === 'bawah') {
        brandBox.style.top = ''; brandBox.style.bottom = '8px';
        brandBox.style.left = '50%'; brandBox.style.transform = 'translateX(-50%)';
      } else brandBox.style.right = '12px';
    }
    var prev = $('clip-preview');
    var ratio = Core.RATIOS.filter(function (x) { return x.key === ratioEl.value; })[0];
    if (prev && ratio) {
      prev.style.aspectRatio = ratio.w + '/' + ratio.h;
      prev.style.maxWidth = ratio.key === '16:9' ? '420px' : '270px';
      var safe = Core.previewSafeArea(ratio.key);
      prev.style.setProperty('--safe-top', safe.top + '%');
      prev.style.setProperty('--safe-bottom', safe.bottom + '%');
      prev.style.setProperty('--safe-left', safe.left + '%');
      prev.style.setProperty('--safe-right', safe.right + '%');
      prev.style.setProperty('--hook-top', safe.hookTop + '%');
      prev.style.setProperty('--caption-bottom', safe.captionBottom + '%');
    }
    if (summaryEl) summaryEl.textContent = '⚡ ' + Core.creditSummary({
      premium: isPremium(), duration: effectiveDuration(), ratio: ratioEl.value,
      clipCount: clipCount(), analysisDuration: analysisDuration(),
    });
    reframeEl.value = Core.layoutToReframe(layoutEl.value);
  }
  function startSeconds() { return Core.parseTimeInput(startEl.value) || 0; }
  function endSeconds() { return Core.parseTimeInput(endEl.value) || 0; }
  function effectiveDuration() {
    var start = startSeconds(), end = endSeconds();
    if (end > start) return Math.min(60, Math.max(3, end - start));
    return +durEl.value || 30;
  }
  [genreEl, langEl, ratioEl, layoutEl, animEl, fontEl, captionsEl, silenceEl, audioEl,
   emojiEl, zoomEl, colorEl, fadeEl, durEl, startEl, endEl, brandPosEl, countEl, analysisEl].forEach(function (el) {
    if (el) el.addEventListener('change', syncAll);
  });
  [hookInputEl, brandEl].forEach(function (el) {
    if (el) el.addEventListener('input', syncAll);
  });

  function adminToken() {
    try {
      var raw = localStorage.getItem('sb-peagzyjdicvddwaewnik-auth-token');
      var data = raw ? JSON.parse(raw) : null;
      return (data && (data.access_token || (data.currentSession && data.currentSession.access_token))) || '';
    } catch (e) { return ''; }
  }
  function isAdminTest() {
    try { return localStorage.getItem('stikerku_admin') === '1'; } catch (e) { return false; }
  }
  function isPremium() {
    if (isAdminTest()) return true;
    try {
      if (localStorage.getItem('stikerku_premium') !== '1') return false;
      var x = localStorage.getItem('stikerku_premium_expires');
      return !(x && Date.parse(x) < Date.now());
    } catch (e) { return false; }
  }
  /* ---------- Progres % + ETA + skeleton ---------- */
  var progressWrap = $('clip-progress'), stageEl = $('clip-progress-stage-text') || $('clip-progress-stage'),
    pctEl = $('clip-progress-pct'), etaEl = $('clip-progress-eta'),
    fillEl = $('clip-bar-fill'), skeletonEl = $('clip-skeleton');
  var shownProgress = 0, targetProgress = 0, progressSamples = [],
    progressRaf = null, etaTicker = null, jobStatus = '',
    progressStartedAt = 0, serverEtaSec = null, serverPhase = '';
  var PHASE_LABELS = {
    antre: 'Antre di server', unduh: 'Mengunduh video', potong: 'Memotong segmen',
    transkrip: 'Transkrip ucapan (Whisper)', analisis: 'Analisis momen viral',
    render: 'Render caption & hook', selesai: 'Selesai',
  };
  function elapsedLabel() {
    if (!progressStartedAt) return '';
    var s = Math.max(0, Math.round((Date.now() - progressStartedAt) / 1000));
    return 'Berjalan ' + Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2);
  }
  function showSkeleton(on) { if (skeletonEl) skeletonEl.hidden = !on; }
  function paintProgress() {
    var pct = Math.round(shownProgress);
    if (fillEl) fillEl.style.width = pct + '%';
    if (pctEl) pctEl.textContent = pct + '%';
    if (barEl) barEl.setAttribute('aria-valuenow', String(pct));
    if (stageEl) stageEl.textContent = PHASE_LABELS[serverPhase] ||
      Core.progressStage(targetProgress, jobStatus);
  }
  function paintEta() {
    if (!etaEl) return;
    var text;
    if (jobStatus === 'ready' || targetProgress >= 100) text = '✅ Selesai — clip siap di bawah.';
    else if (jobStatus === 'failed') text = '';
    else if (jobStatus === 'menunggu_koreksi') text = 'Transkrip siap — koreksi kata yang salah dengar, lalu render.';
    else {
      var eta = (typeof serverEtaSec === 'number' && serverEtaSec > 0)
        ? serverEtaSec : Core.estimateEtaSeconds(progressSamples, Date.now());
      if (eta !== null) text = '⏳ ' + Core.formatEta(eta) + ' (perkiraan dari kecepatan server)';
      else if (progressSamples.length &&
        Date.now() - progressSamples[progressSamples.length - 1].t > 20000) {
        text = 'Masih diproses di server — jangan tutup halaman ini, hasilnya muncul otomatis.';
      } else text = 'Menghitung sisa waktu…';
      var el = elapsedLabel();
      if (el) text += ' · ' + el;
    }
    if (etaEl.textContent !== text) etaEl.textContent = text;
  }
  function animateProgress() {
    if (progressRaf) return;
    function step() {
      progressRaf = null;
      var diff = targetProgress - shownProgress;
      if (reduceMotion || document.hidden || Math.abs(diff) < 0.6) {
        shownProgress = targetProgress; paintProgress(); return;
      }
      /* Mendekat halus tapi tidak tertinggal jauh: langkah minimum
         membuat lompatan besar (mis. 60→100) selesai ±0,5 dtk. */
      shownProgress += Math.min(diff, diff * 0.22 + 0.5);
      paintProgress();
      progressRaf = requestAnimationFrame(step);
    }
    progressRaf = requestAnimationFrame(step);
  }
  function updateProgress(progress, status, etaSec, phase) {
    if (status) jobStatus = status;
    if (typeof etaSec === 'number') serverEtaSec = etaSec;
    if (phase) serverPhase = phase;
    var next = Core.monotonicProgress(targetProgress, progress);
    if (next !== targetProgress || !progressSamples.length) {
      targetProgress = next;
      progressSamples.push({ t: Date.now(), progress: targetProgress });
      if (progressSamples.length > 40) progressSamples.shift();
    }
    if (progressWrap) progressWrap.hidden = false;
    animateProgress(); paintEta();
  }
  /* Fase baru (submit dari 0, render dari 50): sampel ETA direset
     supaya perkiraan dihitung dari laju fase ini, bukan fase lalu. */
  function beginProgress(base) {
    jobStatus = ''; serverEtaSec = null; serverPhase = '';
    progressStartedAt = Date.now();
    targetProgress = shownProgress = Core.clampProgress(base) || 0;
    progressSamples = [{ t: Date.now(), progress: targetProgress }];
    if (progressWrap) progressWrap.hidden = false;
    showSkeleton(true);
    paintProgress(); paintEta();
    clearInterval(etaTicker);
    etaTicker = setInterval(function () { if (!document.hidden) paintEta(); }, 1000);
  }
  function endProgress(status) {
    jobStatus = status || jobStatus;
    showSkeleton(false);
    clearInterval(etaTicker); etaTicker = null;
    if (jobStatus === 'ready') updateProgress(100, 'ready');
    else { paintProgress(); paintEta(); }
    if (jobStatus === 'ready' || jobStatus === 'menunggu_koreksi') {
      setTimeout(function () {
        if (progressWrap && (jobStatus === 'ready' || jobStatus === 'menunggu_koreksi')) {
          progressWrap.hidden = true;
        }
      }, 4000);
    }
  }
  function setStatus(msg, progress, status, etaSec, phase) {
    statusEl.hidden = false; statusEl.textContent = msg;
    if (typeof progress === 'number' || status) updateProgress(progress, status, etaSec, phase);
  }
  var submitLabel = submit.textContent, renderLabel = renderBtn ? renderBtn.textContent : '';
  function setBusy(on, label) {
    submit.classList.toggle('is-busy', !!on);
    if (renderBtn) renderBtn.classList.toggle('is-busy', !!on);
    submit.textContent = on ? (label || '⏳ Sedang diproses…') : submitLabel;
    if (!on) syncRenderButton();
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
  function selectMoment(m) {
    selectedMoment = m;
    if (m.hook || m.hashtags.length) setHook(m.hook, m.hashtags);
    var n = selectedMoments().length;
    momentSelected.hidden = false;
    momentSelected.textContent = '✅ ' + n + ' momen terpilih untuk dirender urut skor viral. Koreksi transkrip di bawah, lalu tekan Render.';
    syncRenderButton();
  }
  function renderMoments(list) {
    var moments = Core.normalizeMoments(list);
    if (!moments.length || !momentsWrap) return;
    var signature = moments.map(function (m) { return momentKey(m) + ':' + m.score; }).join('|');
    if (signature === momentsSignature) return;
    momentsSignature = signature;
    currentMoments = moments;
    selectedMomentKeys = {};
    moments.slice(0, clipCount()).forEach(function (m) { selectedMomentKeys[momentKey(m)] = true; });
    selectedMoment = moments[0];
    momentList.textContent = '';
    moments.forEach(function (m, idx) {
      var card = document.createElement('div');
      card.className = 'card-soft clip-score-card';
      card.style.cssText = 'padding:14px 16px;width:100%';
      var head = document.createElement('div');
      head.style.cssText = 'display:flex;align-items:center;gap:12px';
      var check = document.createElement('input');
      check.type = 'checkbox'; check.className = 'clip-moment-check';
      check.checked = !!selectedMomentKeys[momentKey(m)];
      check.setAttribute('aria-label', 'Pilih momen skor ' + m.score);
      var badge = document.createElement('div');
      badge.className = 'clip-score-badge clip-score-' + Core.scoreTier(m.score);
      badge.innerHTML = '<b></b><span>skor viral</span>';
      badge.children[0].textContent = '🔥 ' + m.score;
      var title = document.createElement('div');
      title.style.flex = '1';
      var range = document.createElement('strong');
      range.textContent = '#' + (idx + 1) + ' · ⏱️ ' + Core.momentRangeLabel(m);
      var label = document.createElement('div');
      label.className = 'panel-hint';
      label.textContent = m.viralLabel;
      title.appendChild(range); title.appendChild(label);
      head.appendChild(check); head.appendChild(badge); head.appendChild(title);
      card.appendChild(head);
      if (m.hook) {
        var hook = document.createElement('p');
        hook.style.margin = '10px 0 0'; hook.style.fontWeight = '700';
        hook.textContent = '🪝 ' + m.hook;
        card.appendChild(hook);
      }
      if (m.reasons.length) {
        var reasons = document.createElement('p');
        reasons.className = 'panel-hint';
        reasons.style.margin = '8px 0 0';
        reasons.textContent = 'Kenapa berpotensi: ' + m.reasons.join(' · ');
        card.appendChild(reasons);
      }
      if (m.hashtags.length) {
        var tags = document.createElement('p');
        tags.className = 'panel-hint';
        tags.style.margin = '6px 0 0';
        tags.textContent = m.hashtags.join(' ');
        card.appendChild(tags);
      }
      function paint() {
        card.style.outline = check.checked ? '3px solid #DB2777' : '';
        card.style.opacity = check.checked ? '1' : '.72';
      }
      check.addEventListener('change', function () {
        if (check.checked && selectedMoments().length >= 5) {
          check.checked = false;
          setStatus('Maksimal 5 clip sekaligus.');
          return;
        }
        selectedMomentKeys[momentKey(m)] = check.checked;
        paint(); selectMoment(m);
      });
      card.addEventListener('click', function (ev) {
        if (ev.target === check) return;
        check.checked = !check.checked;
        check.dispatchEvent(new Event('change'));
      });
      paint();
      momentList.appendChild(card);
    });
    momentsWrap.hidden = false;
    selectMoment(moments[0]);
  }
  function renderBatch(clips) {
    var wrap = $('clip-batch-result'), list = $('clip-batch-list');
    var items = Core.normalizeClips(clips);
    if (!wrap || !list || !items.length) return;
    list.textContent = '';
    items.forEach(function (c) {
      var card = document.createElement('div');
      card.className = 'card-soft clip-score-card';
      card.style.padding = '14px';
      var head = document.createElement('div');
      head.style.cssText = 'display:flex;align-items:center;gap:12px;margin-bottom:10px';
      var badge = document.createElement('div');
      badge.className = 'clip-score-badge clip-score-' + Core.scoreTier(c.score);
      badge.innerHTML = '<b></b><span>skor viral</span>';
      badge.children[0].textContent = '🔥 ' + c.score;
      var title = document.createElement('div');
      var strong = document.createElement('strong');
      strong.textContent = '#' + c.rank + ' ' + (c.hook || 'Clip ' + c.rank);
      var sub = document.createElement('div');
      sub.className = 'panel-hint';
      sub.textContent = c.viralLabel + ' · ' + Core.momentRangeLabel(c) +
        (c.status === 'failed' ? ' · gagal: ' + c.error : '');
      title.appendChild(strong); title.appendChild(sub);
      head.appendChild(badge); head.appendChild(title);
      card.appendChild(head);
      if (c.reasons.length) {
        var reasons = document.createElement('p');
        reasons.className = 'panel-hint';
        reasons.textContent = c.reasons.join(' · ');
        card.appendChild(reasons);
      }
      if (c.status === 'ready' && c.fileUrl) {
        var video = document.createElement('video');
        video.controls = true; video.playsInline = true; video.preload = 'metadata';
        video.src = API_BASE + c.fileUrl;
        card.appendChild(video);
        var dl = document.createElement('a');
        dl.className = 'btn btn-primary btn-block';
        dl.href = API_BASE + c.fileUrl;
        dl.download = 'stikerku-clip-skor-' + c.score + '.mp4';
        dl.textContent = '⬇️ Unduh Clip #' + c.rank;
        dl.style.marginTop = '10px';
        card.appendChild(dl);
        var copy = document.createElement('button');
        copy.type = 'button'; copy.className = 'btn btn-yellow btn-block';
        copy.textContent = '📋 Salin Caption Clip #' + c.rank;
        copy.style.marginTop = '8px';
        copy.addEventListener('click', function () {
          var text = Core.platformCaption('tiktok', c.hook, c.hashtags);
          copyText(text, null).then(function (ok) {
            var st = $('clip-batch-status');
            st.hidden = false;
            st.textContent = ok ? '✅ Caption clip #' + c.rank + ' tersalin.' : 'Gagal menyalin — salin manual: ' + text;
          });
        });
        card.appendChild(copy);
      }
      list.appendChild(card);
    });
    wrap.hidden = false;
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
  /* Polling adaptif hemat: rantai setTimeout (tidak pernah tumpang
     tindih), jeda dari Core.nextPollDelay — rapat saat hampir
     selesai, renggang saat persen mandek/error/tab tersembunyi,
     langsung cek lagi begitu tab kembali terlihat. */
  var pollTimer = null, pollInFlight = false, pollActive = false,
    pollErrors = 0, pollUnchanged = 0, pollSignature = '';
  function stopPoll() {
    pollActive = false;
    clearTimeout(pollTimer); pollTimer = null;
  }
  function schedulePoll(delay) {
    clearTimeout(pollTimer);
    if (!pollActive || !(delay > 0)) return;
    pollTimer = setTimeout(poll, delay);
  }
  function poll() {
    if (!pollActive || pollInFlight || !jobId) return;
    pollInFlight = true;
    var ctrl = window.AbortController ? new AbortController() : null;
    var killer = ctrl ? setTimeout(function () { ctrl.abort(); }, 15000) : null;
    fetch(API_BASE + '/api/clipper-jobs/' + jobId, {
      cache: 'no-store', signal: ctrl ? ctrl.signal : undefined,
    }).then(function (r) { return r.json(); }).then(function (j) {
      if (!j.ok) throw new Error(j.error || 'Job hilang.');
      pollErrors = 0;
      var signature = j.status + '|' + j.progress + '|' + j.message;
      pollUnchanged = signature === pollSignature ? pollUnchanged + 1 : 0;
      pollSignature = signature;
      setStatus(j.message, j.progress, j.status, j.etaSec, j.phase);
      applyJobExtras(j);
      if (j.status === 'menunggu_koreksi') {
        stopPoll(); endProgress('menunggu_koreksi');
        jobWords = j.words || []; jobDuration = j.duration || jobDuration;
        textEl.value = Core.wordsToText(jobWords);
        editWrap.hidden = false;
        submit.disabled = false; setBusy(false); /* boleh proses ulang rentang momen terpilih */
        if (j.transcriptSource === 'manual') {
          setStatus('Transkrip otomatis belum aktif di server — ketik isi ucapannya di bawah, lalu render.', 50, 'menunggu_koreksi');
        }
      } else if (j.status === 'ready') {
        stopPoll(); endProgress('ready');
        resultFileUrl = API_BASE + j.fileUrl;
        videoEl.src = resultFileUrl; dlEl.href = resultFileUrl;
        resultWrap.hidden = false; submit.disabled = false; setBusy(false); renderBtn.disabled = false; setBusy(false);
        renderBatch(j.clips);
        refreshHook(); saveHistory(j);
      } else if (j.status === 'failed') {
        stopPoll(); endProgress('failed');
        submit.disabled = false; setBusy(false); renderBtn.disabled = false; setBusy(false);
      } else {
        schedulePoll(Core.nextPollDelay({
          status: j.status, progress: j.progress, hidden: document.hidden,
          unchangedStreak: pollUnchanged, errorStreak: 0,
        }));
      }
    }).catch(function (e) {
      pollErrors++;
      if (pollErrors >= 10) { /* jangan polling selamanya */
        stopPoll(); endProgress('failed');
        submit.disabled = false; setBusy(false); renderBtn.disabled = false; setBusy(false);
        setStatus('Server tidak menjawab setelah beberapa kali coba — periksa koneksi lalu tekan Buat Clip lagi.');
        return;
      }
      setStatus('Gangguan jaringan: ' + (e && e.name === 'AbortError' ? 'server lambat menjawab' : e.message) +
        ' — mencoba lagi otomatis…');
      schedulePoll(Core.nextPollDelay({ hidden: document.hidden, errorStreak: pollErrors }));
    }).then(function () { pollInFlight = false; if (killer) clearTimeout(killer); });
  }
  function startPoll() {
    stopPoll();
    pollActive = true; pollErrors = 0; pollUnchanged = 0; pollSignature = '';
    poll();
  }
  document.addEventListener('visibilitychange', function () {
    if (!pollActive) return;
    if (document.hidden) { clearTimeout(pollTimer); pollTimer = null; }
    else if (!pollInFlight) poll(); /* kembali terlihat: cek sekarang */
  });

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
    var duration = effectiveDuration();
    var err = Core.validateInput({
      url: urlEl.value, hasFile: hasFile, start: startEl.value, duration: duration,
    });
    if (err) { setStatus(err); return; }
    if (endEl.value.trim() && Core.parseTimeInput(endEl.value) === null) {
      setStatus('Waktu selesai isi menit:detik, mis. 38:20 — atau kosongkan biar otomatis.'); return;
    }
    if (clipCount() > 1 && !isPremium()) {
      setStatus('Multi-clip sekaligus khusus Premium. Pilih 1 clip untuk gratis, atau upgrade Premium untuk 5 clip berskor viral.');
      return;
    }
    var settings = collectSettings();
    var reframe = Core.layoutToReframe(settings.layout);
    var removeSilence = settings.removeSilence;
    submit.disabled = true; setBusy(true); editWrap.hidden = true; resultWrap.hidden = true;
    beginProgress(0);
    setStatus('Mengirim job…', 5);
    var srtPromise = (srtEl && srtEl.files && srtEl.files[0])
      ? srtEl.files[0].text() : Promise.resolve('');
    srtPromise.then(function (srtText) {
    var opts;
    if (hasFile) {
      var form = new FormData();
      form.append('video', fileEl.files[0]);
      form.append('start', startSeconds()); form.append('duration', analysisDuration());
      form.append('analysisDuration', analysisDuration());
      form.append('clipDuration', duration); form.append('clipCount', clipCount());
      form.append('style', styleEl.value); form.append('mode', Core.legacyMode(reframe));
      form.append('reframe', reframe); form.append('removeSilence', removeSilence ? '1' : '0');
      form.append('font', fontEl.value); form.append('anim', animEl.value); form.append('premium', isPremium() ? '1' : '0'); form.append('adminToken', adminToken());
      Object.keys(settings).forEach(function (k) {
        form.append(k, typeof settings[k] === 'boolean' ? (settings[k] ? '1' : '0') : settings[k]);
      });
      if (srtText) form.append('srtText', srtText);
      opts = { method: 'POST', body: form };
    } else {
      opts = {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(Object.assign({}, settings, { url: urlEl.value.trim(), start: startSeconds(), duration: analysisDuration(), analysisDuration: analysisDuration(), clipDuration: duration, clipCount: clipCount(), style: styleEl.value, mode: Core.legacyMode(reframe), reframe: reframe, removeSilence: removeSilence, font: fontEl.value, anim: animEl.value, premium: isPremium(), adminToken: adminToken(), srtText: srtText })),
      };
    }
    fetch(API_BASE + '/api/clipper-jobs', opts).then(function (r) { return r.json(); }).then(function (j) {
      if (!j.ok) throw new Error(j.error || 'Job ditolak.');
      jobId = j.id; jobDuration = analysisDuration(); momentsSignature = '';
      applyJobExtras(j);
      setStatus(j.message + (typeof j.quotaLeft === 'number' ? ' (sisa kuota hari ini: ' + j.quotaLeft + ')' : ''), j.progress);
      startPoll();
    }).catch(function (e) { submit.disabled = false; setBusy(false); endProgress('failed'); setStatus(e.message); });
    }).catch(function (e) { submit.disabled = false; setBusy(false); endProgress('failed'); setStatus('SRT tidak terbaca: ' + e.message); });
  });

  renderBtn.addEventListener('click', function () {
    var words = Core.applyCorrection(jobWords, textEl.value, jobDuration);
    renderBtn.disabled = true; setBusy(true, '⏳ Merender clip…');
    beginProgress(50);
    setStatus('Mengirim render…', 50);
    var chosen = selectedMoments();
    var payloadOpts = {
        words: words, style: styleEl.value,
        reframe: reframeEl.value, removeSilence: !!(silenceEl && silenceEl.checked),
        font: fontEl.value, anim: animEl.value,
        start: selectedMoment ? selectedMoment.start : startSeconds(),
        duration: selectedMoment ? selectedMoment.duration : +durEl.value,
        hookTitle: hookTitle, hashtags: hashtags,
        ratio: ratioEl.value, layout: layoutEl.value, genre: genreEl.value,
        prompt: promptEl.value, hookStyle: hookStyleEl.value,
        hookText: hookInputEl.value, brandText: brandEl.value, brandPos: brandPosEl.value,
        censorWords: censorEl.value, vocab: vocabEl.value, captions: captionsEl.checked,
        emojiAuto: emojiEl.checked, audioEnhance: audioEl.checked,
        autoZoom: zoomEl.checked, colorFix: colorEl.checked, fadeFx: fadeEl.checked,
    };
    if (chosen.length > 1) payloadOpts.clips = chosen;
    fetch(API_BASE + '/api/clipper-jobs/' + jobId + '/render', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(chosen.length > 1
        ? Core.buildBatchRenderPayload(payloadOpts)
        : Core.buildRenderPayload(payloadOpts)),
    }).then(function (r) { return r.json(); }).then(function (j) {
      if (!j.ok) throw new Error(j.error || 'Render ditolak.');
      editWrap.hidden = true; setStatus(j.message, j.progress, j.status, j.etaSec, j.phase); startPoll();
    }).catch(function (e) { renderBtn.disabled = false; setBusy(false); endProgress('failed'); setStatus(e.message); });
  });
})();
