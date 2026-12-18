/* ============================================================================
 * STIKERKU.ID — tests/studio-logic.test.js
 * Uji logika murni studio-core.js di Node. Jalankan: node tests/studio-logic.test.js
 * Mencakup 8 skenario wajib dari spesifikasi + uji batas ekspor harian.
 * ========================================================================== */
'use strict';

const Core = require('../assets/js/studio-core.js');

let passed = 0;
let failed = 0;
const failures = [];

function assert(cond, label) {
  if (cond) { passed++; console.log('  ✔ ' + label); }
  else { failed++; failures.push(label); console.log('  ✘ ' + label); }
}
function eq(a, b) { return a === b; }
function baseState(overrides) {
  return Object.assign({
    mediaKind: null,
    hasExtraAudio: false,
    extraSource: null,
    videoHasAudio: null,
    audioMode: 'original',
    originalVolume: 1,
    extraVolume: 1,
    isPremium: false,
    exportCountToday: 0,
    dailyLimit: Core.FREE_DAILY_LIMIT
  }, overrides || {});
}

console.log('\n— Skenario 1: foto TANPA audio -> ekspor DIBLOKIR —');
{
  const st = baseState({ mediaKind: 'photo', hasExtraAudio: false });
  const v = Core.canExport(st);
  assert(eq(v.ok, false), 'canExport.ok === false');
  assert(v.reasons.length >= 1 && /suara|audio/i.test(v.reasons[0]), 'alasan menyebut audio wajib');
  assert(eq(Core.resolveAudioPlan(st).plan, 'none'), 'plan === none');
}

console.log('\n— Skenario 2: foto + audio UPLOAD -> ekspor BOLEH —');
{
  const st = baseState({ mediaKind: 'photo', hasExtraAudio: true, extraSource: 'upload', extraVolume: 0.8 });
  const v = Core.canExport(st);
  assert(eq(v.ok, true), 'canExport.ok === true');
  const plan = Core.resolveAudioPlan(st);
  assert(eq(plan.plan, 'extra'), 'plan === extra');
  assert(eq(plan.gains.extra, 0.8), 'gain extra mengikuti volume 0.8');
  assert(eq(plan.gains.original, 0), 'gain original 0');
}

console.log('\n— Skenario 3: foto + audio REKAMAN -> ekspor BOLEH —');
{
  const st = baseState({ mediaKind: 'photo', hasExtraAudio: true, extraSource: 'record' });
  assert(eq(Core.canExport(st).ok, true), 'canExport.ok === true');
  assert(eq(Core.resolveAudioPlan(st).plan, 'extra'), 'plan === extra');
}

console.log('\n— Skenario 4: video dengan audio asli, tanpa ekstra -> BOLEH, plan original —');
{
  const st = baseState({ mediaKind: 'video', videoHasAudio: true, hasExtraAudio: false, audioMode: 'original', originalVolume: 0.7 });
  assert(eq(Core.canExport(st).ok, true), 'canExport.ok === true');
  const plan = Core.resolveAudioPlan(st);
  assert(eq(plan.plan, 'original'), 'plan === original');
  assert(eq(plan.gains.original, 0.7), 'gain original 0.7');
  assert(eq(plan.gains.extra, 0), 'gain extra 0');
}

console.log('\n— Skenario 5: video TANPA trek audio -> tetap BOLEH, plan none —');
{
  const st = baseState({ mediaKind: 'video', videoHasAudio: false, hasExtraAudio: false, audioMode: 'original' });
  assert(eq(Core.canExport(st).ok, true), 'canExport.ok === true (video tanpa audio tetap diproses)');
  assert(eq(Core.resolveAudioPlan(st).plan, 'none'), 'plan === none');
}

console.log('\n— Skenario 6: video + audio ekstra, mode extra -> BOLEH, plan extra —');
{
  const st = baseState({ mediaKind: 'video', videoHasAudio: true, hasExtraAudio: true, extraSource: 'upload', audioMode: 'extra' });
  assert(eq(Core.canExport(st).ok, true), 'canExport.ok === true');
  const plan = Core.resolveAudioPlan(st);
  assert(eq(plan.plan, 'extra'), 'plan === extra');
  assert(eq(plan.gains.original, 0), 'audio asli dibisukan (gain 0)');
}

console.log('\n— Skenario 7: video + ekstra, mode MIX -> BOLEH, plan mix, dua gain aktif —');
{
  const st = baseState({
    mediaKind: 'video', videoHasAudio: true, hasExtraAudio: true, extraSource: 'record',
    audioMode: 'mix', originalVolume: 0.4, extraVolume: 0.9
  });
  assert(eq(Core.canExport(st).ok, true), 'canExport.ok === true');
  const plan = Core.resolveAudioPlan(st);
  assert(eq(plan.plan, 'mix'), 'plan === mix');
  assert(eq(plan.gains.original, 0.4), 'gain original 0.4');
  assert(eq(plan.gains.extra, 0.9), 'gain extra 0.9');
}

