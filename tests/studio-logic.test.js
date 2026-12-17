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

console.log('\n— buildStickerArgs: video (WebP bergerak) —');
{
  const a = Core.buildStickerArgs({ kind: 'video', input: 'input-video.mp4', output: 'sticker.webp', durationSec: 4, profile: 0 });
  assert(a.indexOf('libwebp_anim') >= 0, 'memakai encoder libwebp_anim');
  assert(a.indexOf('-an') >= 0, 'audio dibuang (-an) — stiker WA selalu senyap');
  assert(a.join(' ').indexOf('fps=24') >= 0, 'video 4 dtk -> fps=24');
  assert(a[a.indexOf('-t') + 1] === '4', '-t dibatasi durasi 4 dtk');
  assert(a[a.indexOf('-loop') + 1] === '0', 'loop tak hingga (-loop 0)');
  assert(a[a.indexOf('-quality') + 1] === '62', 'kualitas profil 0 adalah 62');
  assert(a.join(' ').indexOf('pad=512:512') >= 0 && a.join(' ').indexOf('format=rgba') >= 0, 'bingkai 512x512 pad transparan (rgba)');
  const p1 = Core.buildStickerArgs({ kind: 'video', input: 'input-video.mp4', output: 'sticker.webp', durationSec: 4, profile: 1 });
  assert(p1.join(' ').indexOf('fps=24') >= 0, 'profil 1 -> fps DITAHAN 24');
  assert(p1[p1.indexOf('-quality') + 1] === '45', 'profil 1 -> kualitas turun ke 45');
  const long = Core.buildStickerArgs({ kind: 'video', input: 'v.mp4', output: 'o.webp', durationSec: 25, profile: 0 });
  assert(long[long.indexOf('-t') + 1] === '10', 'video 25 dtk -> -t dipotong ke 10 dtk');
  assert(long.join(' ').indexOf('fps=24') >= 0, 'video panjang -> fps=24');
}

