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

console.log('\n=================================================');
console.log('HASIL: ' + passed + ' lulus, ' + failed + ' gagal, total ' + (passed + failed) + ' assertion');
if (failures.length) {
  console.log('GAGAL:\n - ' + failures.join('\n - '));
  process.exit(1);
}
console.log('SEMUA UJI LULUS ✔');