console.log('\n— Skenario 8: file rusak / format tidak didukung -> error jelas —');
{
  assert(eq(Core.classifyFile({ type: 'application/x-msdownload', name: 'virus.exe' }), 'invalid'), 'classifyFile exe -> invalid');
  assert(eq(Core.classifyFile({ type: '', name: 'dokumen.pdf' }), 'invalid'), 'classifyFile pdf -> invalid');
  assert(eq(Core.classifyFile(null), 'invalid'), 'classifyFile null -> invalid');
  const errs = Core.validateMediaMeta({ duration: 0, size: 2048 });
  assert(errs.length >= 1 && /durasi/i.test(errs[0]), 'validateMediaMeta durasi 0 -> error durasi');
  const errs2 = Core.validateMediaMeta({ duration: 5, size: 0 });
  assert(errs2.length >= 1, 'validateMediaMeta ukuran 0 -> error');
  const errs3 = Core.validateMediaMeta({ duration: 5, size: Core.MAX_FILE_SIZE + 1 });
  assert(errs3.length >= 1 && /100 MB/.test(errs3[0]), 'validateMediaMeta >100MB -> error batas');
  assert(eq(Core.validateMediaMeta({ duration: 5, size: 1024 }).length, 0), 'meta valid -> tanpa error');
}

console.log('\n— Klasifikasi file (MIME + ekstensi) —');
{
  assert(eq(Core.classifyFile({ type: 'image/png', name: 'a.png' }), 'photo'), 'image/png -> photo');
  assert(eq(Core.classifyFile({ type: 'video/mp4', name: 'a.mp4' }), 'video'), 'video/mp4 -> video');
  assert(eq(Core.classifyFile({ type: 'audio/mpeg', name: 'a.mp3' }), 'audio'), 'audio/mpeg -> audio');
  assert(eq(Core.classifyFile({ type: '', name: 'foto.JPG' }), 'photo'), 'ekstensi .JPG -> photo');
  assert(eq(Core.classifyFile({ type: 'application/octet-stream', name: 'klip.mkv' }), 'video'), 'ekstensi .mkv -> video');
  assert(eq(Core.classifyFile({ type: '', name: 'lagu.m4a' }), 'audio'), 'ekstensi .m4a -> audio');
  assert(eq(Core.classifyFile({ type: '', name: 'tanpa-ekstensi' }), 'invalid'), 'tanpa ekstensi -> invalid');
}

console.log('\n— Batas ekspor harian —');
{
  const atLimit = baseState({ mediaKind: 'video', videoHasAudio: true, exportCountToday: 3, isPremium: false });
  const v = Core.canExport(atLimit);
  assert(eq(v.ok, false), 'gratis di batas 3 -> DIBLOKIR');
  assert(/batas ekspor/i.test(v.reasons.join(' ')), 'alasan menyebut batas ekspor');
  const premium = baseState({ mediaKind: 'video', videoHasAudio: true, exportCountToday: 99, isPremium: true });
  assert(eq(Core.canExport(premium).ok, true), 'premium di 99 ekspor -> tetap BOLEH');
  const underLimit = baseState({ mediaKind: 'photo', hasExtraAudio: true, extraSource: 'upload', exportCountToday: 2, isPremium: false });
  assert(eq(Core.canExport(underLimit).ok, true), 'gratis di 2 ekspor -> BOLEH');
  const noMedia = baseState({});
  assert(eq(Core.canExport(noMedia).ok, false), 'tanpa media -> DIBLOKIR');
}

console.log('\n— decideFps: plafon 24 fps —');
{
  assert(eq(Core.decideFps(2), 24), 'decideFps(2) === 24');
  assert(eq(Core.decideFps(6), 24), 'decideFps(6) === 24');
  assert(eq(Core.decideFps(8), 24), 'decideFps(8) === 24');
  assert(eq(Core.decideFps(10), 24), 'decideFps(10) === 24');
  assert(eq(Core.decideFps(30), 24), 'decideFps(30) === 24 (durasi dibatasi 10 dtk)');
  assert(eq(Core.decideFps(0), 24), 'decideFps(0) === 24');
}

console.log('\n— buildStickerArgs: video (frame still HQ, bukan libwebp_anim) —');
{
  const a = Core.buildStickerArgs({ kind: 'video', input: 'input-video.mp4', output: 'frame%03d.webp', durationSec: 4 });
  assert(a.indexOf('libwebp_anim') === -1, 'TIDAK memakai libwebp_anim (korupsi blok hitam)');
  assert(a.indexOf('libwebp') >= 0, 'memakai libwebp still per-frame');
  assert(a.indexOf('-an') >= 0, 'audio dibuang (-an) — stiker WA selalu senyap');
  assert(a.join(' ').indexOf('fps=24') >= 0, 'video 4 dtk -> fps=24 ditahan');
  assert(a[a.indexOf('-t') + 1] === '4', '-t dibatasi durasi 4 dtk');
  assert(a[a.indexOf('-quality') + 1] === '62', 'kualitas HQ awal 62 (selaras panel)');
  assert(a.join(' ').indexOf('pad=512:512') >= 0 && a.join(' ').indexOf('format=rgba') >= 0, 'bingkai 512x512 pad transparan (rgba)');
  const long = Core.buildStickerArgs({ kind: 'video', input: 'v.mp4', output: 'frame%03d.webp', durationSec: 25 });
  assert(long[long.indexOf('-t') + 1] === '10', 'video 25 dtk -> -t dipotong ke 10 dtk');
  const sample = Core.buildStickerFrameArgs({ input: 'v.mp4', outputPattern: 'frame%03d.webp', encodeSec: 1, fps: 24, quality: 62, startSec: 2 });
  assert(sample[0] === '-ss' && sample[1] === '2', 'sampel laju byte mulai detik ke-2');
}

