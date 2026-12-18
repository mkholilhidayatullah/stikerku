/* ============================================================================
 * STIKERKU.ID — studio.js
 * Menghubungkan UI Audio Sticker Studio dengan logika murni di studio-core.js.
 * Pratinjau & pengeditan audio berjalan lokal (Web Audio). Ekspor akhir:
 * stiker WebP 512x512 (canvas untuk foto, ffmpeg.wasm untuk video) +
 * voice note OGG Opus (ffmpeg.wasm) — lihat bagian Ekspor di bawah.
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
    mediaDuration: 0,         // durasi video (detik), diisi saat metadata termuat
    mediaUrl: null,
    videoHasAudio: null,      // null = belum diketahui
    extraBuffer: null,        // AudioBuffer audio tambahan
    extraFile: null,          // File/Blob mentah audio tambahan (untuk ffmpeg)
    extraSource: null,        // 'upload' | 'record'
    extraName: '',
    // Pengaturan (masuk riwayat undo/redo):
    trimStart: 0,
    trimEnd: 0,               // 0 = belum di-set; diisi saat audio dimuat
    extraVolume: 1,
    originalVolume: 1,
    audioMode: 'original',
    stickerScale: 1       // ukuran isi stiker 0,5–2 (fitur perbesar/perkecil)
  };

  // Paparan state untuk modul kirim-ke-saluran (channel-send.js membaca
  // objek ini langsung; S bermutasi di tempat sehingga selalu mutakhir).
  window.StikerKuStudioState = S;

  var historyPast = [];
  var historyFuture = [];

  var audioCtx = null;
  var previewSource = null;
  var recorder = null;        // MediaRecorder untuk perekaman suara
  var recordChunks = [];
  var recordStream = null;
  var isRecording = false;
  var recordPending = false;   // izin mikrofon sedang diminta
  var recordGeneration = 0;    // naik saat reset: hasil izin lama dibuang
  var discardRecording = false;
  var exportBusy = false;      // kunci ekspor: satu proses saja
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
     'stickerScale', 'stickerScaleLabel', 'btnScaleDown', 'btnScaleUp', 'btnScaleReset',
     'btnExportSticker', 'btnExportSplit', 'btnExportVoice', 'btnExportPackage', 'btnExportVideo', 'btnShareWa', 'exportReason',
     'edFit', 'edSplit',
     'exportInfo', 'errorPanel',
     'errorText', 'btnResetError', 'emptyState'
    ].forEach(function (id) { els[id] = $(id); });

    setupDropzone();
    setupScaleControls();
    setupFitControls();
    setupAudioPanel();
    setupVideoControls();
    setupExport();
    // Tombol "Bagikan ke WhatsApp" hanya ditampilkan bila browser
    // benar-benar mendukung Web Share API dengan file. Bila tidak,
    // tombol disembunyikan total — tidak ada tombol mati di halaman.
    shareFilesSupported = detectShareFiles();
    if (els.btnShareWa && !shareFilesSupported) els.btnShareWa.hidden = true;
    els.btnChangeMedia.addEventListener('click', resetAll);
    els.btnResetError.addEventListener('click', function () {
      els.errorPanel.hidden = true;
      resetAll();
    });
    els.btnUndo.addEventListener('click', undo);
    els.btnRedo.addEventListener('click', redo);
    // Tangkap snapshot pengaturan SEBELUM slider digeser (untuk undo).
    ['trimStart', 'trimEnd', 'volExtra', 'volOriginal', 'stickerScale'].forEach(function (id) {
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
  // Beri tahu modul saluran bahwa isi berubah: tombol keadaan 'done'
  // harus kembali idle agar versi baru bisa dikirim.
  function notifyMediaChanged() {
    try { document.dispatchEvent(new window.CustomEvent('stikerku:media-changed')); } catch (e) { /* abaikan */ }
  }
  function trimmedDuration() {
    if (!S.extraBuffer) return 0;
    return Math.max(0, S.trimEnd - S.trimStart);
  }

  // Deteksi dukungan Web Share API dengan file (untuk tombol bagikan).
  var shareFilesSupported = false;
  function detectShareFiles() {
    try {
      if (!navigator.share || !navigator.canShare || typeof File !== 'function') return false;
      var probe = new File([new Blob(['x'], { type: 'image/webp' })],
        'sticker.webp', { type: 'image/webp' });
      return !!navigator.canShare({ files: [probe] });
    } catch (e) {
      return false;
    }
  }

  /* ---------------- Ukuran stiker (perbesar/perkecil) ---------------- */
  function applyStickerScale() {
    var pct = Math.round(S.stickerScale * 100);
    if (els.stickerScale) els.stickerScale.value = pct;
    if (els.stickerScaleLabel) els.stickerScaleLabel.textContent = pct + '%';
    // Panel edit (channel-send.js) menggabungkan zoom/geser/putar dengan
    // skala ini dalam satu transform pratinjau; delegasikan bila ada.
    if (window.StikerKuEdits && window.StikerKuEdits.refresh) {
      window.StikerKuEdits.refresh();
      return;
    }
    var tf = 'scale(' + S.stickerScale + ')';
    if (els.previewImg) els.previewImg.style.transform = tf;
    if (els.previewVideo) els.previewVideo.style.transform = tf;
  }
  function setStickerScale(pct) {
    S.stickerScale = Core.clampStickerScale(pct / 100);
    applyStickerScale();
    notifyMediaChanged();
    refreshExportState();
  }
  function setupScaleControls() {
    if (!els.stickerScale) return;
    els.stickerScale.addEventListener('input', function () {
      setStickerScale(parseFloat(els.stickerScale.value));
    });
    els.stickerScale.addEventListener('change', pushHistoryBeforeChange);
    function step(delta) {
      pushHistory();
      setStickerScale(Math.round(S.stickerScale * 100) + delta);
    }
    els.btnScaleDown.addEventListener('click', function () { step(-10); });
    els.btnScaleUp.addEventListener('click', function () { step(10); });
    els.btnScaleReset.addEventListener('click', function () {
      pushHistory();
      setStickerScale(100);
    });
    applyStickerScale();
  }

  /* ---------------- Mode tampilan utuh/crop + potong beberapa ----------------
   * Kontrolnya di panel edit (edFit/edSplit) agar satu pilihan berlaku
   * untuk unduhan lokal DAN kirim ke saluran (channel-send.js membaca
   * elemen yang sama ke settings.edits). Bawaan 'utuh' = perilaku
   * ekspor lokal Studio sejak awal (pad transparan). */
  function fitMode() {
    return Core.normalizeFitMode(els.edFit ? els.edFit.value : 'utuh');
  }
  function splitWanted() {
    return !!(els.edSplit && els.edSplit.checked);
  }
  function applyFitPreview() {
    var fit = fitMode() === 'crop' ? 'cover' : 'contain';
    if (els.previewImg) els.previewImg.style.objectFit = fit;
    if (els.previewVideo) els.previewVideo.style.objectFit = fit;
  }
  function setupFitControls() {
    [els.edFit, els.edSplit].forEach(function (el) {
      if (!el) return;
      el.addEventListener('change', function () {
        applyFitPreview();
        notifyMediaChanged();
        refreshExportState();
      });
    });
    applyFitPreview();
  }
  // Bagian-bagian split untuk video saat ini (maks 60 dtk pertama
  // agar unduhan berurutan tidak berlebihan); [] bila tidak berlaku.
  function splitPartsNow() {
    if (S.mediaKind !== 'video') return [];
    var dur = els.previewVideo && isFinite(els.previewVideo.duration)
      ? els.previewVideo.duration : S.mediaDuration;
    if (!(dur > 10)) return [];
    return Core.planSplitParts(Math.min(dur, 60));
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
      audioMode: S.audioMode, stickerScale: S.stickerScale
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
    S.stickerScale = Core.clampStickerScale(s.stickerScale);
    applyStickerScale();
    if (els.trimStart) { els.trimStart.value = S.trimStart; els.trimEnd.value = S.trimEnd; }
    if (els.volExtra) els.volExtra.value = S.extraVolume;
    if (els.volOriginal) els.volOriginal.value = S.originalVolume;
    var radio = document.querySelector('input[name="audioMode"][value="' + S.audioMode + '"]');
    if (radio) radio.checked = true;
    drawWaveform();
    updateTrimLabel();
    notifyMediaChanged();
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
    S.stickerScale = 1;
    applyStickerScale();
    S.mediaFile = file;
    S.mediaKind = kind;
    S.mediaUrl = URL.createObjectURL(file);
    els.errorPanel.hidden = true;
    els.dropzone.hidden = true;
    els.emptyState.hidden = true;
    els.studioMain.hidden = false;

    if (kind === 'photo') loadPhoto(file);
    else loadVideo(file);
    notifyMediaChanged();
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
      S.mediaDuration = isFinite(v.duration) ? v.duration : 0;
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
    else if (typeof v.webkitAudioDecodedByteCount !== 'undefined') has = v.webkitAudioDecodedByteCount > 0 ? true : null;
    // Chrome: webkitAudioDecodedByteCount bernilai 0 SEBELUM video diputar —
    // itu BUKAN bukti video bisu. Nol di sini berarti "belum diketahui"
    // (null -> diasumsikan ada audio; dikoreksi detectVideoAudioSoft
    // setelah video benar-benar diputar).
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
      S.extraBuffer = null; S.extraFile = null; S.extraSource = null; S.extraName = '';
      // Mode gabungan/extra tidak valid lagi tanpa audio tambahan:
      // kembalikan pilihan ke audio asli agar radio yang tercentang
      // tidak menunjuk mode yang sudah nonaktif.
      if (S.audioMode === 'mix' || S.audioMode === 'extra') {
        S.audioMode = 'original';
        var origRadio = document.querySelector('input[name="audioMode"][value="original"]');
        if (origRadio) origRadio.checked = true;
      }
      els.audioEditor.hidden = true;
      notifyMediaChanged();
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
        notifyMediaChanged();
        drawWaveform();
        updateTrimLabel();
      });
      els[id].addEventListener('change', pushHistoryBeforeChange);
    });
    els.volExtra.addEventListener('input', function () {
      S.extraVolume = parseFloat(els.volExtra.value);
      notifyMediaChanged();
    });
    els.volExtra.addEventListener('change', pushHistoryBeforeChange);
    els.volOriginal.addEventListener('input', function () {
      S.originalVolume = parseFloat(els.volOriginal.value);
      notifyMediaChanged();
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
        notifyMediaChanged();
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
    // extraFile HANYA dipasang setelah decode berhasil: audio rusak
    // tidak boleh ikut terkirim/terekspor menggantikan audio lama.
    file.arrayBuffer().then(function (buf) {
      return ensureCtx().decodeAudioData(buf);
    }).then(function (decoded) {
      UI.hideLoading();
      S.extraFile = file; // file mentah untuk ffmpeg voice note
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
    notifyMediaChanged();
    refreshExportState();
    UI.toast('success', 'Audio siap! Atur potongan & volumenya, lalu ekspor.');
  }

  function toggleRecording() {
    if (isRecording) { stopRecording(); return; }
    if (recordPending) return; // klik ganda saat izin mikrofon pending
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      UI.toast('error', 'Browser ini tidak mendukung perekaman suara.');
      return;
    }
    recordPending = true;
    discardRecording = false;
    var gen = recordGeneration;
    if (els.btnRecord) els.btnRecord.disabled = true;
    navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
      recordPending = false;
      if (els.btnRecord) els.btnRecord.disabled = false;
      if (gen !== recordGeneration) {
        // Sudah di-reset selagi izin diminta: matikan stream, jangan merekam.
        stream.getTracks().forEach(function (t) { t.stop(); });
        return;
      }
      recordStream = stream;
      recordChunks = [];
      var mime = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : '';
      recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      recorder.ondataavailable = function (e) { if (e.data.size) recordChunks.push(e.data); };
      recorder.onstop = function () {
        var blob = new Blob(recordChunks, { type: recorder.mimeType || 'audio/webm' });
        stream.getTracks().forEach(function (t) { t.stop(); });
        if (recordStream === stream) recordStream = null;
        isRecording = false;
        els.btnRecord.textContent = '🎙️ Rekam Suara';
        if (discardRecording || gen !== recordGeneration) {
          discardRecording = false;
          els.recordStatus.textContent = '';
          return; // dibuang oleh resetAll — jangan pasang sebagai audio
        }
        els.recordStatus.textContent = 'Memproses rekaman…';
        blob.arrayBuffer().then(function (buf) {
          return ensureCtx().decodeAudioData(buf);
        }).then(function (decoded) {
          els.recordStatus.textContent = '';
          // extraFile hanya setelah decode berhasil (rekaman rusak
          // tidak terkirim menggantikan audio lama yang valid).
          S.extraFile = blob;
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
      recordPending = false;
      if (els.btnRecord) els.btnRecord.disabled = false;
      if (gen === recordGeneration) {
        UI.toast('error', 'Izin mikrofon ditolak. Aktifkan izin mic di browser untuk merekam suara.');
      }
    });
  }
  function stopRecording() { if (recorder && isRecording) recorder.stop(); }
  // Hentikan rekaman + stream sungguhan (resetAll/Ganti Media).
  function stopRecordingHard() {
    recordGeneration++;
    discardRecording = true;
    if (recorder && (isRecording || recorder.state === 'recording' || recorder.state === 'paused')) {
      try { recorder.stop(); } catch (e) { /* sudah berhenti */ }
    }
    if (recordStream) {
      recordStream.getTracks().forEach(function (t) { try { t.stop(); } catch (e) { /* abaikan */ } });
      recordStream = null;
    }
    isRecording = false;
    recordChunks = [];
    if (els.btnRecord) { els.btnRecord.disabled = false; els.btnRecord.textContent = '🎙️ Rekam Suara'; }
    if (els.recordStatus) els.recordStatus.textContent = '';
  }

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
    if (!els.btnExportSticker) return;
    var st = buildCoreState();
    var verdict = Core.canExport(st);
    var plan = Core.resolveAudioPlan(st);
    els.btnExportSticker.disabled = exportBusy || !verdict.ok;
    els.btnExportPackage.disabled = exportBusy || !verdict.ok;
    // Tombol bagikan mengikuti gerbang yang sama seperti Paket WA.
    if (els.btnShareWa) els.btnShareWa.disabled = exportBusy || !verdict.ok;
    // Video MP4 menyatu: gerbang sama seperti paket untuk foto (audio
    // wajib); untuk video selalu boleh selama ada video (rencana audio
    // 'none' pun tetap menghasilkan MP4 senyap yang sah).
    els.btnExportVideo.disabled = exportBusy || !verdict.ok;
    // Voice note hanya ada bila rencana audio bukan 'none'.
    els.btnExportVoice.disabled = exportBusy || !verdict.ok || plan.plan === 'none';
    els.btnExportSticker.textContent = S.mediaKind === 'video'
      ? '🎞️ Unduh Stiker Bergerak (.webp)'
      : '🖼️ Unduh Stiker (.webp)';
    if (els.btnExportSplit) {
      var parts = splitPartsNow();
      els.btnExportSplit.hidden = parts.length < 2;
      els.btnExportSplit.disabled = exportBusy || !verdict.ok || parts.length < 2;
      if (parts.length >= 2) {
        els.btnExportSplit.textContent =
          '✂️ Potong Jadi ' + parts.length + ' Stiker (unduh berurutan)';
      }
    }
    if (!S.mediaKind) {
      els.exportReason.textContent = '';
    } else if (!verdict.ok) {
      els.exportReason.textContent = '⛔ ' + verdict.reasons[0];
    } else {
      var planText = {
        original: 'Audio asli video', extra: 'Audio tambahan',
        mix: 'Gabungan audio asli + tambahan', none: 'Tanpa audio'
      }[plan.plan];
      els.exportReason.textContent = '✅ Siap ekspor · Sumber suara: ' + planText +
        ' · Mode ' + (fitMode() === 'crop' ? 'penuh (crop)' : 'utuh') +
        ' · Ukuran stiker ' + Math.round(S.stickerScale * 100) + '%.' +
        (plan.plan === 'none' ? ' Voice note tidak tersedia karena tidak ada sumber suara.' : '');
    }
    els.exportInfo.textContent = Premium.isPremium()
      ? '⭐ Premium aktif — ekspor tanpa batas.'
      : 'Ekspor hari ini: ' + Premium.getExportCount() + ' / ' + Core.FREE_DAILY_LIMIT +
        ' (gratis). Besok kuotanya segar lagi!';
    var mixRadio = document.querySelector('input[name="audioMode"][value="mix"]');
    if (mixRadio) {
      // Simetris: aktifkan kembali begitu audio tambahan ada (mis. sesudah
      // undo / ganti media), nonaktifkan bila belum ada. Sebelumnya hanya
      // dinonaktifkan di sini dan pengaktifan bergantung setExtraAudio,
      // sehingga radio bisa tetap mati walau audio tambahan sudah ada.
      mixRadio.disabled = !S.extraBuffer;
      var mixCard = mixRadio.closest ? mixRadio.closest('.radio-card') : null;
      if (mixCard) mixCard.classList.toggle('is-disabled', !S.extraBuffer);
    }
    updateTrimLabel();
  }

  /* ---------------- Ekspor: Stiker WebP + Voice Note OGG ----------------
   * Stiker WhatsApp WAJIB format WebP 512x512 dan selalu TANPA suara.
   * "Audio sticker" versi WA = stiker WebP + voice note OGG Opus yang
   * dikirim berurutan oleh pengguna. Karena itu ekspor sekarang:
   *   - Foto  : stiker WebP statis via canvas (tanpa ffmpeg) + voice note
   *             dari audio tambahan (trim + volume) via ffmpeg.wasm.
   *   - Video : stiker bergerak WebP via ffmpeg.wasm (audio video TIDAK
   *             ikut — stiker memang senyap) + voice note sesuai rencana
   *             audio (asli / tambahan / gabungan) via ffmpeg.wasm.
   * Ekspor WebM lama (MediaRecorder) DIHAPUS TOTAL: file WebM ditolak
   * WhatsApp sebagai stiker ("format tidak mendukung").
   * ffmpeg dijalankan lewat jembatan window.StikerKuFF (ffmpeg-bridge.js)
   * yang dimuat malas dari CDN hanya saat ekspor pertama dimulai. Bila
   * ffmpeg gagal dimuat (offline dll.), pengguna mendapat pesan maskot
   * yang jelas dan UI tidak pernah tertinggal dalam keadaan memuat;
   * stiker foto .webp tetap bisa diunduh tanpa ffmpeg.
   * -------------------------------------------------------------------- */
  function setupExport() {
    els.btnExportSticker.addEventListener('click', function () {
      if (!beginExport()) return;
      if (S.mediaKind === 'photo') {
        makePhotoStickerBlob().then(function (blob) {
          downloadBlob(blob, 'stikerku-stiker.webp');
          onExportSuccess('Stiker WebP');
        }).catch(function () {
          UI.toast('error', 'Browser tidak mendukung pembuatan WebP. Coba Chrome di Android ya.');
        }).then(endExport, endExport);
      } else {
        UI.showLoading('Menyiapkan mesin ekspor…');
        makeVideoStickerBlob(ffProgress('Membuat stiker bergerak…')).then(function (res) {
          UI.hideLoading();
          downloadBlob(res.blob, 'stikerku-stiker-bergerak.webp');
          onExportSuccess('Stiker bergerak WebP ' + fmtBytes(res.blob.size) +
            (res.retried ? ' (dikompres ulang agar muat stiker WA)' : ''));
        }).catch(ffmpegFail).then(endExport, endExport);
      }
    });

    // Potong jadi beberapa stiker: tiap bagian <=10 dtk diunduh
    // BERURUTAN (stiker + voice note bagiannya bila ada suara).
    // Dihitung SATU ekspor harian, sama seperti Paket WA.
    if (els.btnExportSplit) els.btnExportSplit.addEventListener('click', function () {
      var parts = splitPartsNow();
      if (parts.length < 2) {
        UI.toast('error', 'Potong beberapa stiker hanya untuk video lebih dari 10 detik.');
        return;
      }
      if (!beginExport()) return;
      var plan = Core.resolveAudioPlan(buildCoreState());
      var withVoice = plan.plan !== 'none';
      var downloaded = 0;
      var chain = Promise.resolve();
      parts.forEach(function (part) {
        chain = chain.then(function () {
          UI.showLoading('Membuat bagian ' + part.index + ' dari ' + part.total + '…');
          return makeVideoStickerBlob(
            ffProgress('Membuat stiker bagian ' + part.index + '/' + part.total + '…'), part
          ).then(function (res) {
            downloadBlob(res.blob,
              'stikerku-bagian-' + part.index + '-dari-' + part.total + '.webp');
            downloaded++;
            if (!withVoice) return null;
            return makeVoiceNoteBlob(
              ffProgress('Membuat suara bagian ' + part.index + '/' + part.total + '…'), part
            ).then(function (vblob) {
              downloadBlob(vblob,
                'stikerku-suara-bagian-' + part.index + '-dari-' + part.total + '.ogg');
            });
          }).then(function () {
            // Jeda kecil antar-unduhan agar browser tidak memblokir
            // unduhan beruntun.
            return new Promise(function (r) { setTimeout(r, 700); });
          });
        });
      });
      chain.then(function () {
        UI.hideLoading();
        onExportSuccess(parts.length + ' stiker berurutan' +
          (withVoice ? ' + suara tiap bagian' : ''));
      }).catch(function () {
        UI.hideLoading();
        if (downloaded > 0) {
          onExportSuccess(downloaded + ' dari ' + parts.length +
            ' bagian stiker (sisanya gagal dibuat)');
        }
        ffmpegFail();
      }).then(endExport, endExport);
    });

    els.btnExportVoice.addEventListener('click', function () {
      if (!beginExport()) return;
      var plan = Core.resolveAudioPlan(buildCoreState());
      if (plan.plan === 'none') {
        UI.toast('error', 'Tidak ada sumber suara untuk dijadikan voice note.');
        endExport();
        return;
      }
      UI.showLoading('Menyiapkan mesin ekspor…');
      makeVoiceNoteBlob(ffProgress('Membuat voice note…')).then(function (blob) {
        UI.hideLoading();
        downloadBlob(blob, 'stikerku-voice-note.ogg');
        onExportSuccess('Voice note OGG');
      }).catch(ffmpegFail).then(endExport, endExport);
    });

    els.btnExportPackage.addEventListener('click', function () {
      if (!beginExport()) return;
      var plan = Core.resolveAudioPlan(buildCoreState());
      var withVoice = plan.plan !== 'none';
      var stickerDownloaded = false;
      UI.showLoading('Menyiapkan paket…');
      var stickerPromise = S.mediaKind === 'photo'
        ? makePhotoStickerBlob()
        : makeVideoStickerBlob(ffProgress('Membuat stiker bergerak…'));
      stickerPromise.then(function (res) {
        var blob = res && res.blob ? res.blob : res;
        downloadBlob(blob, S.mediaKind === 'photo'
          ? 'stikerku-stiker.webp' : 'stikerku-stiker-bergerak.webp');
        stickerDownloaded = true;
        if (!withVoice) {
          UI.hideLoading();
          onExportSuccess('Paket WA (stiker saja — tidak ada sumber suara)');
          return;
        }
        UI.setLoadingText('Membuat voice note… 0%');
        return makeVoiceNoteBlob(ffProgress('Membuat voice note…')).then(function (vblob) {
          downloadBlob(vblob, 'stikerku-voice-note.ogg');
          UI.hideLoading();
          // Paket dihitung SATU ekspor, sama seperti ekspor tunggal.
          onExportSuccess('Paket WA (stiker + voice note)');
        });
      }).catch(function (err) {
        if (err && err.message === 'webp-unsupported' && !stickerDownloaded) {
          UI.hideLoading();
          UI.toast('error', 'Browser tidak mendukung pembuatan WebP. Coba Chrome di Android ya.');
          return;
        }
        // Stiker SUDAH terunduh walau voice note gagal: kuota tetap
        // dihitung satu ekspor (tidak bisa diulang gratis berkali-kali).
        if (stickerDownloaded) {
          onExportSuccess('Paket WA (stiker terunduh — voice note gagal dibuat)');
        }
        ffmpegFail();
      }).then(endExport, endExport);
    });

    els.btnExportVideo.addEventListener('click', function () {
      if (!beginExport()) return;
      UI.showLoading('Menyiapkan mesin ekspor…');
      makeMergedVideoBlob(ffProgress('Membuat video MP4…')).then(function (blob) {
        UI.hideLoading();
        downloadBlob(blob, mediaBaseName() + '-video.mp4');
        onExportSuccess('Video MP4 ' + fmtBytes(blob.size));
      }).catch(ffmpegFail).then(endExport, endExport);
    });

    // Bagikan langsung (Web Share API dengan file): stiker + voice note
    // dikirim sebagai dua lampiran yang datang bersamaan di chat tujuan.
    // Tombol ini sudah disembunyikan di init() bila browser tidak
    // mendukung share file, jadi handler tidak perlu cek dukungan lagi.
    els.btnShareWa.addEventListener('click', function () {
      if (!beginExport()) return;
      var plan = Core.resolveAudioPlan(buildCoreState());
      var withVoice = plan.plan !== 'none';
      UI.showLoading('Menyiapkan berkas untuk dibagikan…');
      var stickerPromise = S.mediaKind === 'photo'
        ? makePhotoStickerBlob()
        : makeVideoStickerBlob(ffProgress('Membuat stiker bergerak…'));
      stickerPromise.then(function (res) {
        var blob = res && res.blob ? res.blob : res;
        var files = [new File([blob], 'sticker.webp', { type: 'image/webp' })];
        if (!withVoice) return files;
        UI.setLoadingText('Membuat voice note… 0%');
        return makeVoiceNoteBlob(ffProgress('Membuat voice note…')).then(function (vblob) {
          files.push(new File([vblob], 'voice-note.ogg', { type: 'audio/ogg' }));
          return files;
        });
      }).then(function (files) {
        UI.hideLoading();
        return Promise.resolve(navigator.share({ files: files }));
      }).then(function () {
        // Hanya share yang benar-benar selesai (bukan dibatalkan
        // pengguna) yang dihitung sebagai satu ekspor harian.
        onExportSuccess('Bagikan ke WhatsApp');
      }).catch(function (err) {
        UI.hideLoading();
        if (err && err.name === 'AbortError') return; // dibatalkan pengguna — diam saja
        if (err && err.message === 'webp-unsupported') {
          UI.toast('error', 'Browser tidak mendukung pembuatan WebP. Coba Chrome di Android ya.');
          return;
        }
        if (err && (err.message === 'ffmpeg-load-failed' || err.message === 'ffmpeg-exec-failed' ||
                    err.message === 'no-audio-source')) {
          ffmpegFail();
          return;
        }
        UI.toast('error', 'Menu bagikan tidak bisa dibuka di browser ini. Pakai tombol unduh ya.');
      }).then(endExport, endExport);
    });
  }

  function guardExport() {
    if (exportBusy) return false; // proses berjalan: klik paralel ditolak
    var verdict = Core.canExport(buildCoreState());
    if (!verdict.ok) { UI.toast('error', verdict.reasons[0]); return false; }
    return true;
  }
  // Kunci proses ekspor: semua tombol ekspor nonaktif selama berjalan,
  // sehingga klik paralel tidak bisa melewati kuota harian.
  function beginExport() {
    if (!guardExport()) return false;
    exportBusy = true;
    refreshExportState();
    return true;
  }
  function endExport() {
    exportBusy = false;
    // Lepas loader otomatis walau tombol berakhir nonaktif (kuota habis).
    if (UI.clearButtonLoaders) UI.clearButtonLoaders();
    refreshExportState();
  }

  // Callback progres ffmpeg (0..1) -> teks overlay loading bermaskot.
  function ffProgress(label) {
    return function (p) {
      var pct = Math.max(0, Math.min(99, Math.round((p || 0) * 100)));
      if (UI.setLoadingProgress) UI.setLoadingProgress(pct);
      UI.setLoadingText(label + ' ' + pct + '%');
    };
  }

  // Kegagalan ffmpeg tidak boleh membuat UI macet: tutup overlay, beri
  // pesan maskot yang jelas, dan ingatkan jalur yang tetap bisa dipakai.
  function ffmpegFail() {
    UI.hideLoading();
    UI.toast('error', 'Mesin ekspor (ffmpeg) gagal dimuat atau gagal memproses. ' +
      'Periksa koneksi internet kamu, lalu coba lagi. Khusus foto, tombol ' +
      '"Unduh Stiker (.webp)" tetap bisa dipakai tanpa ffmpeg.');
  }

  function extOfFile(file, fallback) {
    var name = (file && file.name) || '';
    var m = /\.([a-zA-Z0-9]+)$/.exec(name);
    if (m) return '.' + m[1].toLowerCase();
    var type = (file && file.type) || '';
    if (type.indexOf('mp4') >= 0) return '.mp4';
    if (type.indexOf('ogg') >= 0) return '.ogg';
    return fallback;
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
    // utuh = contain (sisi transparan), crop = cover (penuh, tepi terpotong)
    var base = fitMode() === 'crop'
      ? Math.max(size / img.naturalWidth, size / img.naturalHeight)
      : Math.min(size / img.naturalWidth, size / img.naturalHeight);
    var scale = base * S.stickerScale;
    var w = img.naturalWidth * scale;
    var h = img.naturalHeight * scale;
    ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
  }

  // Metadata paket stiker ala bot WA: nama paket + penerbit disuntikkan
  // ke chunk EXIF WebP (lihat Core.injectStickerExif) supaya tampil saat
  // stiker disimpan pengguna di WhatsApp. Kegagalan suntik tidak boleh
  // menggagalkan ekspor — kembalikan blob asli apa adanya.
  var STICKER_PACK = { packId: 'id.stikerku.web', packName: 'StikerKu.ID', publisher: 'Kholil S.Kom' };
  function withStickerExif(blob) {
    if (!blob || typeof blob.arrayBuffer !== 'function') return Promise.resolve(blob);
    return blob.arrayBuffer().then(function (buf) {
      var out = Core.injectStickerExif(new Uint8Array(buf), STICKER_PACK);
      return new Blob([out], { type: 'image/webp' });
    }).catch(function () { return blob; });
  }

  // Stiker foto statis 512x512 — murni canvas, TIDAK butuh ffmpeg.
  // Kualitas WebP 0.82 mengikuti resep stiker foto bot; metadata paket
  // (EXIF) disuntikkan sebelum blob dikembalikan.
  function makePhotoStickerBlob() {
    return new Promise(function (resolve, reject) {
      var img = els.previewImg;
      var canvas = document.createElement('canvas');
      canvas.width = 512; canvas.height = 512;
      drawPhotoContain(canvas.getContext('2d'), img, 512);
      if (!canvas.toBlob) { reject(new Error('webp-unsupported')); return; }
      canvas.toBlob(function (blob) {
        if (blob) resolve(blob);
        else reject(new Error('webp-unsupported'));
      }, 'image/webp', 0.82);
    }).then(withStickerExif);
  }

  // Stiker bergerak HQ dari video via ffmpeg.wasm: frame WebP still
  // (libwebp) di-mux jadi animasi oleh Core.muxAnimatedWebP — BUKAN
  // libwebp_anim, yang terbukti menghasilkan blok hitam rusak dan
  // memaksa tangga lama jatuh ke kualitas rendah (q35). Kualitas
  // diutamakan (24 fps q62, selaras profil HQ panel/bot): loop
  // dipendekkan lewat prefix frame yang muat 880 KB sebelum kualitas
  // turun ke 55/45 (hanya bila loop < 2 dtk, dan hanya diterima bila
  // loopnya >= 1,25x lebih panjang). Klip panjang di-sampel 1 detik
  // dulu agar encode tidak jauh melebihi detik yang akan dipakai.
  // Metadata paket (EXIF) disuntikkan ke blob final.
  // Mengembalikan { blob, retried } — retried=true bila kualitas
  // diturunkan atau loop dipotong dari durasi klip (maks 10 dtk).
  // part (opsional, potong beberapa stiker): {start, end, duration}
  // jendela detik bagian ini; tanpa part = dari awal, maks 10 dtk.
  function makeVideoStickerBlob(onProgress, part) {
    var FF = window.StikerKuFF;
    if (!FF || !FF.execFrames) return Promise.reject(new Error('ffmpeg-load-failed'));
    var inName = 'input-video' + extOfFile(S.mediaFile, '.mp4');
    var dur = els.previewVideo.duration;
    if (!isFinite(dur) || dur <= 0) dur = Core.STICKER_MAX_DURATION;
    var startSec = part && part.start > 0 ? part.start : 0;
    if (part && part.duration > 0) dur = part.duration;
    var effDur = Math.min(dur, Core.STICKER_MAX_DURATION);
    // Ruang untuk chunk EXIF metadata paket (~120 B) di dalam batas.
    var budget = Core.STICKER_MAX_BYTES - 256;

    function encodeAt(qualityIndex, sampleRate, encodeSecOverride) {
      var plan = Core.planStickerEncode({
        sampleBytesPerSec: sampleRate, durationSec: dur, qualityIndex: qualityIndex
      });
      var encodeSec = encodeSecOverride || plan.encodeSec;
      var args = Core.buildStickerFrameArgs({
        input: inName, outputPattern: 'frame%03d.webp',
        encodeSec: encodeSec, fps: plan.fps, quality: plan.quality,
        scale: S.stickerScale, fit: fitMode(), startSec: startSec
      });
      return FF.execFrames({
        inputs: [{ name: inName, file: S.mediaFile }],
        args: args, framePattern: 'frame%03d.webp', maxFrames: 260,
        timeout: 300000, onProgress: onProgress
      }).then(function (frames) {
        var mux = Core.muxAnimatedWebP(frames, { fps: plan.fps, maxBytes: budget });
        if (!mux) throw new Error('ffmpeg-exec-failed');
        var res = {
          bytes: mux.bytes, totalBytes: mux.bytes.length,
          framesUsed: mux.frameCount, totalFrames: mux.totalFrames,
          loopSec: mux.durationMs / 1000, encodeSec: encodeSec,
          effDur: effDur, qualityIndex: qualityIndex,
          fps: plan.fps, quality: plan.quality
        };
        var extendSec = encodeSecOverride ? 0 : Core.stickerExtendEncodeSec(res);
        if (extendSec) return encodeAt(qualityIndex, sampleRate, extendSec);
        return res;
      });
    }

    function tryQuality(qualityIndex, sampleRate, best) {
      return encodeAt(qualityIndex, sampleRate, 0).then(function (res) {
        if (Core.stickerQualityFallback(res)) {
          return tryQuality(qualityIndex + 1, sampleRate, res);
        }
        return res;
      });
    }

    function finish(res) {
      // Validasi encoder profesional: canvas 512, frame, batas saluran
      // 880 KB; batas resmi paket 500 KB/10 dtk hanya ditandai.
      var validation = Core.validateStickerWebP(res.bytes);
      var blob = new Blob([res.bytes], { type: 'image/webp' });
      return withStickerExif(blob).then(function (finalBlob) {
        return {
          blob: finalBlob,
          validation: validation,
          retried: res.qualityIndex > 0 || res.loopSec < effDur - 0.05
        };
      });
    }

    if (effDur > 3) {
      var sampleArgs = Core.buildStickerFrameArgs({
        input: inName, outputPattern: 'frame%03d.webp',
        encodeSec: 1, fps: 24, quality: Core.STICKER_QUALITIES[0].quality,
        scale: S.stickerScale, fit: fitMode(),
        startSec: startSec + Math.min(2, effDur - 1)
      });
      return FF.execFrames({
        inputs: [{ name: inName, file: S.mediaFile }],
        args: sampleArgs, framePattern: 'frame%03d.webp', maxFrames: 30,
        timeout: 120000, onProgress: onProgress
      }).then(function (frames) {
        return frames.reduce(function (a, f) { return a + f.length; }, 0);
      }, function () { return 0; }) // sampel gagal -> encode penuh
        .then(function (rate) { return tryQuality(Core.pickStickerQualityIndex(rate, dur), rate, null); })
        .then(finish);
    }
    return tryQuality(0, 0, null).then(finish);
  }

  // Voice note OGG Opus dari rencana audio saat ini (foto: audio tambahan;
  // video: asli/tambahan/gabungan sesuai resolveAudioPlan).
  function makeVoiceNoteBlob(onProgress, part) {
    var FF = window.StikerKuFF;
    if (!FF) return Promise.reject(new Error('ffmpeg-load-failed'));
    var plan = Core.resolveAudioPlan(buildCoreState());
    if (plan.plan === 'none') return Promise.reject(new Error('no-audio-source'));
    var inputs = [];
    var videoName = null;
    var extraName = null;
    if (S.mediaKind === 'video') {
      videoName = 'input-video' + extOfFile(S.mediaFile, '.mp4');
      inputs.push({ name: videoName, file: S.mediaFile });
    }
    if ((plan.plan === 'extra' || plan.plan === 'mix') && S.extraFile) {
      extraName = 'input-audio' + extOfFile(S.extraFile, '.webm');
      inputs.push({ name: extraName, file: S.extraFile });
    }
    var args = Core.buildVoiceNoteArgs({
      plan: plan.plan,
      videoInput: videoName,
      extraInput: extraName,
      output: 'voice-note.ogg',
      gains: plan.gains,
      trimStart: S.trimStart,
      trimEnd: S.extraBuffer ? S.trimEnd : 0,
      windowStart: part ? part.start : 0,
      windowEnd: part ? part.end : 0,
      durationCapSec: Core.STICKER_MAX_DURATION
    });
    if (!args) return Promise.reject(new Error('no-audio-source'));
    return FF.exec({
      inputs: inputs, args: args, outputName: 'voice-note.ogg',
      mime: 'audio/ogg', timeout: 180000, onProgress: onProgress
    });
  }

  // Video MP4 menyatu: gambar/video + suara pilihan digabung menjadi SATU
  // file MP4 (H.264 + AAC) lewat ffmpeg.wasm. Bisa diputar bersuara di
  // mana saja, tetapi ini video biasa — BUKAN stiker WhatsApp.
  function makeMergedVideoBlob(onProgress) {
    var FF = window.StikerKuFF;
    if (!FF) return Promise.reject(new Error('ffmpeg-load-failed'));
    var plan = Core.resolveAudioPlan(buildCoreState());
    var inputs = [];
    var photoName = null;
    var videoName = null;
    var extraName = null;
    if (S.mediaKind === 'photo') {
      photoName = 'input-photo' + extOfFile(S.mediaFile, '.png');
      inputs.push({ name: photoName, file: S.mediaFile });
    } else {
      videoName = 'input-video' + extOfFile(S.mediaFile, '.mp4');
      inputs.push({ name: videoName, file: S.mediaFile });
    }
    if (S.extraFile && (S.mediaKind === 'photo' || plan.plan === 'extra' || plan.plan === 'mix')) {
      extraName = 'input-audio' + extOfFile(S.extraFile, '.webm');
      inputs.push({ name: extraName, file: S.extraFile });
    }
    var dur = S.mediaKind === 'video'
      ? els.previewVideo.duration
      : (S.extraBuffer ? S.extraBuffer.duration : 0);
    var args = Core.buildVideoArgs({
      kind: S.mediaKind,
      plan: plan.plan,
      photoInput: photoName,
      videoInput: videoName,
      extraInput: extraName,
      output: 'video.mp4',
      gains: plan.gains,
      trimStart: S.trimStart,
      trimEnd: S.extraBuffer ? S.trimEnd : 0,
      durationSec: dur, scale: S.stickerScale, fit: fitMode()
    });
    if (!args) return Promise.reject(new Error('no-audio-source'));
    return FF.exec({
      inputs: inputs, args: args, outputName: 'video.mp4',
      mime: 'video/mp4', timeout: 300000, onProgress: onProgress
    });
  }

  // Nama dasar file media pengguna (tanpa ekstensi) untuk nama unduhan.
  function mediaBaseName() {
    var n = (S.mediaFile && S.mediaFile.name) || '';
    n = n.replace(/\.[^.]+$/, '').replace(/[^\w\- ]+/g, '').trim();
    return n || 'stikerku';
  }

  /* ---------------- Reset ---------------- */
  function resetMediaOnly() {
    stopPreview();
    if (exportTimer) { clearTimeout(exportTimer); exportTimer = null; }
    if (S.mediaUrl) { URL.revokeObjectURL(S.mediaUrl); S.mediaUrl = null; }
    S.mediaKind = null; S.mediaFile = null; S.mediaDuration = 0; S.videoHasAudio = null;
    try { els.previewVideo.pause(); } catch (e) { /* abaikan */ }
    els.previewVideo.removeAttribute('src');
    els.previewVideo.load && els.previewVideo.load();
  }
  function resetAll() {
    stopRecordingHard();
    resetMediaOnly();
    S.extraBuffer = null; S.extraFile = null; S.extraSource = null; S.extraName = '';
    S.stickerScale = 1;
    applyStickerScale();
    if (els.edFit) els.edFit.value = 'utuh';
    if (els.edSplit) els.edSplit.checked = false;
    applyFitPreview();
    historyPast = []; historyFuture = [];
    els.audioEditor.hidden = true;
    els.studioMain.hidden = true;
    els.guideBubble.hidden = true;
    els.dropzone.hidden = false;
    els.emptyState.hidden = false;
    els.previewImg.hidden = true;
    els.previewVideo.hidden = true;
    updateUndoButtons();
    notifyMediaChanged();
    refreshExportState();
  }
})();
