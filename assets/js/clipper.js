/* Clipper StikerKu tahap 1: tautan/upload → transkrip → koreksi → render. */
(function () {
  'use strict';
  var API_BASE = 'https://stikerku.pages.dev';
  var $ = function (id) { return document.getElementById(id); };
  var urlEl = $('clip-url'), fileEl = $('clip-file'), startEl = $('clip-start'),
    durEl = $('clip-duration'), styleEl = $('clip-style'), modeEl = $('clip-mode'),
    fontEl = $('clip-font'), animEl = $('clip-anim'), previewEl = $('clip-font-preview'),
    submit = $('clip-submit'), statusEl = $('clip-status'), barEl = $('clip-bar'),
    editWrap = $('clip-edit'), textEl = $('clip-transcript'), renderBtn = $('clip-render'),
    resultWrap = $('clip-result'), videoEl = $('clip-video'), dlEl = $('clip-download'),
    stickerBtn = $('clip-sticker');
  if (!submit) return;
  function syncPreview() {
    if (!previewEl || !fontEl) return;
    var f = (window.ClipperCore.FONTS || []).filter(function (x) { return x.key === fontEl.value; })[0];
    if (f) previewEl.style.fontFamily = f.family;
  }
  if (fontEl) { fontEl.addEventListener('change', syncPreview); syncPreview(); }
  var jobId = null, jobWords = [], jobDuration = 30, pollTimer = null;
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
  function poll() {
    fetch(API_BASE + '/api/clipper-jobs/' + jobId).then(function (r) { return r.json(); }).then(function (j) {
      if (!j.ok) throw new Error(j.error || 'Job hilang.');
      setStatus(j.message, j.progress);
      if (j.status === 'menunggu_koreksi') {
        clearInterval(pollTimer);
        jobWords = j.words || []; jobDuration = j.duration || jobDuration;
        textEl.value = window.ClipperCore.wordsToText(jobWords);
        editWrap.hidden = false;
        if (j.transcriptSource === 'manual') {
          setStatus('Transkrip otomatis belum aktif di server — ketik isi ucapannya di bawah, lalu render.', 50);
        }
      } else if (j.status === 'ready') {
        clearInterval(pollTimer);
        var fileUrl = API_BASE + j.fileUrl;
        videoEl.src = fileUrl; dlEl.href = fileUrl;
        resultWrap.hidden = false; submit.disabled = false;
      } else if (j.status === 'failed') {
        clearInterval(pollTimer); submit.disabled = false;
      }
    }).catch(function (e) { setStatus('Gangguan jaringan: ' + e.message); });
  }
  function startPoll() { clearInterval(pollTimer); pollTimer = setInterval(poll, 3000); poll(); }

  submit.addEventListener('click', function () {
    var hasFile = fileEl.files && fileEl.files.length > 0;
    var err = window.ClipperCore.validateInput({
      url: urlEl.value, hasFile: hasFile, start: startEl.value, duration: durEl.value,
    });
    if (err) { setStatus(err); return; }
    submit.disabled = true; editWrap.hidden = true; resultWrap.hidden = true;
    setStatus('Mengirim job…', 5);
    var opts;
    if (hasFile) {
      var form = new FormData();
      form.append('video', fileEl.files[0]);
      form.append('start', startEl.value); form.append('duration', durEl.value);
      form.append('style', styleEl.value); form.append('mode', modeEl.value);
      form.append('font', fontEl.value); form.append('anim', animEl.value); form.append('premium', isPremium() ? '1' : '0');
      opts = { method: 'POST', body: form };
    } else {
      opts = {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: urlEl.value.trim(), start: +startEl.value, duration: +durEl.value, style: styleEl.value, mode: modeEl.value, font: fontEl.value, anim: animEl.value, premium: isPremium() }),
      };
    }
    fetch(API_BASE + '/api/clipper-jobs', opts).then(function (r) { return r.json(); }).then(function (j) {
      if (!j.ok) throw new Error(j.error || 'Job ditolak.');
      jobId = j.id; jobDuration = +durEl.value;
      setStatus(j.message + (typeof j.quotaLeft === 'number' ? ' (sisa kuota hari ini: ' + j.quotaLeft + ')' : ''), j.progress);
      startPoll();
    }).catch(function (e) { submit.disabled = false; setStatus(e.message); });
  });

  renderBtn.addEventListener('click', function () {
    var words = window.ClipperCore.applyCorrection(jobWords, textEl.value, jobDuration);
    renderBtn.disabled = true;
    fetch(API_BASE + '/api/clipper-jobs/' + jobId + '/render', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ words: words, style: styleEl.value, mode: modeEl.value, font: fontEl.value, anim: animEl.value }),
    }).then(function (r) { return r.json(); }).then(function (j) {
      if (!j.ok) throw new Error(j.error || 'Render ditolak.');
      editWrap.hidden = true; setStatus(j.message, j.progress); startPoll();
    }).catch(function (e) { renderBtn.disabled = false; setStatus(e.message); });
  });

  stickerBtn.addEventListener('click', function () {
    window.location.href = 'studio.html';
  });
})();
