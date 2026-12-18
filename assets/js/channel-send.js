/* ============================================================================
 * channel-send.js — Tombol "BUAT & KIRIM KE SALURAN" (TAHAP 3, STAGING)
 * ----------------------------------------------------------------------------
 * Mengirim media mentah + audio mentah + settings ke API
 * (POST /api/channel-jobs), lalu memantau status pekerjaan
 * (GET /api/channel-jobs/:id) sampai published/failed.
 *
 * State studio dibaca dari window.StikerKuStudioState bila studio.js
 * mengeksposnya; bila tidak, jatuh ke elemen DOM (input berkas + slider),
 * sehingga berkas ini tetap berfungsi sebagai tambahan murni (additive).
 * Logika ekspor lokal yang lama TIDAK disentuh sama sekali.
 * ========================================================================== */
(function () {
  'use strict';

  var API_BASE = 'https://stikerku.pages.dev';
  var POLL_MS = 2000;
  var POLL_MAX_MS = 3 * 60 * 1000;
  var UPLOAD_TIMEOUT_MS = 5 * 60 * 1000;
  var POLL_FETCH_TIMEOUT_MS = 15000;

  // Idempotency-Key stabil untuk ISI yang sama: retry/unggah ulang isi
  // yang sama memakai kunci yang sama (server menolak duplikat), isi
  // yang berubah mendapat kunci baru. Tanda tangan dihitung dari berkas
  // ASLI + pengaturan di onSend (sebelum media disiapkan/dikecilkan di
  // perangkat, yang menghasilkan File baru tiap percobaan).
  var lastIdemSig = null;
  var lastIdemKey = null;
  var currentIdemKey = null;
  function fileSig(f) {
    return f ? [f.name || '', f.size || 0, f.lastModified || 0, f.type || ''].join(':') : '';
  }
  function idempotencyKeyFor(sig) {
    if (sig && sig === lastIdemSig && lastIdemKey) return lastIdemKey;
    lastIdemSig = sig;
    lastIdemKey = window.StikerApi ? window.StikerApi.idempotencyKey()
      : 'idem-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12);
    return lastIdemKey;
  }
  // fetch dengan batas waktu per permintaan (polling tidak menggantung).
  function fetchWithTimeout(url, ms) {
    if (window.AbortController) {
      var ctrl = new AbortController();
      var timer = setTimeout(function () { try { ctrl.abort(); } catch (e) { /* abaikan */ } }, ms);
      return fetch(url, { signal: ctrl.signal }).then(function (r) {
        clearTimeout(timer); return r;
      }, function (err) { clearTimeout(timer); throw err; });
    }
    return Promise.race([
      fetch(url),
      new Promise(function (_res, rej) {
        setTimeout(function () { rej(new Error('timeout')); }, ms);
      })
    ]);
  }

  function $(id) { return document.getElementById(id); }

  function collectState() {
    var ext = window.StikerKuStudioState;
    if (ext && ext.mediaFile) {
      return {
        mediaFile: ext.mediaFile,
        extraFile: ext.extraFile || null,
        mediaKind: ext.mediaKind || null,
        videoHasAudio: (ext.videoHasAudio === null || typeof ext.videoHasAudio === 'undefined') ? null : !!ext.videoHasAudio,
        audioMode: ext.audioMode || 'original',
        originalVolume: typeof ext.originalVolume === 'number' ? ext.originalVolume : 1,
        extraVolume: typeof ext.extraVolume === 'number' ? ext.extraVolume : 1,
        hasExtraAudio: !!ext.extraFile,
        trimStart: ext.trimStart || 0,
        trimEnd: ext.trimEnd || 0,
        duration: ext.mediaDuration || ext.extraDuration || 0,
        stickerScale: (typeof ext.stickerScale === 'number') ? ext.stickerScale : 1,
      };
    }
    // Cadangan DOM: input berkas + radio mode + slider.
    var mediaInput = $('mediaInput');
    var audioInput = $('audioUploadInput');
    var modeEl = document.querySelector('input[name="audioMode"]:checked');
    var mediaFile = mediaInput && mediaInput.files && mediaInput.files[0];
    var extraFile = audioInput && audioInput.files && audioInput.files[0];
    var kind = null;
    if (mediaFile) kind = /^video\//.test(mediaFile.type) ? 'video' : 'photo';
    return {
      mediaFile: mediaFile || null,
      extraFile: extraFile || null,
      mediaKind: kind,
      videoHasAudio: true,
      audioMode: modeEl ? modeEl.value : 'original',
      originalVolume: parseFloat(($('volOriginal') || {}).value || '1'),
      extraVolume: parseFloat(($('volExtra') || {}).value || '1'),
      hasExtraAudio: !!extraFile,
      trimStart: parseFloat(($('trimStart') || {}).value || '0'),
      trimEnd: parseFloat(($('trimEnd') || {}).value || '0'),
      duration: 0,
      stickerScale: parseFloat(($('stickerScale') || {}).value || '100') / 100,
    };
  }


  var BTN_IDLE = '📣 Buat & Kirim ke Saluran WA';
  var CHANNEL_URL = 'https://whatsapp.com/channel/0029VbEXd3HIyPtKRtCuNe3U';

  /* Persentase keseluruhan tombol saluran. Tahap terukur (ffmpeg di
   * perangkat, unggahan XHR) dipetakan ke rentangnya; tahap tak terukur
   * (antre/proses/terbit di server) diestimasi halus menuju plafon
   * tahapnya. Angka tidak pernah mundur dan tidak menyentuh 100
   * sebelum stiker benar-benar terbit. */
  var chPct = 0, chCap = 20, chTimer = null, chMeasuredAt = 0;
  function renderChPct() {
    var el = document.querySelector('#btnSendChannel .loader-percent');
    if (el) el.textContent = Math.round(chPct) + '%';
  }
  function chSet(pct) {
    chMeasuredAt = Date.now();
    chPct = Math.max(chPct, Math.min(99, pct));
    renderChPct();
  }
  function chReal(frac, from, to) {
    if (typeof frac !== 'number' || !isFinite(frac)) return;
    chSet(from + Math.max(0, Math.min(1, frac)) * (to - from));
  }
  function chPhase(cap) { chCap = cap; }
  function chStart() {
    chPct = 0; chCap = 20; chMeasuredAt = 0;
    if (chTimer) clearInterval(chTimer);
    chTimer = setInterval(function () {
      if (Date.now() - chMeasuredAt > 900 && chPct < chCap) {
        chPct += Math.max(0.12, (chCap - chPct) * 0.03);
        if (chPct > chCap) chPct = chCap;
        renderChPct();
      }
    }, 150);
  }
  function chStop(done) {
    if (chTimer) { clearInterval(chTimer); chTimer = null; }
    if (done) { chPct = 100; renderChPct(); }
  }

  function setBtnState(btn, state, link) {
    if (!btn) return;
    btn.dataset.state = state;
    if (state === 'busy') {
      btn.disabled = true;
      btn.innerHTML = '<span class="loader-infinity" role="status" aria-label="Memproses"></span>' +
        '<span class="loader-percent">0%</span>Sedang dibuat &amp; dikirim…';
      chStart();
    } else if (state === 'done') {
      chStop(true);
      btn.disabled = false;
      btn.dataset.link = link || CHANNEL_URL;
      btn.textContent = '📣 Buka Saluran WhatsApp';
    } else {
      chStop(false);
      btn.disabled = false;
      btn.textContent = BTN_IDLE;
    }
  }

  function setStatus(text, kind) {
    var box = $('channelJobStatus');
    if (!box) return;
    box.hidden = !text;
    box.className = 'ch-job-status' + (kind ? ' is-' + kind : '');
    box.textContent = text || '';
  }

  function setProgress(pct) {
    var bar = $('channelJobProgress');
    if (!bar) return;
    bar.hidden = !(pct >= 0);
    if (pct >= 0) bar.firstElementChild.style.width = Math.round(pct * 100) + '%';
  }

  function upload(state, plan, editsOverride) {
    return new Promise(function (resolve, reject) {
      var settings = {
        kind: state.mediaKind,
        plan: plan.plan,
        trimStart: state.trimStart,
        trimEnd: state.trimEnd,
        gainOriginal: plan.gains.original,
        gainExtra: plan.gains.extra,
        duration: state.duration || undefined,
      };
      // Fitur edit (Tahap 3.5): hanya disertakan bila ada edit non-bawaan;
      // server memvalidasi ulang secara ketat sebelum membuat job.
      var ed = readEdits();
      if (editsOverride) settings.edits = editsOverride;
      else if (ed.value) settings.edits = ed.value;
      // Ukuran stiker > 100%: pakai zoom canvas server (1–3) agar hasil
      // saluran sama dengan pratinjau/ekspor lokal. Skala < 100% sudah
      // diterapkan ke berkas media di perangkat (prepareScaleMedia).
      var scale = state.stickerScale || 1;
      if (scale > 1) {
        if (!settings.edits) {
          settings.edits = {
            videoTrim: { start: 0, end: 0 },
            canvas: { zoom: scale, offsetX: 0, offsetY: 0 },
            textOverlay: null, emojiOverlay: null, speed: 1,
            audioFade: { fadeIn: 0, fadeOut: 0 },
            transform: { rotate: 0, flipH: false, flipV: false }
          };
        } else if (!settings.edits.canvas || settings.edits.canvas.zoom === 1) {
          settings.edits = Object.assign({}, settings.edits, {
            canvas: Object.assign({}, settings.edits.canvas, { zoom: scale })
          });
        }
      }
      // Prioritas Premium: bila perangkat ini Premium dan kodenya
      // tersimpan (disimpan halaman Premium saat aktivasi), sertakan
      // kodenya — SERVER yang memvalidasi, klien tidak dipercaya.
      try {
        if (window.localStorage.getItem('stikerku_premium') === '1') {
          var pc = window.localStorage.getItem('stikerku_premium_code');
          if (pc) settings.premiumCode = pc;
        }
        if (window.StikerApi) { var pf2 = window.StikerApi.premiumFields(); if (pf2.premiumToken) settings.premiumToken = pf2.premiumToken; }
      } catch (e) { /* abaikan */ }
      var fd = new FormData();
      fd.append('settings', JSON.stringify(settings));
      fd.append('media', state.mediaFile, state.mediaFile.name || 'media');
      if (state.extraFile && plan.plan !== 'original') {
        fd.append('audio', state.extraFile, state.extraFile.name || 'audio');
      }
      var xhr = new XMLHttpRequest();
      xhr.open('POST', API_BASE.replace(/\/+$/, '') + '/api/channel-jobs');
      try { xhr.setRequestHeader('Idempotency-Key', currentIdemKey || idempotencyKeyFor(fileSig(state.mediaFile) + '|' + fileSig(state.extraFile) + '|' + JSON.stringify(settings))); } catch (e) { /* abaikan */ }
      var lastPct = -1;
      xhr.upload.onprogress = function (e) {
        if (e.lengthComputable) {
          var frac = e.loaded / e.total;
          setProgress(frac);
          chReal(frac, 30, 65);
          var pct = Math.round(frac * 100);
          if (pct !== lastPct) {
            lastPct = pct;
            setStatus(pct >= 100 ? '⬆️ Terkirim 100% — menunggu jawaban server…' : '⬆️ Mengunggah media… ' + pct + '%', 'busy');
          }
        }
      };
      xhr.onload = function () {
        setProgress(-1);
        var data = null;
        try { data = JSON.parse(xhr.responseText || '{}'); } catch (e) { /* abaikan */ }
        if (xhr.status === 202 && data && data.jobId) resolve(data.jobId);
        else reject(new Error(window.StikerApi ? window.StikerApi.friendlyError(data && data.error, 'Server menjawab ' + xhr.status) : ((data && data.error) || ('Server menjawab ' + xhr.status))));
      };
      xhr.onerror = function () { setProgress(-1); reject(new Error('Gagal terhubung ke server. Periksa koneksimu ya.')); };
      xhr.timeout = UPLOAD_TIMEOUT_MS;
      xhr.ontimeout = function () {
        setProgress(-1);
        reject(new Error('Unggahan terlalu lama dan dihentikan. Periksa koneksimu, lalu coba lagi ya — isi yang sama tidak akan terkirim dobel.'));
      };
      xhr.onabort = function () { setProgress(-1); reject(new Error('Unggahan dibatalkan. Coba lagi ya.')); };
      xhr.send(fd);
    });
  }

  function poll(jobId, startedAt) {
    return fetchWithTimeout(API_BASE.replace(/\/+$/, '') + '/api/channel-jobs/' + jobId, POLL_FETCH_TIMEOUT_MS)
      .then(function (r) { return r.json(); })
      .then(function (data) {
        if (!data || !data.ok) {
          var e1 = new Error(window.StikerApi ? window.StikerApi.friendlyError(data && data.error, 'Status tidak terbaca.') : ((data && data.error) || 'Status tidak terbaca.'));
          e1.isFinal = true; throw e1;
        }
        if (data.state === 'published') return data;
        if (data.state === 'failed' || data.state === 'expired') {
          var e2 = new Error(window.StikerApi ? window.StikerApi.friendlyError(data.error, 'Pekerjaan gagal diproses.') : (data.error || 'Pekerjaan gagal diproses.'));
          e2.isFinal = true; throw e2;
        }
        var label = {
          queued: data.priority ? '⭐ Antrean prioritas Premium — stikermu didahulukan…' : '⏳ Stikermu masuk antrean…',
          processing: '🛠️ Stikermu sedang dibuat…',
          relaying: '📣 Stikermu sedang diterbitkan ke saluran…',
        }[data.state] || '⏳ Memproses…';
        chPhase({ queued: 78, processing: 90, relaying: 96 }[data.state] || 85);
        setStatus(label, 'busy');
        if (Date.now() - startedAt > POLL_MAX_MS) {
          throw new Error('Prosesnya kelamaan. Coba lagi nanti ya.');
        }
        return new Promise(function (res) { setTimeout(res, POLL_MS); })
          .then(function () { return poll(jobId, startedAt); });
      })
      .catch(function (err) {
        // Timeout/jaringan sesaat pada satu permintaan polling bukan
        // kegagalan pekerjaan: ulangi sampai batas total tercapai.
        if (err && err.isFinal) throw err;
        if (Date.now() - startedAt > POLL_MAX_MS) {
          throw new Error('Prosesnya kelamaan. Coba lagi nanti ya.');
        }
        return new Promise(function (res) { setTimeout(res, POLL_MS); })
          .then(function () { return poll(jobId, startedAt); });
      });
  }

  /* Ukuran stiker < 100% untuk jalur saluran: server hanya mendukung
   * zoom canvas 1–3 (perbesar), jadi perkecil diterapkan DI PERANGKAT
   * sebelum unggah — foto digambar ulang di canvas 512x512 transparan,
   * video di-encode ulang 512x512 dengan isi diperkecil (audio utuh).
   * Hasilnya berkas yang isinya sudah kecil di tengah; server lalu
   * memprosesnya seperti biasa. Skala >= 1: berkas asli (zoom server). */
  function prepareScaleMedia(state) {
    var scale = state.stickerScale || 1;
    if (scale >= 1 || !state.mediaFile) return Promise.resolve(state.mediaFile);
    if (state.mediaKind === 'photo') {
      return new Promise(function (resolve, reject) {
        var url = URL.createObjectURL(state.mediaFile);
        var img = new Image();
        img.onload = function () {
          var canvas = document.createElement('canvas');
          canvas.width = 512; canvas.height = 512;
          var ctx = canvas.getContext('2d');
          var k = Math.min(512 / img.naturalWidth, 512 / img.naturalHeight) * scale;
          var w = img.naturalWidth * k, h = img.naturalHeight * k;
          ctx.drawImage(img, (512 - w) / 2, (512 - h) / 2, w, h);
          URL.revokeObjectURL(url);
          if (!canvas.toBlob) { reject(new Error('Browser tidak mendukung pengecilan foto. Pakai ukuran 100% ya.')); return; }
          canvas.toBlob(function (blob) {
            if (blob) resolve(new File([blob], 'foto-kecil.png', { type: 'image/png' }));
            else reject(new Error('Pengecilan foto gagal. Coba lagi ya.'));
          }, 'image/png');
        };
        img.onerror = function () {
          URL.revokeObjectURL(url);
          reject(new Error('Foto tidak dapat dibaca untuk diperkecil.'));
        };
        img.src = url;
      });
    }
    if (!window.StikerKuFF || !window.StikerKuFF.exec || !window.StikerCore || !window.StikerCore.frameFilter) {
      return Promise.reject(new Error('Mesin pengecil video belum siap. Muat ulang halaman lalu coba lagi ya.'));
    }
    var inName = 'scale-in' + extOf(state.mediaFile, '.mp4');
    setStatus('🔍 Memperkecil isi video dulu…', 'busy');
    return window.StikerKuFF.exec({
      inputs: [{ name: inName, file: state.mediaFile }],
      args: ['-i', inName, '-vf', window.StikerCore.frameFilter(scale) + ',format=yuv420p',
        '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '26',
        '-c:a', 'aac', '-b:a', '96k', '-y', 'scale-out.mp4'],
      outputName: 'scale-out.mp4',
      mime: 'video/mp4',
      timeout: 420000,
      onProgress: function (p) {
        chReal(p || 0, 0, 28);
        setStatus('🔍 Memperkecil isi video dulu… ' + Math.round((p || 0) * 100) + '%', 'busy');
      }
    }).then(function (blob) {
      if (!blob || !blob.size) throw new Error('Pengecilan video gagal. Coba lagi ya.');
      return new File([blob], 'video-kecil-isi.mp4', { type: 'video/mp4' });
    });
  }

  /* Kecilkan video besar DI PERANGKAT pengguna sebelum diunggah.
   * Kenapa: stiker hasil akhirnya hanya 512x512, jadi video kamera
   * 1080p60 (belasan detik saja bisa 38 MB) adalah beban murni —
   * unggahannya ber menit-menit di data seluler DAN server harus
   * mendekode resolusi penuh. WhatsApp mengecilkan video lebih dulu
   * sebelum bot menerimanya; di web, pengecilan itu dilakukan di sini
   * memakai mesin ffmpeg.wasm yang sama dengan fitur ekspor Studio.
   * Hasil ukur video 38,6 MB: dikecilkan ke 720p30 CRF 26 menjadi
   * 0,52 MB dan total proses server ~55 detik sampai terbit (asli:
   * ~80 detik proses saja, belum unggahnya yang ber menit-menit).
   * 720p (bukan 512) atas arahan pemilik agar detail tidak burik;
   * 30fps (bukan 60) karena stiker akhir selalu 512x512 — 60fps
   * hanya menggandakan bingkai tanpa beda terlihat. force_divisible_by
   * WAJIB: tanpa itu video potret tertentu menghasilkan lebar ganjil
   * (405) dan libx264 menolak mengenkode.
   * Pengecilan ini NETRAL terhadap fitur edit: seluruh garis waktu
   * dan audio asli dipertahankan (hanya resolusi <=512 & fps <=30),
   * jadi potong/kecepatan/teks/dll tetap diterapkan server dari
   * settings seperti biasa. Kegagalan apa pun -> berkas asli dipakai,
   * pengiriman tidak pernah terhalang oleh fitur ini. */
  function prepareMedia(state) {
    var SHRINK_MIN = 6 * 1024 * 1024;
    if (state.mediaKind !== 'video' || !state.mediaFile || state.mediaFile.size <= SHRINK_MIN) {
      return Promise.resolve(state.mediaFile);
    }
    if (!window.StikerKuFF || !window.StikerKuFF.exec) {
      return Promise.resolve(state.mediaFile);
    }
    setStatus('🗜️ Mengecilkan video dulu biar cepat terkirim…', 'busy');
    return window.StikerKuFF.exec({
      inputs: [{ name: 'shrink-in.mp4', file: state.mediaFile }],
      // 512px/15fps/ultrafast: stiker akhir memang 512x512 maks 12fps,
      // jadi resolusi/fps lebih tinggi hanya membakar waktu encode wasm
      // di HP (terukur 39 dtk -> 18 dtk untuk video 22 dtk di VM uji).
      args: ['-i', 'shrink-in.mp4', '-vf', 'fps=15,scale=512:512:force_original_aspect_ratio=decrease:force_divisible_by=2',
        '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '28',
        '-c:a', 'aac', '-b:a', '96k', '-y', 'shrink-out.mp4'],
      outputName: 'shrink-out.mp4',
      mime: 'video/mp4',
      timeout: 420000,
      onProgress: function (p) {
        chReal(p || 0, 0, 28);
        setStatus('🗜️ Mengecilkan video dulu biar cepat terkirim… ' + Math.round((p || 0) * 100) + '%', 'busy');
      }
    }).then(function (blob) {
      if (!blob || !blob.size || blob.size >= state.mediaFile.size) return state.mediaFile;
      return new File([blob], 'video-kecil.mp4', { type: 'video/mp4' });
    }).catch(function () { return state.mediaFile; });
  }

  /* Mode gabungan (mix) untuk jalur saluran: server panel belum
   * mendukung plan 'mix' (consumer menolak unsupported_plan), jadi
   * kedua suara digabung DI PERANGKAT pengguna memakai ffmpeg.wasm
   * yang sama dengan ekspor Studio — audio asli video + audio
   * tambahan (trim + volume masing-masing) menjadi satu berkas OGG
   * Opus, lalu dikirim sebagai plan 'extra'. Durasi mengikuti audio
   * asli video (amix duration=first); batas 25/60 dtk tetap ditegakkan
   * server seperti plan lain. Kegagalan di sini TIDAK jatuh diam-diam
   * ke satu suara — pengguna diberi tahu alasannya. */
  function extOf(file, fallback) {
    var m = /\.([a-zA-Z0-9]+)$/.exec((file && file.name) || '');
    return m ? '.' + m[1].toLowerCase() : fallback;
  }
  function prepareMixAudio(state, plan, mixDur, speed) {
    if (!window.StikerKuFF || !window.StikerKuFF.exec) {
      return Promise.reject(new Error('Mesin penggabung suara belum siap. Muat ulang halaman lalu coba lagi ya.'));
    }
    var videoName = 'mix-video' + extOf(state.mediaFile, '.mp4');
    var extraName = 'mix-audio' + extOf(state.extraFile, '.webm');
    var ts = state.trimStart || 0;
    var te = state.trimEnd || 0;
    // Kedua rantai disamakan sample-rate/timestamp-nya dan audio
    // tambahan di-apad agar amix tidak berhenti/bergeser saat sumber
    // kedua lebih pendek. normalize=0: amix bawaan membagi volume tiap
    // sumber dengan jumlah input (suara jadi separuh); limiter menjaga
    // hasil gabungan tidak clipping.
    var extraChain = '[1:a]';
    if (te > ts) extraChain += 'atrim=start=' + ts + ':end=' + te + ',';
    else if (ts > 0) extraChain += 'atrim=start=' + ts + ',';
    extraChain += 'asetpts=PTS-STARTPTS,aresample=48000,apad,volume=' + plan.gains.extra + '[e]';
    var tempo = (speed && speed !== 1) ? ',atempo=' + speed : '';
    var filter = '[0:a]asetpts=PTS-STARTPTS,aresample=48000,volume=' + plan.gains.original + '[o];' + extraChain +
      ';[o][e]amix=inputs=2:duration=first:dropout_transition=0:normalize=0,alimiter=limit=0.95' + tempo + '[aout]';
    var args = ['-i', videoName, '-i', extraName,
      '-filter_complex', filter, '-map', '[aout]', '-vn'];
    if (mixDur > 0) args.push('-t', String(Math.round(mixDur * 100) / 100));
    args.push('-c:a', 'libopus', '-b:a', '64k', '-ar', '48000', '-ac', '1',
      '-y', 'mix-out.ogg');
    setStatus('🎚️ Menggabungkan audio asli + tambahan dulu…', 'busy');
    return window.StikerKuFF.exec({
      inputs: [
        { name: videoName, file: state.mediaFile },
        { name: extraName, file: state.extraFile }
      ],
      args: args,
      outputName: 'mix-out.ogg',
      mime: 'audio/ogg',
      timeout: 300000,
      onProgress: function (p) {
        chReal(p || 0, 0, 28);
        setStatus('🎚️ Menggabungkan audio asli + tambahan dulu… ' + Math.round((p || 0) * 100) + '%', 'busy');
      }
    }).then(function (blob) {
      if (!blob || !blob.size) throw new Error('Penggabungan suara gagal. Coba lagi ya.');
      return verifyMixedAudio(blob).then(function () {
        return new File([blob], 'audio-gabungan.ogg', { type: 'audio/ogg' });
      });
    });
  }

  /* Periksa hasil gabungan BENAR bersuara sebelum dikirim: decode di
   * browser dan ukur puncaknya. Stiker senyap tidak boleh terbit
   * diam-diam — pengguna diberi tahu dan bisa mencoba lagi. Bila
   * browser tidak bisa men-decode OGG, pemeriksaan dilewati (server
   * tetap memproses seperti biasa). */
  function verifyMixedAudio(blob) {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC || !blob.arrayBuffer) return Promise.resolve();
    var ctx;
    try { ctx = new AC(); } catch (e) { return Promise.resolve(); }
    return blob.arrayBuffer().then(function (buf) {
      return ctx.decodeAudioData(buf);
    }).then(function (decoded) {
      var peak = 0;
      for (var ch = 0; ch < decoded.numberOfChannels; ch++) {
        var data = decoded.getChannelData(ch);
        var step = Math.max(1, Math.floor(data.length / 200000));
        for (var i = 0; i < data.length; i += step) {
          var v = Math.abs(data[i]);
          if (v > peak) peak = v;
        }
      }
      if (ctx.close) ctx.close();
      if (peak < 0.003) {
        throw new Error('Hasil gabungan suaranya senyap. Periksa volume audio asli & tambahan, lalu coba lagi ya.');
      }
    }).catch(function (err) {
      if (ctx.close) { try { ctx.close(); } catch (e) { /* abaikan */ } }
      if (err && /senyap/.test(err.message || '')) throw err;
      /* decode gagal bukan bukti senyap: lanjutkan pengiriman */
    });
  }

  // Keadaan 'done' hanya berlaku untuk isi yang barusan terbit. Begitu
  // media/edit berubah (drag-drop, Ganti Media/resetAll, slider, panel
  // edit, undo, dsb.) tombol kembali idle agar versi baru bisa dikirim.
  function resetChannelDone() {
    var b = $('btnSendChannel');
    if (b && b.dataset.state === 'done') {
      setBtnState(b, 'idle');
      setStatus('', null);
      var linkBox = $('channelJobLink');
      if (linkBox) linkBox.hidden = true;
    }
  }
  window.StikerKuChannelReset = resetChannelDone;
  document.addEventListener('stikerku:media-changed', resetChannelDone);
  document.addEventListener('change', function (e) {
    var t = e.target;
    if (!t) return;
    if (t.type === 'file' || t.name === 'audioMode' ||
        (t.closest && t.closest('#editPanel'))) resetChannelDone();
  });
  document.addEventListener('input', function (e) {
    var t = e.target;
    if (!t) return;
    if (['trimStart', 'trimEnd', 'volExtra', 'volOriginal', 'stickerScale'].indexOf(t.id) >= 0 ||
        (t.closest && t.closest('#editPanel'))) resetChannelDone();
  });
  // Drag-drop media baru (dropzone Studio) + tombol yang mengubah isi.
  document.addEventListener('drop', function (e) {
    if (e.target && e.target.closest && e.target.closest('#dropzone')) resetChannelDone();
  }, true);
  document.addEventListener('click', function (e) {
    var t = e.target && e.target.closest ? e.target.closest('button') : null;
    if (!t) return;
    if (['btnChangeMedia', 'btnResetError', 'btnRemoveAudio', 'btnUndo', 'btnRedo',
         'btnScaleDown', 'btnScaleUp', 'btnScaleReset', 'edReset'].indexOf(t.id) >= 0 ||
        (t.closest && t.closest('#edEmojiPicks'))) resetChannelDone();
  }, true);

  function onSend() {
    var btn = $('btnSendChannel');
    if (btn && btn.dataset.state === 'busy') return; // jangan kirim paralel
    if (btn && btn.dataset.state === 'done') {
      window.open(btn.dataset.link || CHANNEL_URL, '_blank', 'noopener');
      return;
    }
    var retryBtn = $('btnRetryChannel');
    var linkBox = $('channelJobLink');
    if (linkBox) linkBox.hidden = true;
    var state = collectState();
    if (!state.mediaFile || !state.mediaKind) {
      setStatus('⚠️ Pilih foto atau video dulu ya.', 'warn');
      return;
    }
    // Cek ukuran SEBELUM mengunggah: server menolak berkas di atas batas
    // (foto 10 MB, video 100 MB, audio 10 MB). Tanpa cek ini pengguna
    // mengunggah lama sekali hanya untuk gagal di ujung; dengan cek ini
    // alasannya langsung jelas dalam hitungan detik.
    var MB = 1024 * 1024;
    var mediaCapMB = state.mediaKind === 'photo' ? 10 : 100;
    if (state.mediaFile.size > mediaCapMB * MB) {
      setStatus('⚠️ ' + (state.mediaKind === 'photo' ? 'Fotomu' : 'Videomu') + ' ' + (state.mediaFile.size / MB).toFixed(1) + ' MB — batas kirim ke saluran ' + mediaCapMB + ' MB. ' + (state.mediaKind === 'photo' ? 'Pakai foto yang lebih kecil ya.' : 'Pakai video yang lebih ringan ya — rekam dengan resolusi lebih rendah atau potong lebih pendek.'), 'warn');
      return;
    }
    if (state.extraFile && state.extraFile.size > 10 * MB) {
      setStatus('⚠️ Audiomu ' + (state.extraFile.size / MB).toFixed(1) + ' MB — batas audio 10 MB. Pakai berkas audio yang lebih kecil ya.', 'warn');
      return;
    }
    if (!window.StikerCore || !window.StikerCore.resolveAudioPlan) {
      setStatus('⚠️ Studio belum siap. Muat ulang halamannya ya.', 'warn');
      return;
    }
    var plan = window.StikerCore.resolveAudioPlan(state);
    // Bila keberadaan audio asli video BELUM DIKETAHUI (null — browser
    // belum bisa memastikan sebelum video diputar), jangan blokir di
    // peramban: kirim sebagai audio asli dan biarkan server memeriksa
    // dengan ffprobe. Video yang sungguh bisu akan ditolak server dengan
    // pesan yang jelas.
    if ((!plan || plan.plan === 'none') && state.mediaKind === 'video' && state.videoHasAudio === null && !state.hasExtraAudio) {
      plan = { plan: 'original', gains: { original: state.originalVolume || 1, extra: 0 } };
    }
    if (!plan || plan.plan === 'none') {
      setStatus('⚠️ Stiker bersuara butuh suara: tambahkan audio dulu (untuk foto wajib, untuk video pakai audio asli/tambahan).', 'warn');
      return;
    }
    if (plan.plan === 'mix' && !state.extraFile) {
      setStatus('⚠️ Mode gabungan perlu audio tambahan dulu. Upload atau rekam suara tambahan ya.', 'warn');
      return;
    }
    var edRead = readEdits();
    if (edRead.error) {
      setStatus('⚠️ ' + edRead.error, 'warn');
      return;
    }
    // Kunci idempotensi dari isi asli: retry isi sama = kunci sama.
    currentIdemKey = idempotencyKeyFor([
      fileSig(state.mediaFile), fileSig(state.extraFile), state.mediaKind,
      state.audioMode, state.originalVolume, state.extraVolume,
      state.trimStart, state.trimEnd, state.duration, state.stickerScale,
      plan.plan, plan.gains.original, plan.gains.extra,
      JSON.stringify(edRead.value || null)
    ].join('|'));
    setBtnState(btn, 'busy');
    if (retryBtn) retryBtn.hidden = true;
    prepareScaleMedia(state)
      .then(function (scaledFile) {
        var scaledState = (scaledFile && scaledFile !== state.mediaFile)
          ? Object.assign({}, state, { mediaFile: scaledFile }) : state;
        return prepareMedia(scaledState).then(function (mediaFile) {
          return { scaledState: scaledState, mediaFile: mediaFile };
        });
      })
      .then(function (prep) {
        var sendState = prep.scaledState;
        if (prep.mediaFile && prep.mediaFile !== sendState.mediaFile) {
          sendState = Object.assign({}, sendState, { mediaFile: prep.mediaFile });
        }
        if (plan.plan !== 'mix') {
          setStatus('⬆️ Mengunggah media…', 'busy');
          return upload(sendState, plan);
        }
        // Gabung dulu di perangkat, kirim hasilnya sebagai audio
        // tambahan (trim/volume sudah diterapkan saat penggabungan,
        // jadi settings dikirim netral agar tidak diterapkan dua kali).
        // Durasi gabungan mengikuti yang TERPENDEK antara video dan
        // potongan audio tambahan, dan stiker dipotong sama panjang
        // (videoTrim) bila pengguna belum memotong video sendiri:
        // stiker 22 dtk dengan audio tambahan 10 dtk dulu terbit
        // sebagai animasi 6fps yang terasa delay dan suaranya tidak
        // sinkron; kini keduanya sama-sama 10 dtk.
        var extraTrimDur = (state.trimEnd > state.trimStart)
          ? state.trimEnd - state.trimStart : 0;
        var videoDur = state.duration || 0;
        var mixDur = (extraTrimDur > 0 && videoDur > 0)
          ? Math.min(extraTrimDur, videoDur) : 0;
        var userEdits = readEdits().value;
        var userTrimmed = !!(userEdits && userEdits.videoTrim &&
          (userEdits.videoTrim.start > 0 || userEdits.videoTrim.end > 0));
        var speed = userEdits ? userEdits.speed : 1;
        return prepareMixAudio(sendState, plan, mixDur, speed).then(function (mixedFile) {
          var mixState = Object.assign({}, sendState, {
            extraFile: mixedFile, trimStart: 0, trimEnd: 0
          });
          var editsOverride = null;
          if (mixDur > 0 && videoDur > mixDur + 0.05 && !userTrimmed) {
            editsOverride = userEdits || {
              videoTrim: { start: 0, end: 0 },
              canvas: { zoom: 1, offsetX: 0, offsetY: 0 },
              textOverlay: null, emojiOverlay: null, speed: 1,
              audioFade: { fadeIn: 0, fadeOut: 0 },
              transform: { rotate: 0, flipH: false, flipV: false }
            };
            editsOverride = Object.assign({}, editsOverride, {
              videoTrim: { start: 0, end: Math.round(mixDur * 100) / 100 }
            });
          }
          setStatus('⬆️ Mengunggah media…', 'busy');
          return upload(mixState, { plan: 'extra', gains: { original: 0, extra: 1 } }, editsOverride);
        });
      })
      .then(function (jobId) {
        if (window.StikerCreatorRecord) window.StikerCreatorRecord.created(jobId, state.mediaKind);
        chSet(66); chPhase(78);
        setStatus('⏳ Stikermu masuk antrean…', 'busy');
        return poll(jobId, Date.now()).then(function (data) {
          if (window.StikerCreatorRecord) window.StikerCreatorRecord.published(jobId);
          return data;
        });
      })
      .then(function (data) {
        setStatus('✅ ' + (data.partsTotal > 1
          ? data.partsTotal + ' stiker berurutanmu sudah terbit'
          : 'Stikermu sudah terbit') +
          ' di Saluran ' + (data.channelName || 'StikerKu') + '!', 'ok');
        setBtnState(btn, 'done', data.channelLink);
        if (linkBox && data.channelLink) {
          linkBox.href = data.channelLink;
          linkBox.hidden = false;
        }
      })
      .catch(function (err) {
        setStatus('❌ ' + (window.StikerApi ? window.StikerApi.friendlyError(err.message, 'Terjadi kesalahan.') : (err.message || 'Terjadi kesalahan.')), 'error');
        if (retryBtn) retryBtn.hidden = false;
        setBtnState(btn, 'idle');
      });
  }

  /* ====================================================================
   * FITUR EDIT (TAHAP 3.5) — baca panel edit, validasi cermin server,
   * pratinjau perkiraan, dan paparan untuk pengujian (window.StikerKuEdits).
   * Aturan validasi di sini MENYALIN channel-jobs.cjs (normalizeEdits);
   * server tetap penegak terakhir.
   * ================================================================== */
  var TEXT_HEX = {
    putih: '#FFFFFF', hitam: '#1B1B1F', kuning: '#FFD93D', pink: '#FF6FA5',
    ungu: '#7C3AED', biru: '#38BDF8', hijau: '#34D399', merah: '#FF5252',
  };

  function elVal(id, dflt) {
    var el = $(id);
    if (!el) return dflt;
    var v = parseFloat(el.value);
    return isFinite(v) ? v : dflt;
  }
  function elStr(id, dflt) {
    var el = $(id);
    return el ? String(el.value) : dflt;
  }
  function elChk(id) {
    var el = $(id);
    return !!(el && el.checked);
  }

  function graphemeCount(str) {
    if (typeof Intl !== 'undefined' && Intl.Segmenter) {
      return [...new Intl.Segmenter('und', { granularity: 'grapheme' }).segment(str)].length;
    }
    return -1; // tidak dapat memastikan -> serahkan ke server
  }

  function validateEditSettings(e) {
    if (!e || typeof e !== 'object') return 'Pengaturan edit tidak terbaca.';
    var vt = e.videoTrim || {};
    if (!(vt.start >= 0 && vt.start <= 24.5) || !(vt.end >= 0 && vt.end <= 25)) {
      return 'Rentang potong video di luar batas.';
    }
    if (vt.end > 0 && vt.end - vt.start < 0.5) return 'Rentang potong video terlalu pendek (minimal 0,5 detik).';
    var c = e.canvas || {};
    if (!(c.zoom >= 1 && c.zoom <= 3) || !(c.offsetX >= -1 && c.offsetX <= 1) || !(c.offsetY >= -1 && c.offsetY <= 1)) {
      return 'Zoom harus 1–3 dan geser posisi antara -1 sampai 1.';
    }
    if (e.textOverlay) {
      var t = e.textOverlay;
      if (!t.text || t.text.length > 60) return 'Teks stiker wajib 1–60 karakter.';
      if (/[\u0000-\u001F\u007F]/.test(t.text)) return 'Teks stiker mengandung karakter yang tidak didukung.';
      if (['top', 'center', 'bottom'].indexOf(t.position) < 0) return 'Posisi teks tidak dikenal.';
      if (['small', 'medium', 'large'].indexOf(t.size) < 0) return 'Ukuran teks tidak dikenal.';
      if (!TEXT_HEX[t.color] && Object.keys(TEXT_HEX).every(function (k) { return TEXT_HEX[k] !== String(t.color).toUpperCase(); })) {
        return 'Warna teks tidak ada di palet.';
      }
    }
    if (e.emojiOverlay) {
      var eo = e.emojiOverlay;
      var n = graphemeCount(eo.emoji || '');
      if (!eo.emoji || (n >= 0 && n !== 1)) return 'Emoji harus tepat satu karakter emoji.';
      if (/^[\p{L}\p{N}\s]$/u.test(eo.emoji || '')) return 'Itu bukan emoji — pilih satu emoji ya.';
      if (['top-left', 'top-right', 'center', 'bottom-left', 'bottom-right'].indexOf(eo.position) < 0) return 'Posisi emoji tidak dikenal.';
      if (['small', 'medium', 'large'].indexOf(eo.size) < 0) return 'Ukuran emoji tidak dikenal.';
    }
    if ([0.5, 0.75, 1, 1.5, 2].indexOf(e.speed) < 0) return 'Kecepatan harus 0.5, 0.75, 1, 1.5, atau 2.';
    var f = e.audioFade || {};
    if (!(f.fadeIn >= 0 && f.fadeIn <= 3) || !(f.fadeOut >= 0 && f.fadeOut <= 3)) {
      return 'Pudar audio harus antara 0 sampai 3 detik.';
    }
    var tr = e.transform || {};
    if ([0, 90, 180, 270].indexOf(tr.rotate) < 0) return 'Putaran harus 0, 90, 180, atau 270 derajat.';
    if (typeof tr.flipH !== 'boolean' || typeof tr.flipV !== 'boolean') return 'Pengaturan balik tidak valid.';
    if (e.fit !== undefined && e.fit !== 'crop' && e.fit !== 'utuh') return 'Mode tampilan harus utuh atau penuh (crop).';
    if (e.split !== undefined && typeof e.split !== 'boolean') return 'Pengaturan potong beberapa stiker tidak valid.';
    return null;
  }

  function isDefaultEdits(e) {
    return e.videoTrim.start === 0 && e.videoTrim.end === 0 &&
      e.canvas.zoom === 1 && e.canvas.offsetX === 0 && e.canvas.offsetY === 0 &&
      !e.textOverlay && !e.emojiOverlay && e.speed === 1 &&
      e.audioFade.fadeIn === 0 && e.audioFade.fadeOut === 0 &&
      e.transform.rotate === 0 && !e.transform.flipH && !e.transform.flipV &&
      e.fit === 'crop' && !e.split;
  }

  /* Baca panel edit -> { value: edits|null (null = semua bawaan), error } */
  function readEdits() {
    if (!$('editPanel')) return { value: null, error: null };
    var edits = {
      videoTrim: { start: elVal('edTrimStart', 0), end: elVal('edTrimEnd', 0) },
      canvas: { zoom: elVal('edZoom', 1), offsetX: elVal('edOffX', 0), offsetY: elVal('edOffY', 0) },
      textOverlay: null,
      emojiOverlay: null,
      speed: elVal('edSpeed', 1),
      audioFade: { fadeIn: elVal('edFadeIn', 0), fadeOut: elVal('edFadeOut', 0) },
      transform: {
        rotate: parseInt(elStr('edRotate', '0'), 10) || 0,
        flipH: elChk('edFlipH'),
        flipV: elChk('edFlipV'),
      },
      // Bawaan panel Studio 'utuh' (sama seperti unduhan lokal);
      // server menerapkan persis pilihan ini.
      fit: elStr('edFit', 'utuh') === 'crop' ? 'crop' : 'utuh',
      split: elChk('edSplit'),
    };
    var txt = elStr('edText', '').trim();
    if (txt) {
      edits.textOverlay = {
        text: txt,
        position: elStr('edTextPos', 'bottom'),
        size: elStr('edTextSize', 'medium'),
        color: elStr('edTextColor', 'putih'),
      };
    }
    var emo = elStr('edEmoji', '').trim();
    if (emo) {
      edits.emojiOverlay = {
        emoji: emo,
        position: elStr('edEmojiPos', 'bottom-right'),
        size: elStr('edEmojiSize', 'medium'),
      };
    }
    var err = validateEditSettings(edits);
    if (err) return { value: null, error: err };
    return { value: isDefaultEdits(edits) ? null : edits, error: null };
  }

  /* Pratinjau PERKIRAAN: transform CSS mengikuti matematika server
   * (jendela potong canvas digeser offset * (zoom-1) dari ukuran panggung),
   * chip teks/emoji diposisikan seperti hasil server. Bukan hasil akhir. */
  function updateEditPreview() {
    var stage = $('previewStage');
    if (!stage) return;
    var z = elVal('edZoom', 1);
    var ox = elVal('edOffX', 0);
    var oy = elVal('edOffY', 0);
    var rot = parseInt(elStr('edRotate', '0'), 10) || 0;
    var W = stage.clientWidth || 320;
    var dx = -ox * W * (z - 1) / 2;
    var dy = -oy * W * (z - 1) / 2;
    var stickerScale = elVal('stickerScale', 100) / 100;
    var tf = 'translate(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px) scale(' + (z * stickerScale) + ') rotate(' + rot + 'deg)' +
      ' scaleX(' + (elChk('edFlipH') ? -1 : 1) + ') scaleY(' + (elChk('edFlipV') ? -1 : 1) + ')';
    ['previewImg', 'previewVideo'].forEach(function (id) {
      var el = $(id);
      if (el) el.style.transform = tf;
    });
    var pvT = $('pvText');
    if (pvT) {
      var txt = elStr('edText', '').trim();
      pvT.hidden = !txt;
      if (txt) {
        pvT.textContent = txt;
        pvT.className = 'pv-chip pv-text pos-' + elStr('edTextPos', 'bottom') + ' size-' + elStr('edTextSize', 'medium');
        var colName = elStr('edTextColor', 'putih');
        pvT.style.color = TEXT_HEX[colName] || '#FFFFFF';
        pvT.style.textShadow = colName === 'hitam'
          ? '2px 0 0 #fff,-2px 0 0 #fff,0 2px 0 #fff,0 -2px 0 #fff,2px 2px 0 #fff,-2px -2px 0 #fff,2px -2px 0 #fff,-2px 2px 0 #fff'
          : '';
      }
    }
    var pvE = $('pvEmoji');
    if (pvE) {
      var emo = elStr('edEmoji', '').trim();
      pvE.hidden = !emo;
      if (emo) {
        pvE.textContent = emo;
        pvE.className = 'pv-chip pv-emoji pos-' + elStr('edEmojiPos', 'bottom-right') + ' size-' + elStr('edEmojiSize', 'medium');
      }
    }
    var fitMode = elStr('edFit', 'utuh') === 'crop' ? 'crop' : 'utuh';
    ['previewImg', 'previewVideo'].forEach(function (id) {
      var el = $(id);
      if (el) el.style.objectFit = fitMode === 'crop' ? 'cover' : 'contain';
    });
    var fitLabel = $('edFitLabel');
    if (fitLabel) fitLabel.textContent = fitMode === 'crop'
      ? 'Mode penuh (crop): gambar memenuhi kotak 512, tepi terpotong.'
      : 'Mode utuh: seluruh gambar/video masuk, sisi kosong transparan — lebih jernih & smooth.';
    var splitLabel = $('edSplitLabel');
    if (splitLabel) splitLabel.textContent = elChk('edSplit')
      ? 'Aktif: video >10 detik dipecah seimbang (tiap bagian maks 10 detik) dan diterbitkan/diunduh berurutan. Hanya dengan suara asli video.'
      : 'Video panjang dipecah seimbang (tiap bagian maks 10 detik) dan diterbitkan/diunduh berurutan — jauh lebih smooth. Hanya dengan suara asli video.';
    var tl = $('edTrimLabel');
    if (tl) {
      var s = elVal('edTrimStart', 0);
      var e2 = elVal('edTrimEnd', 0);
      tl.textContent = (s > 0 || e2 > 0)
        ? 'Potong video: ' + s.toFixed(1) + ' – ' + (e2 > 0 ? e2.toFixed(1) : 'habis') + ' detik.'
        : 'Tanpa potong. Akhir 0 = sampai video habis. Hanya berlaku untuk video.';
    }
    var cl = $('edCanvasLabel');
    if (cl) cl.textContent = 'Zoom ' + z.toFixed(2) + '×, geser ↔ ' + ox.toFixed(2) + ', ↕ ' + oy.toFixed(2) + '.';
    var fl = $('edFadeLabel');
    if (fl) {
      var fi = elVal('edFadeIn', 0);
      var fo = elVal('edFadeOut', 0);
      fl.textContent = (fi > 0 || fo > 0)
        ? 'Pudar masuk ' + fi.toFixed(2) + ' dtk, pudar keluar ' + fo.toFixed(2) + ' dtk.'
        : 'Tanpa pudar. Suara muncul & hilang seketika.';
    }
  }

  function resetEdits() {
    var set = function (id, v) { var el = $(id); if (el) el.value = v; };
    set('edTrimStart', '0'); set('edTrimEnd', '0');
    set('edZoom', '1'); set('edOffX', '0'); set('edOffY', '0');
    set('edText', ''); set('edTextPos', 'bottom'); set('edTextSize', 'medium'); set('edTextColor', 'putih');
    set('edEmoji', ''); set('edEmojiPos', 'bottom-right'); set('edEmojiSize', 'medium');
    set('edSpeed', '1'); set('edFadeIn', '0'); set('edFadeOut', '0'); set('edRotate', '0');
    set('edFit', 'utuh');
    ['edFlipH', 'edFlipV', 'edSplit'].forEach(function (id) { var el = $(id); if (el) el.checked = false; });
    document.querySelectorAll('#edEmojiPicks button').forEach(function (b) { b.classList.remove('is-on'); });
    updateEditPreview();
  }

  window.StikerKuEdits = { read: readEdits, validate: validateEditSettings, refresh: updateEditPreview, reset: resetEdits };

  document.addEventListener('DOMContentLoaded', function () {
    var btn = $('btnSendChannel');
    if (!btn) return;
    btn.addEventListener('click', onSend);
    var retryBtn = $('btnRetryChannel');
    if (retryBtn) retryBtn.addEventListener('click', onSend);
  });

  document.addEventListener('DOMContentLoaded', function () {
    if (!$('editPanel')) return;
    var ids = ['edFit', 'edSplit', 'edTrimStart', 'edTrimEnd', 'edZoom', 'edOffX', 'edOffY', 'edText', 'edTextPos',
      'edTextSize', 'edTextColor', 'edEmoji', 'edEmojiPos', 'edEmojiSize', 'edSpeed',
      'edFadeIn', 'edFadeOut', 'edRotate', 'edFlipH', 'edFlipV'];
    ids.forEach(function (id) {
      var el = $(id);
      if (!el) return;
      el.addEventListener('input', updateEditPreview);
      el.addEventListener('change', updateEditPreview);
    });
    var picks = document.querySelectorAll('#edEmojiPicks button');
    picks.forEach(function (b) {
      b.addEventListener('click', function () {
        var inp = $('edEmoji');
        if (inp) inp.value = b.getAttribute('data-emoji');
        picks.forEach(function (x) { x.classList.toggle('is-on', x === b); });
        updateEditPreview();
      });
    });
    var reset = $('edReset');
    if (reset) reset.addEventListener('click', resetEdits);
    updateEditPreview();
  });
})();
