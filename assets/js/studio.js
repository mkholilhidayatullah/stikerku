/* ============================================================================
 * STIKERKU.ID — studio.js
 * Menghubungkan UI Audio Sticker Studio dengan logika murni di studio-core.js.
 * Semua pemrosesan media terjadi LOKAL di browser (Web Audio + MediaRecorder).
 * ========================================================================== */
(function () {
  'use strict';

  var Core = window.StikerCore;
  var Premium = window.StikerPremium;
  var UI = window.StikerUI;

  /* ---------------- State ---------------- */
  var S = {
    mediaKind: null,          // 'photo' | 'video'
    mediaFile: null,
    mediaUrl: null,
    videoHasAudio: null,      // null = belum diketahui
    extraBuffer: null,        // AudioBuffer audio tambahan
    extraSource: null,        // 'upload' | 'record'
    extraName: '',
    // Pengaturan (masuk riwayat undo/redo):
    trimStart: 0,
    trimEnd: 0,               // 0 = belum di-set; diisi saat audio dimuat
    extraVolume: 1,
    originalVolume: 1,
    audioMode: 'original'
  };

  var historyPast = [];
  var historyFuture = [];

  var audioCtx = null;
  var videoElSource = null;   // MediaElementSource untuk <video> (dibuat sekali)
  var videoElGain = null;
  var previewSource = null;
  var recorder = null;        // MediaRecorder untuk perekaman suara
  var recordChunks = [];
  var recordStream = null;
  var isRecording = false;
  var exportTimer = null;

  /* ---------------- Elemen ---------------- */
  function $(id) { return document.getElementById(id); }
  var els = {};

  document.addEventListener('DOMContentLoaded', init);

  function init() {
    ['dropzone', 'mediaInput', 'studioMain', 'previewImg', 'previewVideo', 'videoControls',
     'btnPlayPause', 'seekBar', 'timeLabel', 'fileInfo', 'btnChangeMedia', 'guideBubble',
     'guideText', 'audioPanel', 'audioPanelTitle', 'audioPanelHint', 'audioUploadInput',
     'btnRecord', 'recordStatus', 'audioEditor', 'waveCanvas', 'trimStart', 'trimEnd',
     'trimLabel', 'volExtra', 'audioMeta', 'btnPreviewAudio', 'btnRemoveAudio',
     'videoAudioPanel', 'volOriginal', 'noAudioNote', 'btnUndo', 'btnRedo',
     'btnExportWebm', 'btnExportWebp', 'exportReason', 'exportInfo', 'errorPanel',
     'errorText', 'btnResetError', 'emptyState'
    ].forEach(function (id) { els[id] = $(id); });

    setupDropzone();
    setupAudioPanel();
    setupVideoControls();
    setupExport();
    els.btnChangeMedia.addEventListener('click', resetAll);
    els.btnResetError.addEventListener('click', function () {
      els.errorPanel.hidden = true;
      resetAll();
    });
    els.btnUndo.addEventListener('click', undo);
    els.btnRedo.addEventListener('click', redo);
    // Tangkap snapshot pengaturan SEBELUM slider digeser (untuk undo).
    ['trimStart', 'trimEnd', 'volExtra', 'volOriginal'].forEach(function (id) {
      if (els[id]) {
        els[id].addEventListener('pointerdown', capturePending);
        els[id].addEventListener('focus', capturePending);
      }
    });
    refreshExportState();
    updateUndoButtons();
  }

  /* ---------------- Util ---------------- */
  function fmtBytes(n) {
    if (!n && n !== 0) return '—';
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
    return (n / (1024 * 1024)).toFixed(2) + ' MB';
  }
  function fmtTime(sec) {
    if (!isFinite(sec) || sec == null) return '0:00';
    sec = Math.max(0, Math.round(sec));
    return Math.floor(sec / 60) + ':' + ('0' + (sec % 60)).slice(-2);
  }
  function ensureCtx() {
    if (!audioCtx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      audioCtx = new AC();
    }
    if (audioCtx.state === 'suspended') audioCtx.resume();
    return audioCtx;
  }
  function buildCoreState() {
    return {
      mediaKind: S.mediaKind,
      hasExtraAudio: !!S.extraBuffer,
      extraSource: S.extraSource,
      videoHasAudio: S.videoHasAudio,
      audioMode: S.audioMode,
      originalVolume: S.originalVolume,
      extraVolume: S.extraVolume,
      isPremium: Premium.isPremium(),
      exportCountToday: Premium.getExportCount(),
      dailyLimit: Core.FREE_DAILY_LIMIT
    };
  }
  function trimmedDuration() {
    if (!S.extraBuffer) return 0;
    return Math.max(0, S.trimEnd - S.trimStart);
  }

  function showError(message) {
    els.errorText.textContent = message;
    els.errorPanel.hidden = false;
    els.errorPanel.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  /* ---------------- Undo / Redo (pengaturan saja) ---------------- */
  function snapshotSettings() {
    return {
      trimStart: S.trimStart, trimEnd: S.trimEnd,
      extraVolume: S.extraVolume, originalVolume: S.originalVolume,
      audioMode: S.audioMode
    };
  }
  function pushHistory() {
    historyPast.push(snapshotSettings());
    if (historyPast.length > 60) historyPast.shift();
    historyFuture = [];
    updateUndoButtons();
  }
  function applySettings(s) {
    S.trimStart = s.trimStart; S.trimEnd = s.trimEnd;
    S.extraVolume = s.extraVolume; S.originalVolume = s.originalVolume;
    S.audioMode = s.audioMode;
    if (els.trimStart) { els.trimStart.value = S.trimStart; els.trimEnd.value = S.trimEnd; }
    if (els.volExtra) els.volExtra.value = S.extraVolume;
    if (els.volOriginal) els.volOriginal.value = S.originalVolume;
    var radio = document.querySelector('input[name="audioMode"][value="' + S.audioMode + '"]');
    if (radio) radio.checked = true;
    drawWaveform();
    updateTrimLabel();
    refreshExportState();
  }
  function undo() {
    if (!historyPast.length) return;
    historyFuture.push(snapshotSettings());
    applySettings(historyPast.pop());
    updateUndoButtons();
  }
  function redo() {
    if (!historyFuture.length) return;
    historyPast.push(snapshotSettings());
    applySettings(historyFuture.pop());
    updateUndoButtons();
  }
  function updateUndoButtons() {
    if (els.btnUndo) els.btnUndo.disabled = historyPast.length === 0;
    if (els.btnRedo) els.btnRedo.disabled = historyFuture.length === 0;
  }

  /* ---------------- Dropzone & pemuatan media ---------------- */
  function setupDropzone() {
    var dz = els.dropzone;
    dz.addEventListener('click', function () { els.mediaInput.click(); });
    dz.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); els.mediaInput.click(); }
    });
    ['dragenter', 'dragover'].forEach(function (ev) {
      dz.addEventListener(ev, function (e) { e.preventDefault(); dz.classList.add('dragover'); });
    });
    ['dragleave', 'drop'].forEach(function (ev) {
      dz.addEventListener(ev, function (e) { e.preventDefault(); dz.classList.remove('dragover'); });
    });
    dz.addEventListener('drop', function (e) {
      var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) handleMainFile(f);
    });
    els.mediaInput.addEventListener('change', function () {
      if (els.mediaInput.files[0]) handleMainFile(els.mediaInput.files[0]);
      els.mediaInput.value = '';
    });
  }

  function handleMainFile(file) {
    var kind = Core.classifyFile(file);
    if (kind === 'audio') {
      UI.toast('error', 'Itu file audio. Untuk foto/video gunakan tombol unggah di atas; audio ditambahkan lewat panel "Tambahkan Suara".');
      return;
    }
    if (kind === 'invalid') {
      showError('Format file tidak didukung. Gunakan foto (JPG/PNG/WebP) atau video (MP4/WebM/MOV) yang valid.');
      return;
    }
    if (file.size > Core.MAX_FILE_SIZE) {
      showError('Ukuran file terlalu besar (' + fmtBytes(file.size) + '). Batas maksimum adalah 100 MB.');
      return;
    }
    resetMediaOnly();
    S.mediaFile = file;
    S.mediaKind = kind;
    S.mediaUrl = URL.createObjectURL(file);
    els.errorPanel.hidden = true;
    els.dropzone.hidden = true;
    els.emptyState.hidden = true;
    els.studioMain.hidden = false;

    if (kind === 'photo') loadPhoto(file);
    else loadVideo(file);
    refreshExportState();
  }

  function loadPhoto(file) {
    var img = new Image();
    img.onload = function () {
      els.previewImg.src = S.mediaUrl;
      els.previewImg.hidden = false;
      els.previewVideo.hidden = true;
      els.videoControls.hidden = true;
      els.fileInfo.innerHTML =
        '<strong></strong><span>Foto · ' + fmtBytes(file.size) + ' · ' +
        img.naturalWidth + '×' + img.naturalHeight + ' px</span>';
      els.fileInfo.querySelector('strong').textContent = file.name;
      // Mode FOTO: audio WAJIB. Tampilkan panduan persis + panel suara.
      els.guideText.textContent = 'Foto sudah siap! Sekarang tambahkan suara agar menjadi audio sticker.';
      els.guideBubble.hidden = false;
      els.audioPanel.hidden = false;
      els.audioPanelTitle.textContent = 'Tambahkan Suara';
      els.audioPanelHint.textContent = 'Wajib untuk mode foto — pilih upload file audio atau rekam suaramu langsung.';
      els.videoAudioPanel.hidden = true;
      els.btnExportWebp.hidden = false;
      UI.toast('success', 'Foto berhasil dimuat! Sekarang tambahkan suaranya ya.');
    };
    img.onerror = function () {
      showError('Foto tidak dapat dibuka. File mungkin rusak atau formatnya tidak didukung browser.');
    };
    img.src = S.mediaUrl;
  }

  function loadVideo(file) {
    var v = els.previewVideo;
    v.src = S.mediaUrl;
    v.hidden = false;
    els.previewImg.hidden = true;
    els.videoControls.hidden = false;
    v.onloadedmetadata = function () {
      var errors = Core.validateMediaMeta({ duration: v.duration, size: file.size });
      if (errors.length) { showError(errors[0]); return; }
      els.fileInfo.innerHTML =
        '<strong></strong><span>Video · ' + fmtBytes(file.size) + ' · Durasi ' + fmtTime(v.duration) +
        ' · ' + v.videoWidth + '×' + v.videoHeight + ' px</span>';
      els.fileInfo.querySelector('strong').textContent = file.name;
      els.seekBar.max = v.duration;
      detectVideoAudio();
      els.guideText.textContent = 'Video siap! Audio asli video dipertahankan. Kamu juga boleh menambah audio ekstra — sifatnya opsional.';
      els.guideBubble.hidden = false;
      els.audioPanel.hidden = false;
      els.audioPanelTitle.textContent = 'Tambahkan Audio Ekstra (Opsional)';
      els.audioPanelHint.textContent = 'Boleh dilewati — video tetap bisa diproses hanya dengan audio aslinya.';
      els.videoAudioPanel.hidden = false;
      els.btnExportWebp.hidden = true;
      refreshExportState();
    };
    v.onerror = function () {
      showError('Video tidak dapat diputar. File mungkin rusak atau formatnya tidak didukung browser. Coba video MP4 lain ya.');
    };
  }

  function detectVideoAudio() {
    var v = els.previewVideo;
    var has = null;
    if (typeof v.mozHasAudio !== 'undefined') has = !!v.mozHasAudio;
    else if (v.audioTracks && typeof v.audioTracks.length === 'number') has = v.audioTracks.length > 0;
    else if (typeof v.webkitAudioDecodedByteCount !== 'undefined') has = v.webkitAudioDecodedByteCount > 0;
    // Bila browser tidak memberi sinyal apa pun, asumsikan ada audio
    // (mayoritas video punya trek audio) — dievaluasi lagi saat diputar.
    if (has === null) has = true;
    S.videoHasAudio = has;
    els.noAudioNote.hidden = has;
    refreshExportState();
  }

  /* ---------------- Panel audio tambahan ---------------- */
  function setupAudioPanel() {
    els.audioUploadInput.addEventListener('change', function () {
      var f = els.audioUploadInput.files[0];
      if (f) loadExtraAudioFile(f, 'upload');
      els.audioUploadInput.value = '';
    });
    els.btnRecord.addEventListener('click', toggleRecording);
    els.btnRemoveAudio.addEventListener('click', function () {
      pushHistory();
      S.extraBuffer = null; S.extraSource = null; S.extraName = '';
      els.audioEditor.hidden = true;
      UI.toast('info', 'Audio tambahan dihapus.');
      refreshExportState();
    });
    els.btnPreviewAudio.addEventListener('click', previewExtraAudio);

    ['trimStart', 'trimEnd'].forEach(function (id) {
      els[id].addEventListener('input', function () {
        var a = parseFloat(els.trimStart.value);
        var b = parseFloat(els.trimEnd.value);
        if (a > b - 0.2) {
          if (id === 'trimStart') { a = b - 0.2; els.trimStart.value = a; }
          else { b = a + 0.2; els.trimEnd.value = b; }
        }
        S.trimStart = a; S.trimEnd = b;
        drawWaveform();
        updateTrimLabel();
      });
      els[id].addEventListener('change', pushHistoryBeforeChange);
    });
    els.volExtra.addEventListener('input', function () {
      S.extraVolume = parseFloat(els.volExtra.value);
    });
    els.volExtra.addEventListener('change', pushHistoryBeforeChange);
    els.volOriginal.addEventListener('input', function () {
      S.originalVolume = parseFloat(els.volOriginal.value);
      refreshExportState();
    });
    els.volOriginal.addEventListener('change', pushHistoryBeforeChange);
    document.querySelectorAll('input[name="audioMode"]').forEach(function (r) {
      r.addEventListener('change', function () {
        // S.audioMode masih bernilai lama saat handler ini jalan -> snapshot valid.
        historyPast.push(snapshotSettings());
        if (historyPast.length > 60) historyPast.shift();
        historyFuture = [];
        updateUndoButtons();
        S.audioMode = r.value;
        refreshExportState();
      });
    });
  }

  // Snapshot diambil saat slider mulai disentuh (pointerdown/focus), lalu
  // dimasukkan ke riwayat ketika perubahan selesai ('change').
  var pendingSnapshot = null;
  function capturePending() { pendingSnapshot = snapshotSettings(); }
  function pushHistoryBeforeChange() {
    if (pendingSnapshot) {
      historyPast.push(pendingSnapshot);
      if (historyPast.length > 60) historyPast.shift();
      historyFuture = [];
      pendingSnapshot = null;
      updateUndoButtons();
    }
  }

  function loadExtraAudioFile(file, source) {
    if (Core.classifyFile(file) !== 'audio') {
      UI.toast('error', 'File itu bukan audio. Pilih file MP3/WAV/OGG/M4A ya.');
      return;
    }
    if (file.size > Core.MAX_FILE_SIZE) {
      UI.toast('error', 'File audio terlalu besar. Batas maksimum 100 MB.');
      return;
    }
    UI.showLoading('Membaca audio…');
    file.arrayBuffer().then(function (buf) {
      return ensureCtx().decodeAudioData(buf);
    }).then(function (decoded) {
      UI.hideLoading();
      setExtraAudio(decoded, source, file.name);
    }).catch(function () {
      UI.hideLoading();
      showError('Audio tidak dapat dibaca. File mungkin rusak atau formatnya tidak didukung browser.');
    });
  }

  function setExtraAudio(buffer, source, name) {
    pushHistory();
    S.extraBuffer = buffer;
    S.extraSource = source;
    S.extraName = name || (source === 'record' ? 'Rekaman suara' : 'Audio');
    S.trimStart = 0;
    S.trimEnd = buffer.duration;
    els.trimStart.max = buffer.duration;
    els.trimEnd.max = buffer.duration;
    els.trimStart.value = 0;
    els.trimEnd.value = buffer.duration;
    els.trimStart.step = 0.1; els.trimEnd.step = 0.1;
    els.audioMeta.textContent =
      (source === 'record' ? '🎙️ Rekaman' : '🎵 ' + S.extraName) +
      ' · Durasi total ' + fmtTime(buffer.duration);
    els.audioEditor.hidden = false;
    var mixRadio = document.querySelector('input[name="audioMode"][value="mix"]');
    if (mixRadio) mixRadio.disabled = false;
    drawWaveform();
    updateTrimLabel();
    refreshExportState();
    UI.toast('success', 'Audio siap! Atur potongan & volumenya, lalu ekspor.');
  }

  function toggleRecording() {
    if (isRecording) { stopRecording(); return; }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      UI.toast('error', 'Browser ini tidak mendukung perekaman suara.');
      return;
    }
    navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
      recordStream = stream;
      recordChunks = [];
      var mime = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : '';
      recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      recorder.ondataavailable = function (e) { if (e.data.size) recordChunks.push(e.data); };
      recorder.onstop = function () {
        var blob = new Blob(recordChunks, { type: recorder.mimeType || 'audio/webm' });
        stream.getTracks().forEach(function (t) { t.stop(); });
        isRecording = false;
        els.btnRecord.textContent = '🎙️ Rekam Suara';
        els.recordStatus.textContent = 'Memproses rekaman…';
        blob.arrayBuffer().then(function (buf) {
          return ensureCtx().decodeAudioData(buf);
        }).then(function (decoded) {
          els.recordStatus.textContent = '';
          setExtraAudio(decoded, 'record', 'Rekaman suara');
        }).catch(function () {
          els.recordStatus.textContent = '';
          showError('Rekaman tidak dapat dibaca. Coba rekam ulang ya.');
        });
      };
      recorder.start();
      isRecording = true;
      els.btnRecord.textContent = '⏹️ Berhenti Merekam';
      els.recordStatus.textContent = 'Merekam… bicara sekarang, tekan tombol lagi untuk berhenti.';
    }).catch(function () {
      UI.toast('error', 'Izin mikrofon ditolak. Aktifkan izin mic di browser untuk merekam suara.');
    });
  }
  function stopRecording() { if (recorder && isRecording) recorder.stop(); }

  /* ---------------- Waveform & trim ---------------- */
  function drawWaveform() {
    var canvas = els.waveCanvas;
    if (!canvas || !S.extraBuffer) return;
    var dpr = window.devicePixelRatio || 1;
    var w = canvas.clientWidth || 320;
    var h = 84;
    canvas.width = w * dpr; canvas.height = h * dpr;
    var ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, h);
    var data = S.extraBuffer.getChannelData(0);
    var samples = Math.floor(w);
    var block = Math.floor(data.length / samples) || 1;
    var dur = S.extraBuffer.duration;
    var selStart = (S.trimStart / dur) * w;
    var selEnd = (S.trimEnd / dur) * w;
    // Latar wilayah terpilih
    ctx.fillStyle = '#EFE9FF';
    ctx.fillRect(selStart, 0, selEnd - selStart, h);
    for (var x = 0; x < samples; x++) {
      var min = 1, max = -1;
      var start = x * block;
      for (var i = 0; i < block; i += Math.max(1, Math.floor(block / 24))) {
        var val = data[start + i] || 0;
        if (val < min) min = val;
        if (val > max) max = val;
      }
      var inSel = x >= selStart && x <= selEnd;
      ctx.fillStyle = inSel ? '#7C3AED' : '#C9BDF2';
      var y1 = ((1 - max) / 2) * h;
      var y2 = ((1 - min) / 2) * h;
      ctx.fillRect(x, y1, 1, Math.max(1, y2 - y1));
    }
    // Garis batas potong
    ctx.fillStyle = '#FFC531';
    ctx.fillRect(selStart - 1, 0, 2, h);
    ctx.fillRect(selEnd - 1, 0, 2, h);
  }

  function updateTrimLabel() {
    if (!S.extraBuffer) return;
    els.trimLabel.textContent =
      'Potong: ' + fmtTime(S.trimStart) + ' – ' + fmtTime(S.trimEnd) +
      ' (hasil ' + fmtTime(trimmedDuration()) + ') · Volume ' +
      Math.round(S.extraVolume * 100) + '%';
  }

  function previewExtraAudio() {
    if (!S.extraBuffer) return;
    stopPreview();
    var ctx = ensureCtx();
    var src = ctx.createBufferSource();
    src.buffer = S.extraBuffer;
    var gain = ctx.createGain();
    gain.gain.value = S.extraVolume;
    src.connect(gain); gain.connect(ctx.destination);
    src.start(0, S.trimStart, trimmedDuration());
    previewSource = src;
    src.onended = function () { previewSource = null; };
  }
  function stopPreview() {
    if (previewSource) {
      try { previewSource.stop(); } catch (e) { /* sudah berhenti */ }
      previewSource = null;
    }
  }

  /* ---------------- Kontrol video ---------------- */
  function setupVideoControls() {
    var v = els.previewVideo;
    els.btnPlayPause.addEventListener('click', function () {
      if (v.paused) v.play(); else v.pause();
    });
    v.addEventListener('play', function () { els.btnPlayPause.textContent = '⏸️ Jeda'; detectVideoAudioSoft(); });
    v.addEventListener('pause', function () { els.btnPlayPause.textContent = '▶️ Putar'; });
    v.addEventListener('timeupdate', function () {
      els.seekBar.value = v.currentTime;
      els.timeLabel.textContent = fmtTime(v.currentTime) + ' / ' + fmtTime(v.duration);
    });
    els.seekBar.addEventListener('input', function () {
      v.currentTime = parseFloat(els.seekBar.value);
    });
  }
  function detectVideoAudioSoft() {
    // Setelah video benar-benar diputar, sinyal byte audio lebih akurat.
    var v = els.previewVideo;
    if (typeof v.webkitAudioDecodedByteCount !== 'undefined') {
      var has = v.webkitAudioDecodedByteCount > 0;
      if (has !== S.videoHasAudio) {
        S.videoHasAudio = has;
        els.noAudioNote.hidden = has;
        refreshExportState();
      }
    }
  }

  /* ---------------- Status ekspor ---------------- */
  function refreshExportState() {
    if (!els.btnExportWebm) return;
    var st = buildCoreState();
    var verdict = Core.canExport(st);
    els.btnExportWebm.disabled = !verdict.ok;
    if (S.mediaKind === 'photo') els.btnExportWebp.disabled = false;
    if (!S.mediaKind) {
      els.exportReason.textContent = '';
    } else if (!verdict.ok) {
      els.exportReason.textContent = '⛔ ' + verdict.reasons[0];
    } else {
      var plan = Core.resolveAudioPlan(st);
      var planText = {
        original: 'Audio asli video', extra: 'Audio tambahan',
        mix: 'Gabungan audio asli + tambahan', none: 'Tanpa audio'
      }[plan.plan];
      els.exportReason.textContent = '✅ Siap ekspor · Sumber suara: ' + planText + '.';
    }
    els.exportInfo.textContent = Premium.isPremium()
      ? '⭐ Premium aktif — ekspor tanpa batas.'
      : 'Ekspor hari ini: ' + Premium.getExportCount() + ' / ' + Core.FREE_DAILY_LIMIT +
        ' (gratis). Besok kuotanya segar lagi!';
    var mixRadio = document.querySelector('input[name="audioMode"][value="mix"]');
    if (mixRadio && !S.extraBuffer) mixRadio.disabled = true;
    updateTrimLabel();
  }

  /* ---------------- Ekspor ---------------- */
  function setupExport() {
    els.btnExportWebm.addEventListener('click', function () {
      var verdict = Core.canExport(buildCoreState());
      if (!verdict.ok) { UI.toast('error', verdict.reasons[0]); return; }
      if (S.mediaKind === 'photo') exportPhotoWebm();
      else exportVideoWebm();
    });
    els.btnExportWebp.addEventListener('click', function () {
      if (S.mediaKind === 'photo') exportPhotoWebp();
    });
  }

  function pickMime() {
    var candidates = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
    for (var i = 0; i < candidates.length; i++) {
      if (window.MediaRecorder && MediaRecorder.isTypeSupported(candidates[i])) return candidates[i];
    }
    return '';
  }

  function downloadBlob(blob, filename) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
  }

  function onExportSuccess(kindLabel) {
    Premium.incrementExportCount();
    refreshExportState();
    UI.toast('success', kindLabel + ' berhasil dibuat dan diunduh! Cek folder unduhan HP kamu.');
  }

  function drawPhotoContain(ctx, img, size) {
    ctx.clearRect(0, 0, size, size);
    var scale = Math.min(size / img.naturalWidth, size / img.naturalHeight);
    var w = img.naturalWidth * scale;
    var h = img.naturalHeight * scale;
    ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
  }

  function exportPhotoWebp() {
    var img = els.previewImg;
    var canvas = document.createElement('canvas');
    canvas.width = 512; canvas.height = 512;
    drawPhotoContain(canvas.getContext('2d'), img, 512);
    if (canvas.toBlob) {
      canvas.toBlob(function (blob) {
        if (!blob) { UI.toast('error', 'Browser tidak mendukung ekspor WebP. Gunakan ekspor WebM bersuara ya.'); return; }
        downloadBlob(blob, 'stikerku-stiker.webp');
        onExportSuccess('Stiker WebP (tanpa suara)');
      }, 'image/webp', 0.92);
    }
  }

  function exportPhotoWebm() {
    var ctx = ensureCtx();
    var img = els.previewImg;
    var size = 512;
    var canvas = document.createElement('canvas');
    canvas.width = size; canvas.height = size;
    var c2d = canvas.getContext('2d');
    drawPhotoContain(c2d, img, size);

    var videoStream = canvas.captureStream(30);
    var dest = ctx.createMediaStreamDestination();
    var src = ctx.createBufferSource();
    src.buffer = S.extraBuffer;
    var gain = ctx.createGain();
    gain.gain.value = S.extraVolume;
    src.connect(gain); gain.connect(dest);

    var tracks = videoStream.getVideoTracks().concat(dest.stream.getAudioTracks());
    var combined = new MediaStream(tracks);
    var mime = pickMime();
    var rec = new MediaRecorder(combined, mime ? { mimeType: mime } : undefined);
    var chunks = [];
    rec.ondataavailable = function (e) { if (e.data.size) chunks.push(e.data); };
    var dur = trimmedDuration();
    var startedAt = Date.now();
    UI.showLoading('Membuat audio sticker… 0%');
    var rafId = null;
    function loop() {
      drawPhotoContain(c2d, img, size); // jaga aliran frame tetap hidup
      var pct = Math.min(99, Math.round(((Date.now() - startedAt) / (dur * 1000)) * 100));
      UI.setLoadingText('Membuat audio sticker… ' + pct + '%');
      rafId = requestAnimationFrame(loop);
    }
    rec.onstop = function () {
      cancelAnimationFrame(rafId);
      UI.hideLoading();
      var blob = new Blob(chunks, { type: 'video/webm' });
      if (!blob.size) { UI.toast('error', 'Ekspor gagal — hasil kosong. Coba lagi ya.'); return; }
      downloadBlob(blob, 'stikerku-audio-sticker.webm');
      onExportSuccess('Audio sticker WebM');
    };
    rec.onerror = function () {
      cancelAnimationFrame(rafId);
      UI.hideLoading();
      UI.toast('error', 'Ekspor gagal di tengah jalan. Coba lagi ya.');
    };
    rec.start(250);
    src.start(0, S.trimStart, dur);
    loop();
    exportTimer = setTimeout(function () {
      try { rec.stop(); } catch (e) { /* selesai */ }
      try { src.stop(); } catch (e) { /* selesai */ }
    }, dur * 1000 + 150);
  }

  function exportVideoWebm() {
    var v = els.previewVideo;
    var ctx = ensureCtx();
    var st = buildCoreState();
    var plan = Core.resolveAudioPlan(st);

    if (!v.captureStream && !v.mozCaptureStream) {
      UI.toast('error', 'Browser ini tidak mendukung penangkapan video. Coba Chrome di Android ya.');
      return;
    }
    var vStream = (v.captureStream || v.mozCaptureStream).call(v);
    var tracks = vStream.getVideoTracks().slice();
    var dest = null;
    var extraSrc = null;

    var needAudioGraph = plan.plan !== 'none';
    if (needAudioGraph) {
      dest = ctx.createMediaStreamDestination();
      if (plan.plan === 'original' || plan.plan === 'mix') {
        // Rutekan audio elemen video lewat graph (dibuat sekali seumur elemen).
        if (!videoElSource) {
          try {
            videoElSource = ctx.createMediaElementSource(v);
            videoElGain = ctx.createGain();
            videoElSource.connect(videoElGain);
            videoElGain.connect(ctx.destination); // tetap terdengar saat preview
          } catch (e) {
            UI.toast('error', 'Audio video tidak bisa ditangkap di browser ini.');
            return;
          }
        }
        videoElGain.gain.value = plan.gains.original;
        videoElGain.connect(dest);
      }
      if ((plan.plan === 'extra' || plan.plan === 'mix') && S.extraBuffer) {
        extraSrc = ctx.createBufferSource();
        extraSrc.buffer = S.extraBuffer;
        var g = ctx.createGain();
        g.gain.value = plan.gains.extra;
        extraSrc.connect(g); g.connect(dest);
      }
      tracks = tracks.concat(dest.stream.getAudioTracks());
    } else {
      // Tanpa audio: pastikan audio elemen tidak bocor ke hasil.
      v.muted = true;
    }

    var combined = new MediaStream(tracks);
    var mime = pickMime();
    var rec = new MediaRecorder(combined, mime ? { mimeType: mime } : undefined);
    var chunks = [];
    rec.ondataavailable = function (e) { if (e.data.size) chunks.push(e.data); };

    UI.showLoading('Mengekspor video… 0%');
    var progressInt = setInterval(function () {
      if (v.duration) {
        UI.setLoadingText('Mengekspor video… ' + Math.min(99, Math.round((v.currentTime / v.duration) * 100)) + '%');
      }
    }, 300);

    function cleanup() {
      clearInterval(progressInt);
      if (videoElGain && dest) { try { videoElGain.disconnect(dest); } catch (e) { /* abaikan */ } }
      if (plan.plan === 'none') v.muted = false;
    }
    rec.onstop = function () {
      cleanup();
      UI.hideLoading();
      var blob = new Blob(chunks, { type: 'video/webm' });
      if (!blob.size) { UI.toast('error', 'Ekspor gagal — hasil kosong. Coba lagi ya.'); return; }
      downloadBlob(blob, 'stikerku-video-sticker.webm');
      onExportSuccess('Video sticker WebM');
    };
    rec.onerror = function () {
      cleanup();
      UI.hideLoading();
      UI.toast('error', 'Ekspor video gagal. Coba lagi ya.');
    };

    v.currentTime = 0;
    var onEnded = function () {
      v.removeEventListener('ended', onEnded);
      setTimeout(function () { try { rec.stop(); } catch (e) { /* selesai */ } }, 200);
    };
    v.addEventListener('ended', onEnded);
    rec.start(250);
    if (extraSrc) {
      // Mulai audio ekstra bersamaan dengan video dari awal.
      try { extraSrc.start(0, S.trimStart, Math.min(trimmedDuration(), v.duration || trimmedDuration())); } catch (e) { /* abaikan */ }
    }
    var playPromise = v.play();
    if (playPromise && playPromise.catch) {
      playPromise.catch(function () {
        cleanup();
        UI.hideLoading();
        UI.toast('error', 'Video tidak bisa diputar untuk diekspor. Tekan tombol Putar dulu sekali, lalu ekspor lagi.');
      });
    }
    // Pengaman: berhenti maksimal durasi video + 2 detik.
    exportTimer = setTimeout(function () {
      if (rec.state !== 'inactive') { try { rec.stop(); } catch (e) { /* selesai */ } }
    }, ((v.duration || 0) + 2) * 1000);
  }

  /* ---------------- Reset ---------------- */
  function resetMediaOnly() {
    stopPreview();
    if (exportTimer) { clearTimeout(exportTimer); exportTimer = null; }
    if (S.mediaUrl) { URL.revokeObjectURL(S.mediaUrl); S.mediaUrl = null; }
    S.mediaKind = null; S.mediaFile = null; S.videoHasAudio = null;
    els.previewVideo.pause && els.previewVideo.removeAttribute('src');
    els.previewVideo.load && els.previewVideo.load();
  }
  function resetAll() {
    resetMediaOnly();
    S.extraBuffer = null; S.extraSource = null; S.extraName = '';
    historyPast = []; historyFuture = [];
    els.audioEditor.hidden = true;
    els.studioMain.hidden = true;
    els.guideBubble.hidden = true;
    els.dropzone.hidden = false;
    els.emptyState.hidden = false;
    els.previewImg.hidden = true;
    els.previewVideo.hidden = true;
    updateUndoButtons();
    refreshExportState();
  }
})();