console.log('\n— Tangga profil stiker: kualitas turun dulu, fps ditahan, batas 880 KB —');
{
  assert(eq(Core.STICKER_MAX_BYTES, 880000), 'STICKER_MAX_BYTES === 880000 (880 KB)');
  const expectedShort = [
    { fps: 24, quality: 62 }, { fps: 24, quality: 45 }, { fps: 24, quality: 32 },
    { fps: 20, quality: 35 }, { fps: 20, quality: 24 }, { fps: 15, quality: 28 },
    { fps: 15, quality: 18 }, { fps: 12, quality: 20 }, { fps: 24, quality: 22 },
    { fps: 20, quality: 22 }, { fps: 8, quality: 16 }, { fps: 5, quality: 12 }
  ];
  const expectedLong = [
    { fps: 24, quality: 55 }, { fps: 24, quality: 45 }, { fps: 24, quality: 35 },
    { fps: 24, quality: 50 }, { fps: 24, quality: 45 }, { fps: 24, quality: 55 },
    { fps: 24, quality: 50 }, { fps: 24, quality: 55 }, { fps: 24, quality: 55 },
    { fps: 20, quality: 45 }, { fps: 15, quality: 35 }, { fps: 8, quality: 22 },
    { fps: 5, quality: 15 }
  ];
  // Prediksi sampel: video ramai (sampel 215 KB) klip 10 dtk langsung
  // ke profil potong 8 dtk; video tenang (sampel 3 KB) profil 0.
  assert(Core.stickerStartProfile(214628, 10) === 4, 'sampel ramai -> profil 8 dtk q45');
  assert(Core.stickerStartProfile(3344, 10) === 0, 'sampel tenang -> profil 0');
  assert(Core.stickerStartProfile(0, 10) === 0, 'tanpa sampel -> profil 0');
  assert(Core.stickerNextProfile(0, 3.5 * Core.STICKER_MAX_BYTES, 10) === 4, 'lompat adaptif rasio 3,5x');
  assert(Core.stickerNextProfile(0, 900 * 1024, 10) === 1, 'lompat adaptif rasio kecil');
  assert(eq(Core.STICKER_PROFILES.length, expectedShort.length), 'tangga pendek punya ' + expectedShort.length + ' profil');
  assert(eq(Core.STICKER_PROFILES_LONG.length, expectedLong.length), 'tangga panjang punya ' + expectedLong.length + ' profil');
  assert(eq(Core.stickerProfileCount(4), expectedShort.length), 'stickerProfileCount(4) = tangga pendek');
  assert(eq(Core.stickerProfileCount(9), expectedLong.length), 'stickerProfileCount(9) = tangga panjang');
  expectedShort.forEach(function (exp, i) {
    const args = Core.buildStickerArgs({ kind: 'video', input: 'v.mp4', output: 'o.webp', durationSec: 4, profile: i });
    assert(args.join(' ').indexOf('fps=' + exp.fps + ',') >= 0, 'pendek profil ' + i + ' -> fps=' + exp.fps);
    assert(args[args.indexOf('-quality') + 1] === String(exp.quality), 'pendek profil ' + i + ' -> kualitas ' + exp.quality);
    const prof = Core.stickerProfile(i, 4);
    assert(prof.fps === exp.fps && prof.quality === exp.quality, 'stickerProfile(' + i + ', 4) cocok dengan tangga pendek');
  });
  expectedLong.forEach(function (exp, i) {
    const args = Core.buildStickerArgs({ kind: 'video', input: 'v.mp4', output: 'o.webp', durationSec: 9, profile: i });
    assert(args.join(' ').indexOf('fps=' + exp.fps + ',') >= 0, 'panjang profil ' + i + ' -> fps=' + exp.fps);
    assert(args[args.indexOf('-quality') + 1] === String(exp.quality), 'panjang profil ' + i + ' -> kualitas ' + exp.quality);
    const prof = Core.stickerProfile(i, 9);
    assert(prof.fps === exp.fps && prof.quality === exp.quality, 'stickerProfile(' + i + ', 9) cocok dengan tangga panjang');
  });
  // Tanpa durationSec, stickerProfile memakai tangga klip pendek (kompatibel).
  assert(Core.stickerProfile(0).fps === 24, 'stickerProfile(0) tanpa durasi -> tangga pendek (24 fps)');
  // Indeks tidak valid dijepit ke profil terdekat.
  const over = Core.buildStickerArgs({ kind: 'video', input: 'v.mp4', output: 'o.webp', durationSec: 4, profile: 99 });
  assert(over.join(' ').indexOf('fps=5,') >= 0 && over[over.indexOf('-quality') + 1] === '12', 'profil 99 dijepit ke profil terakhir pendek (fps 5, q12)');
  const overLong = Core.buildStickerArgs({ kind: 'video', input: 'v.mp4', output: 'o.webp', durationSec: 9, profile: 99 });
  assert(overLong.join(' ').indexOf('fps=5,') >= 0 && overLong[overLong.indexOf('-quality') + 1] === '15', 'profil 99 dijepit ke profil terakhir panjang (fps 5, q15)');
  const under = Core.buildStickerArgs({ kind: 'video', input: 'v.mp4', output: 'o.webp', durationSec: 4, profile: -3 });
  assert(under.join(' ').indexOf('fps=24,') >= 0 && under[under.indexOf('-quality') + 1] === '62', 'profil -3 dijepit ke profil 0 (fps 24, q62)');
  const noProfile = Core.buildStickerArgs({ kind: 'video', input: 'v.mp4', output: 'o.webp', durationSec: 4 });
  assert(noProfile.join(' ').indexOf('fps=24,') >= 0 && noProfile[noProfile.indexOf('-quality') + 1] === '62', 'tanpa profil -> profil 0');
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

console.log('\n=================================================');
console.log('HASIL: ' + passed + ' lulus, ' + failed + ' gagal, total ' + (passed + failed) + ' assertion');
if (failures.length) {
  console.log('GAGAL:\n - ' + failures.join('\n - '));
  process.exit(1);
}
console.log('SEMUA UJI LULUS ✔');