console.log('\n— Tangga kualitas HQ: 24 fps, loop dipendekkan sebelum kualitas jatuh —');
{
  assert(eq(Core.STICKER_MAX_BYTES, 880000), 'STICKER_MAX_BYTES === 880000 (880 KB)');
  assert(eq(Core.STICKER_QUALITIES.length, 16), '16 tingkat full durasi');
  assert(Core.STICKER_QUALITIES[0].fps === 24 && Core.STICKER_QUALITIES[0].quality === 62, 'tingkat 0 = 24 fps q62');
  assert(Core.STICKER_QUALITIES[1].fps === 24 && Core.STICKER_QUALITIES[1].quality === 50, 'tingkat 1 = 24 fps q50');
  assert(Core.STICKER_QUALITIES[2].quality === 38, 'tingkat 2 = q38');
  assert(Core.stickerQuality(99).quality === 25, 'indeks berlebih dijepit ke tingkat terakhir');
  assert(Core.stickerQuality(-3).quality === 62, 'indeks negatif dijepit ke tingkat 0');
  // Video ramai 18 dtk terukur: sampel q62 ~424 KB/dtk -> encode ~2,52 dtk,
  // prefix-mux memakai 62 frame (2,58 dtk) 868.438 B, frame bersih.
  const plan = Core.planStickerEncode({ sampleBytesPerSec: 423906, durationSec: 18, qualityIndex: 0 });
  assert(plan.fps === 24 && plan.quality === 62, 'rencana video ramai tetap 24 fps q62');
  assert(plan.encodeSec === 10, 'full durasi: encodeSec = effDur 10 dtk');
  assert(plan.effDur === 10, 'effDur dibatasi 10 dtk');
  const calm = Core.planStickerEncode({ sampleBytesPerSec: 20000, durationSec: 18, qualityIndex: 0 });
  assert(calm.encodeSec === 10, 'video tenang -> encode penuh 10 dtk');
  const short = Core.planStickerEncode({ sampleBytesPerSec: 423906, durationSec: 2.5, qualityIndex: 0 });
  assert(short.encodeSec === 2.5, 'klip pendek -> encode seluruh klip tanpa sampel');
  const noSample = Core.planStickerEncode({ sampleBytesPerSec: 0, durationSec: 18, qualityIndex: 0 });
  assert(noSample.encodeSec === 10, 'tanpa sampel -> encode penuh, prefix-mux yang memotong');
  // Perpanjangan encode bila sampel melebih-lebihkan laju.
  assert(Core.stickerExtendEncodeSec({ framesUsed: 36, totalFrames: 36, encodeSec: 1.5, effDur: 10, totalBytes: 300000 }) > 1.5,
    'semua frame muat + jauh di bawah anggaran -> encode diperpanjang');
  assert(Core.stickerExtendEncodeSec({ framesUsed: 36, totalFrames: 60, encodeSec: 2.5, effDur: 10, totalBytes: 868438 }) === 0,
    'prefix terpotong anggaran -> tidak diperpanjang');
  assert(Core.stickerExtendEncodeSec({ framesUsed: 240, totalFrames: 240, encodeSec: 10, effDur: 10, totalBytes: 300000 }) === 0,
    'sudah encode penuh -> tidak diperpanjang');
  // Turun kualitas hanya bila loop < 2 dtk padahal klip lebih panjang.
  assert(Core.stickerQualityFallback({ loopSec: 1.5, effDur: 10, qualityIndex: 0 }) === true, 'loop 1,5 dtk dari klip 10 dtk -> coba q55');
  assert(Core.stickerQualityFallback({ loopSec: 2.58, effDur: 10, qualityIndex: 0 }) === true, 'loop belum full -> turun tingkat');
  assert(Core.stickerQualityFallback({ loopSec: 1.5, effDur: 1.5, qualityIndex: 0 }) === false, 'klip memang 1,5 dtk -> tidak turun kualitas');
  assert(Core.stickerQualityFallback({ loopSec: 0.5, effDur: 10, qualityIndex: 15 }) === false, 'tingkat terakhir -> tidak ada fallback');
}

console.log('\n— muxAnimatedWebP: rakit still jadi animasi, prefix muat 880 KB —');
{
  // WebP still sintetis: RIFF/WEBP + VP8X + ALPH + VP8 (payload dummy).
  function fakeStill(alphLen, vp8Len) {
    const chunks = [];
    function chunk(cc, len) {
      const b = new Uint8Array(8 + len + (len % 2));
      for (let i = 0; i < 4; i++) b[i] = cc.charCodeAt(i);
      b[4] = len & 0xff; b[5] = (len >>> 8) & 0xff;
      return b;
    }
    chunks.push(chunk('VP8X', 10));
    if (alphLen) chunks.push(chunk('ALPH', alphLen));
    chunks.push(chunk('VP8 ', vp8Len));
    const body = chunks.reduce((a, c) => a + c.length, 0);
    const out = new Uint8Array(12 + body);
    out.set([0x52, 0x49, 0x46, 0x46], 0); // RIFF
    const riffSize = out.length - 8;
    out[4] = riffSize & 0xff; out[5] = (riffSize >>> 8) & 0xff;
    out.set([0x57, 0x45, 0x42, 0x50], 8); // WEBP
    let pos = 12;
    chunks.forEach(function (c) { out.set(c, pos); pos += c.length; });
    return out;
  }
  function fourcc(bytes, off) { return String.fromCharCode(bytes[off], bytes[off + 1], bytes[off + 2], bytes[off + 3]); }
  const frames = [fakeStill(10, 100), fakeStill(10, 100), fakeStill(10, 100)];
  const mux = Core.muxAnimatedWebP(frames, { fps: 24 });
  assert(mux && mux.frameCount === 3 && mux.totalFrames === 3, '3 frame ter-mux semua');
  assert(fourcc(mux.bytes, 0) === 'RIFF' && fourcc(mux.bytes, 8) === 'WEBP', 'header RIFF/WEBP');
  assert(fourcc(mux.bytes, 12) === 'VP8X' && mux.bytes[20] === 0x12, 'VP8X flag animasi+alfa (0x12)');
  assert(fourcc(mux.bytes, 30) === 'ANIM', 'chunk ANIM setelah VP8X');
  assert(fourcc(mux.bytes, 44) === 'ANMF', 'chunk ANMF pertama');
  assert(mux.bytes[44 + 8 + 15] === 2, 'ANMF flags no-blend (frame mengganti kanvas penuh)');
  assert(mux.durationMs === 125, '3 frame 24 fps = 125 ms (pembulatan kumulatif)');
  const riffSize = mux.bytes[4] | (mux.bytes[5] << 8) | (mux.bytes[6] << 16);
  assert(riffSize === mux.bytes.length - 8, 'ukuran RIFF cocok panjang file');
  // Prefix: anggaran hanya cukup 2 frame.
  const perFrame = 8 + 16 + (8 + 10) + (8 + 100);
  const capped = Core.muxAnimatedWebP(frames, { fps: 24, maxBytes: 44 + perFrame * 2 });
  assert(capped.frameCount === 2 && capped.totalFrames === 3, 'prefix terpanjang yang muat diambil (2 dari 3)');
  assert(Core.muxAnimatedWebP(frames, { fps: 24, maxBytes: 100 }) === null, 'frame pertama saja tidak muat -> null');
  assert(Core.muxAnimatedWebP([], { fps: 24 }) === null, 'tanpa frame -> null');
  assert(Core.muxAnimatedWebP([new Uint8Array([1, 2, 3])], { fps: 24 }) === null, 'frame bukan WebP -> null');
  const noAlpha = Core.muxAnimatedWebP([fakeStill(0, 100)], { fps: 24 });
  assert(noAlpha.bytes[20] === 0x02, 'tanpa ALPH -> flag VP8X hanya animasi (0x02)');
  // EXIF metadata paket tetap bisa disuntikkan ke hasil mux.
  const withExif = Core.injectStickerExif(mux.bytes, { packId: 'x', packName: 'P', publisher: 'Q' });
  assert(withExif.length > mux.bytes.length && (withExif[20] & 0x08) === 0x08, 'EXIF tersuntik + flag VP8X menyala');
}

console.log('\n— buildStickerArgs: foto (WebP statis) —');
{
  const a = Core.buildStickerArgs({ kind: 'photo', input: 'input.png', output: 'sticker.webp' });
  assert(a.indexOf('libwebp') >= 0, 'memakai encoder libwebp');
  assert(a.indexOf('libwebp_anim') === -1, 'BUKAN libwebp_anim (statis)');
  assert(a[a.indexOf('-frames:v') + 1] === '1', 'hanya 1 bingkai');
  assert(a[a.indexOf('-quality') + 1] === '82', 'kualitas foto 82 (resep bot)');
}

console.log('\n— Ukuran stiker: clampStickerScale + frameFilter skala —');
{
  assert(eq(Core.clampStickerScale(0.5), 0.5), 'skala 0,5 diterima');
  assert(eq(Core.clampStickerScale(2), 2), 'skala 2 diterima');
  assert(eq(Core.clampStickerScale(9), 2), 'skala 9 dijepit ke 2');
  assert(eq(Core.clampStickerScale(0.1), 0.5), 'skala 0,1 dijepit ke 0,5');
  assert(eq(Core.clampStickerScale(0), 1), 'skala 0 -> normal 1');
  assert(eq(Core.clampStickerScale('x'), 1), 'skala tidak valid -> normal 1');
  assert(Core.frameFilter(1).indexOf('crop=') === -1, 'skala 1 = rantai bingkai lama tanpa crop');
  assert(Core.frameFilter(0.5).indexOf('scale=256:256') >= 0, 'skala 0,5 -> isi 256px');
  assert(Core.frameFilter(2).indexOf('scale=1024:1024') >= 0, 'skala 2 -> isi 1024px lalu crop tengah');
  const small = Core.buildStickerArgs({ kind: 'video', input: 'v.mp4', output: 'o.webp', durationSec: 4, scale: 0.5 });
  assert(small.join(' ').indexOf('scale=256:256') >= 0, 'stiker video skala 0,5 diterapkan');
  const big = Core.buildStickerArgs({ kind: 'photo', input: 'p.png', output: 'o.webp', scale: 1.5 });
  assert(big.join(' ').indexOf('scale=768:768') >= 0, 'stiker foto skala 1,5 diterapkan');
  const mp4 = Core.buildVideoArgs({ kind: 'video', plan: 'none', videoInput: 'v.mp4', output: 'v2.mp4', durationSec: 5, scale: 0.75 });
  assert(mp4.join(' ').indexOf('scale=384:384') >= 0, 'MP4 skala 0,75 diterapkan');
}

console.log('\n— buildVoiceNoteArgs: mode foto (extra saja, dengan trim + volume) —');
{
  const a = Core.buildVoiceNoteArgs({
    plan: 'extra', videoInput: null, extraInput: 'input-audio.webm', output: 'voice-note.ogg',
    gains: { original: 0, extra: 0.8 }, trimStart: 1, trimEnd: 4, durationCapSec: 10
  });
  assert(a !== null, 'args terbentuk');
  assert(a[0] === '-i' && a[1] === 'input-audio.webm', 'satu-satunya input adalah file audio');
  const f = a[a.indexOf('-filter_complex') + 1];
  assert(f.indexOf('[0:a]atrim=start=1:end=4') === 0, 'filter memotong 1..4 dtk dari input 0');
  assert(f.indexOf('volume=0.8') >= 0, 'volume extra 0.8 diterapkan');
  assert(a.indexOf('libopus') >= 0, 'codec libopus');
  assert(a[a.indexOf('-ar') + 1] === '48000', 'sample rate 48000');
  assert(a[a.indexOf('-ac') + 1] === '1', 'mono (1 kanal)');
  assert(a[a.indexOf('-b:a') + 1] === '64k', 'bitrate 64k');
  assert(a[a.indexOf('-t') + 1] === '3', '-t = panjang hasil potongan (3 dtk)');
}

console.log('\n— buildVoiceNoteArgs: video plan original —');
{
  const a = Core.buildVoiceNoteArgs({
    plan: 'original', videoInput: 'input-video.mp4', extraInput: null, output: 'voice-note.ogg',
    gains: { original: 0.7, extra: 0 }, trimStart: 0, trimEnd: 0, durationCapSec: 10
  });
  const f = a[a.indexOf('-filter_complex') + 1];
  assert(f === '[0:a]volume=0.7[aout]', 'filter hanya volume audio asli');
  assert(f.indexOf('atrim') === -1, 'tanpa atrim untuk audio asli');
  assert(a[a.indexOf('-t') + 1] === '10', '-t dibatasi 10 dtk');
}

console.log('\n— buildVoiceNoteArgs: video plan extra (dua input, extra = indeks 1) —');
{
  const a = Core.buildVoiceNoteArgs({
    plan: 'extra', videoInput: 'input-video.mp4', extraInput: 'input-audio.webm', output: 'voice-note.ogg',
    gains: { original: 0, extra: 1 }, trimStart: 0, trimEnd: 5, durationCapSec: 10
  });
  const f = a[a.indexOf('-filter_complex') + 1];
  assert(f.indexOf('[1:a]atrim=start=0:end=5') === 0, 'audio extra diambil dari input 1 dan dipotong 0..5');
  assert(a[a.indexOf('-t') + 1] === '5', '-t = 5 dtk');
}

console.log('\n— buildVoiceNoteArgs: video plan mix —');
{
  const a = Core.buildVoiceNoteArgs({
    plan: 'mix', videoInput: 'input-video.mp4', extraInput: 'input-audio.webm', output: 'voice-note.ogg',
    gains: { original: 0.4, extra: 0.9 }, trimStart: 0.5, trimEnd: 3.5, durationCapSec: 10
  });
  const f = a[a.indexOf('-filter_complex') + 1];
  assert(f.indexOf('[0:a]volume=0.4[o];') === 0, 'rantai asli: volume 0.4');
  assert(f.indexOf('[1:a]atrim=start=0.5:end=3.5') >= 0, 'rantai extra: trim 0.5..3.5');
  assert(f.indexOf('volume=0.9[e]') >= 0, 'rantai extra: volume 0.9');
  assert(f.indexOf('amix=inputs=2') >= 0, 'digabung dengan amix 2 input');
  assert(a[a.indexOf('-t') + 1] === '3', '-t = panjang extra setelah trim (3 dtk)');
}

console.log('\n— buildVoiceNoteArgs: kasus tidak valid -> null —');
{
  assert(eq(Core.buildVoiceNoteArgs({ plan: 'none', videoInput: 'v.mp4' }), null), 'plan none -> null');
  assert(eq(Core.buildVoiceNoteArgs({ plan: 'extra', videoInput: 'v.mp4', extraInput: null }), null), 'plan extra tanpa file extra -> null');
  assert(eq(Core.buildVoiceNoteArgs({ plan: 'mix', videoInput: null, extraInput: 'a.webm' }), null), 'plan mix tanpa video -> null');
  assert(eq(Core.buildVoiceNoteArgs({ plan: 'original', videoInput: null }), null), 'plan original tanpa video -> null');
}

console.log('\n— buildVideoArgs: foto + audio (MP4 menyatu) —');
{
  const a = Core.buildVideoArgs({
    kind: 'photo', plan: 'extra', photoInput: 'input-photo.png', videoInput: null,
    extraInput: 'input-audio.webm', output: 'video.mp4',
    gains: { original: 0, extra: 0.8 }, trimStart: 1, trimEnd: 4, durationSec: 12
  });
  assert(a !== null, 'args terbentuk');
  assert(a[0] === '-loop' && a[1] === '1', 'gambar diloop (-loop 1)');
  assert(a.indexOf('libx264') >= 0, 'codec video libx264 (terverifikasi ada di core wasm)');
  assert(a[a.indexOf('-pix_fmt') + 1] === 'yuv420p', 'format piksel yuv420p');
  assert(a.indexOf('aac') >= 0, 'codec audio AAC');
  assert(a[a.indexOf('-b:a') + 1] === '128k', 'bitrate audio 128k');
  const f = a[a.indexOf('-filter_complex') + 1];
  assert(f.indexOf('[0:v]') === 0 && f.indexOf('pad=512:512') >= 0, 'bingkai foto 512x512 pad seperti stiker');
  assert(f.indexOf('format=yuv420p') >= 0, 'rantai bingkai diakhiri yuv420p');
  assert(f.indexOf('[1:a]atrim=start=1:end=4') >= 0, 'audio dipotong 1..4 dtk');
  assert(f.indexOf('volume=0.8') >= 0, 'volume extra 0.8 diterapkan');
  assert(a[a.indexOf('-t') + 1] === '3', '-t = panjang audio setelah trim (3 dtk)');
  assert(a[a.indexOf('-movflags') + 1] === '+faststart', 'faststart aktif');
  assert(eq(Core.buildVideoArgs({ kind: 'photo', photoInput: 'p.png', extraInput: null }), null), 'foto TANPA audio -> null');
  const longPhoto = Core.buildVideoArgs({
    kind: 'photo', photoInput: 'p.png', extraInput: 'a.webm', output: 'v.mp4',
    gains: { extra: 1 }, trimStart: 0, trimEnd: 45, durationSec: 45
  });
  assert(longPhoto[longPhoto.indexOf('-t') + 1] === '30', 'audio 45 dtk -> -t dibatasi 30 dtk');
}

console.log('\n— buildVideoArgs: video plan original/extra/mix/none + batas 30 dtk —');
{
  assert(eq(Core.VIDEO_MAX_DURATION, 30), 'VIDEO_MAX_DURATION === 30');
  const orig = Core.buildVideoArgs({
    kind: 'video', plan: 'original', videoInput: 'input-video.mp4', extraInput: null,
    output: 'video.mp4', gains: { original: 0.7, extra: 0 }, trimStart: 0, trimEnd: 0, durationSec: 8
  });
  assert(orig !== null, 'plan original -> args terbentuk');
  let f = orig[orig.indexOf('-filter_complex') + 1];
  assert(f.indexOf('[0:a]volume=0.7[aout]') >= 0, 'original: volume audio asli 0.7');
  assert(orig[orig.indexOf('-t') + 1] === '8', 'original: -t = durasi video 8 dtk');

  const extra = Core.buildVideoArgs({
    kind: 'video', plan: 'extra', videoInput: 'v.mp4', extraInput: 'a.webm',
    output: 'video.mp4', gains: { original: 0, extra: 1 }, trimStart: 0, trimEnd: 5, durationSec: 9
  });
  f = extra[extra.indexOf('-filter_complex') + 1];
  assert(f.indexOf('[1:a]atrim=start=0:end=5') >= 0, 'extra: audio tambahan dari input 1, trim 0..5');

  const mix = Core.buildVideoArgs({
    kind: 'video', plan: 'mix', videoInput: 'v.mp4', extraInput: 'a.webm',
    output: 'video.mp4', gains: { original: 0.4, extra: 0.9 }, trimStart: 0.5, trimEnd: 3.5, durationSec: 6
  });
  f = mix[mix.indexOf('-filter_complex') + 1];
  assert(f.indexOf('[0:a]volume=0.4[o];') >= 0, 'mix: rantai asli volume 0.4');
  assert(f.indexOf('[1:a]atrim=start=0.5:end=3.5') >= 0, 'mix: rantai extra trim 0.5..3.5');
  assert(f.indexOf('amix=inputs=2') >= 0, 'mix: digabung dengan amix 2 input');

  const none = Core.buildVideoArgs({
    kind: 'video', plan: 'none', videoInput: 'v.mp4', extraInput: null,
    output: 'video.mp4', gains: { original: 0, extra: 0 }, durationSec: 5
  });
  assert(none !== null, 'plan none -> args TETAP terbentuk (MP4 senyap yang sah)');
  assert(none.indexOf('aac') === -1, 'plan none: tanpa codec audio (senyap)');
  assert(none.indexOf('libx264') >= 0, 'plan none: video tetap libx264');

  const long = Core.buildVideoArgs({
    kind: 'video', plan: 'original', videoInput: 'v.mp4', output: 'video.mp4',
    gains: { original: 1 }, durationSec: 95
  });
  assert(long[long.indexOf('-t') + 1] === '30', 'video 95 dtk -> -t dibatasi 30 dtk');
}

console.log('\n— injectStickerExif: metadata paket di chunk EXIF WebP —');
{
  // Fixture: WebP 1x1 yang valid (satu chunk VP8L, TANPA VP8X), disematkan
  // sebagai base64 agar uji tidak bergantung alat eksternal.
  const fixture = new Uint8Array(Buffer.from(
    'UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAdQnfK1vf+BiOh/AAA=', 'base64'));
  const meta = { packId: 'id.stikerku.web', packName: 'StikerKu.ID', publisher: 'Kholil S.Kom' };

  function readU32(b, off) {
    return (b[off] + b[off + 1] * 256 + b[off + 2] * 65536 + b[off + 3] * 16777216) >>> 0;
  }
  function walkChunks(b) {
    const chunks = [];
    let off = 12;
    while (off + 8 <= b.length) {
      const fourcc = String.fromCharCode(b[off], b[off + 1], b[off + 2], b[off + 3]);
      const size = readU32(b, off + 4);
      chunks.push({ fourcc: fourcc, size: size, offset: off });
      off += 8 + size + (size % 2);
    }
    return { chunks: chunks, end: off };
  }

  const out = Core.injectStickerExif(fixture, meta);
  assert(out instanceof Uint8Array && out.length > fixture.length, 'keluaran lebih panjang dari masukan');
  assert(readU32(out, 4) === out.length - 8, 'field ukuran RIFF = total - 8');
  const walk = walkChunks(out);
  assert(walk.end === out.length, 'jalan chunk berakhir tepat di ujung file');
  assert(walk.chunks[0].fourcc === 'VP8L' && walk.chunks[0].size === 17, 'chunk VP8L asli utuh di depan');
  const exif = walk.chunks.filter(function (c) { return c.fourcc === 'EXIF'; })[0];
  assert(!!exif, 'chunk EXIF ditemukan');
  const parsed = JSON.parse(Buffer.from(
    out.subarray(exif.offset + 8, exif.offset + 8 + exif.size)).toString('utf8'));
  assert(parsed['sticker-pack-id'] === 'id.stikerku.web', 'JSON: sticker-pack-id cocok');
  assert(parsed['sticker-pack-name'] === 'StikerKu.ID', 'JSON: sticker-pack-name cocok');
  assert(parsed['sticker-pack-publisher'] === 'Kholil S.Kom', 'JSON: sticker-pack-publisher cocok');
  assert(Array.isArray(parsed.emojis) && parsed.emojis[0] === '🔊', 'JSON: emojis 🔊 utuh (UTF-8)');

  // Varian extended: sisipkan chunk VP8X secara manual di depan fixture,
  // lalu suntik — bit flag EXIF (0x08) pada VP8X harus menyala.
  const ext = new Uint8Array(fixture.length + 18);
  ext.set(fixture.subarray(0, 12), 0);
  ext.set([0x56, 0x50, 0x38, 0x58], 12); // 'VP8X'
  ext[16] = 10; // ukuran payload VP8X = 10 (flags 0, kanvas 1x1)
  ext.set(fixture.subarray(12), 30);
  const extRiff = ext.length - 8;
  ext[4] = extRiff & 0xff; ext[5] = (extRiff >>> 8) & 0xff;
  ext[6] = (extRiff >>> 16) & 0xff; ext[7] = (extRiff >>> 24) & 0xff;
  const outX = Core.injectStickerExif(ext, meta);
  assert((outX[20] & 0x08) === 0x08, 'VP8X: bit flag EXIF (0x08) menyala setelah suntik');
  const walkX = walkChunks(outX);
  assert(walkX.chunks[0].fourcc === 'VP8X', 'VP8X tetap chunk pertama');
  assert(walkX.chunks.some(function (c) { return c.fourcc === 'EXIF'; }), 'VP8X: chunk EXIF ditemukan');
  assert(walkX.end === outX.length, 'VP8X: jalan chunk berakhir tepat di ujung file');
  assert(readU32(outX, 4) === outX.length - 8, 'VP8X: field ukuran RIFF = total - 8');

  // Input bukan WebP dikembalikan apa adanya (referensi yang sama).
  const junk = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]);
  assert(Core.injectStickerExif(junk, meta) === junk, 'bukan WebP -> dikembalikan apa adanya');
}

console.log('\n— Encoder profesional: kandidat/skor/estimasi/potong/validasi —');
{
  // Sampel video ramai Kholi ~283 KB/dtk q55 -> basis q62 Studio lebih besar;
  // pakai laju sintetis agar kandidat full 18 dtk hanya fps rendah yang muat.
  const cands = Core.planStickerCandidates(283000, 18, { targetBytes: 872448, sampleQuality: 55 });
  assert(cands.length >= 1, 'kandidat full 18 dtk ada yang muat estimasi');
  assert(cands.every(c => c.estBytes <= 872448), 'semua kandidat estimasi <= target 880 KB');
  assert(cands[0].score >= cands[cands.length - 1].score, 'kandidat terurut skor menurun');
  const cands9 = Core.planStickerCandidates(283000, 9, { targetBytes: 872448, sampleQuality: 55 });
  assert(cands9.some(c => c.fps >= 12), 'bagian 9 dtk kandidat fps >= 12 (split lebih smooth)');
  assert(Core.scoreStickerConfig({ fps: 24, quality: 5 }) <
         Core.scoreStickerConfig({ fps: 15, quality: 45 }),
         'skor: 24fps q5 kalah dari 15fps q45 (fps tertinggi tidak otomatis menang)');
  assert(Core.estimateStickerBytes(283000, 24, 55, 1, 55) === 283000, 'estimasi basis sampel persis');
  const parts = Core.planSplitParts(18);
  assert(parts.length === 2 && parts.every(x => x.duration <= 10), '18 dtk -> 2 bagian <=10 dtk');
  assert(parts[0].start === 0 && parts[1].end === 18, 'bagian berurutan menutup durasi penuh');
  assert(Core.planSplitParts(9).length === 1, '9 dtk tidak dipotong');
  // Validasi: rakit WebP animasi minimal VP8X+ANIM+2xANMF 512x512.
  function chunk(tag, payload) {
    const out = new Uint8Array(8 + payload.length + (payload.length % 2));
    for (let i = 0; i < 4; i++) out[i] = tag.charCodeAt(i);
    out[4] = payload.length & 255; out[5] = (payload.length >> 8) & 255;
    out.set(payload, 8); return out;
  }
  const vp8x = new Uint8Array(10); vp8x[0] = 0x02;
  vp8x[4] = 255; vp8x[5] = 1; vp8x[7] = 255; vp8x[8] = 1; // 511+1=512
  const anmf = new Uint8Array(16);
  anmf[6] = 255; anmf[7] = 1; anmf[9] = 255; anmf[10] = 1; anmf[12] = 42; // durasi 42ms
  const body = [chunk('VP8X', vp8x), chunk('ANIM', new Uint8Array(6)),
                chunk('ANMF', anmf), chunk('ANMF', anmf)];
  const total = 12 + body.reduce((a, c) => a + c.length, 0);
  const webp = new Uint8Array(total);
  webp.set([0x52,0x49,0x46,0x46], 0); webp.set([0x57,0x45,0x42,0x50], 8);
  let off = 12; body.forEach(c => { webp.set(c, off); off += c.length; });
  const v = Core.validateStickerWebP(webp);
  assert(v.isWebP && v.animated && v.width === 512 && v.height === 512, 'validasi canvas 512 animasi');
  assert(v.frames === 2 && v.durationMs === 84, 'validasi frame + durasi ANMF');
  assert(v.channelOk && v.packOk, 'validasi lolos saluran + paket');
  assert(Core.validateStickerWebP(new Uint8Array([1,2,3])).channelOk === false, 'bukan WebP ditolak validasi');
  const plan = Core.planStickerEncode({ sampleBytesPerSec: 283000, durationSec: 18, qualityIndex: 10 });
  assert(plan.estBytes > 0 && plan.candidates.length >= 1 && plan.splitParts.length === 2,
         'planStickerEncode membawa estimasi+kandidat+split');
}

console.log('\n— Mode utuh/crop + potong beberapa stiker —');
{
  assert(Core.normalizeFitMode('crop') === 'crop', 'fit crop dikenali');
  assert(Core.normalizeFitMode('utuh') === 'utuh', 'fit utuh dikenali');
  assert(Core.normalizeFitMode(undefined) === 'utuh', 'fit bawaan Studio utuh');
  assert(Core.normalizeFitMode('aneh') === 'utuh', 'fit tidak dikenal jatuh ke utuh');
  const utuh = Core.frameFilter(1, 'utuh');
  assert(utuh.indexOf('force_original_aspect_ratio=decrease') >= 0 &&
         utuh.indexOf('pad=512:512') >= 0 &&
         utuh.indexOf('color=0x00000000') >= 0,
         'utuh: decrease + pad transparan 512');
  const crop = Core.frameFilter(1, 'crop');
  assert(crop.indexOf('force_original_aspect_ratio=increase') >= 0 &&
         crop.indexOf('crop=512:512') >= 0 && crop.indexOf('pad=') === -1,
         'crop: increase + crop 512 tanpa pad');
  assert(Core.frameFilter(1) === utuh, 'frameFilter tanpa fit = utuh (perilaku lama)');
  const vfCrop = Core.buildStickerFrameArgs({
    input: 'v.mp4', outputPattern: 'frame%03d.webp',
    encodeSec: 9.01, fps: 15, quality: 30, fit: 'crop', startSec: 9.01 });
  assert(vfCrop.join(' ').indexOf('force_original_aspect_ratio=increase') >= 0,
         'frame args bagian crop memakai increase');
  assert(vfCrop[0] === '-ss' && vfCrop[1] === '9.01',
         'frame args bagian 2 mulai -ss 9.01');
  const photoCrop = Core.buildStickerArgs({ kind: 'photo', input: 'p.png', output: 'o.webp', fit: 'crop' });
  assert(photoCrop.join(' ').indexOf('crop=512:512') >= 0, 'foto crop memakai crop 512');
  const mp4Utuh = Core.buildVideoArgs({
    kind: 'video', plan: 'original', videoInput: 'v.mp4', output: 'o.mp4',
    gains: { original: 1, extra: 0 }, durationSec: 18, fit: 'utuh' });
  assert(mp4Utuh.join(' ').indexOf('pad=512:512') >= 0, 'MP4 utuh memakai pad');
  // Voice note per bagian split.
  const vn2 = Core.buildVoiceNoteArgs({
    plan: 'original', videoInput: 'v.mp4', output: 'vn.ogg',
    gains: { original: 1, extra: 0 }, windowStart: 9.01, windowEnd: 18.03 });
  assert(vn2.join(' ').indexOf('atrim=start=9.01:end=18.03') >= 0,
         'voice bagian 2 atrim jendela bagiannya');
  assert(vn2.indexOf('9.02') >= 0, 'voice bagian 2 cap durasi 9.02 dtk');
  const vnExtra = Core.buildVoiceNoteArgs({
    plan: 'extra', extraInput: 'a.mp3', output: 'vn.ogg',
    gains: { original: 0, extra: 1 }, trimStart: 2, trimEnd: 20,
    windowStart: 9.01, windowEnd: 18.03 });
  assert(vnExtra.join(' ').indexOf('atrim=start=11.01:end=20') >= 0,
         'voice extra bagian digeser trimStart+jendela, dibatasi trimEnd');
  const vnPlain = Core.buildVoiceNoteArgs({
    plan: 'original', videoInput: 'v.mp4', output: 'vn.ogg',
    gains: { original: 1, extra: 0 } });
  assert(vnPlain.join(' ').indexOf('atrim') === -1,
         'voice tanpa jendela tidak berubah (tanpa atrim)');
  const p18 = Core.planSplitParts(18.03);
  assert(p18.length === 2 && p18[1].start === 9.02 && p18[1].end === 18.03,
         '18,03 dtk -> bagian 0–9,02 dan 9,02–18,03');
}

console.log('\n=================================================');
console.log('HASIL: ' + passed + ' lulus, ' + failed + ' gagal, total ' + (passed + failed) + ' assertion');
if (failures.length) {
  console.log('GAGAL:\n - ' + failures.join('\n - '));
  process.exit(1);
}
console.log('SEMUA UJI LULUS ✔');
