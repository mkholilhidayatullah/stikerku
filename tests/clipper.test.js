'use strict';
const Core = require('../assets/js/clipper-core.js');
const Panel = require('../../integrasi-stikerku-saluran/production/api/clipper.cjs');
let passed = 0, failed = 0;
function assert(c, label) { if (c) { passed++; console.log('  ✔ ' + label); } else { failed++; console.log('  ✘ ' + label); } }

assert(Core.validateInput({ url: 'https://youtu.be/x', start: 0, duration: 30 }) === null, 'tautan valid lolos');
assert(Core.validateInput({ url: 'bukan tautan', start: 0, duration: 30 }) !== null, 'tautan invalid ditolak');
assert(Core.validateInput({ hasFile: true, start: 0, duration: 45 }) === null, 'durasi saran momen 45 detik lolos');
assert(Core.validateInput({ hasFile: true, start: 0, duration: 90 }) !== null, 'durasi di atas 60 ditolak');
assert(Core.STYLES.length === 13, '13 gaya caption ala Opus');

const old = [{ w: 'halo', start: 0, end: 0.5 }, { w: 'dunia', start: 0.5, end: 1 }];
const fixed = Core.applyCorrection(old, 'halo semua', 10);
assert(fixed[1].w === 'semua' && fixed[1].start === 0.5, 'koreksi jumlah kata sama pertahankan timestamp');
const redist = Core.applyCorrection(old, 'satu dua tiga empat', 8);
assert(redist.length === 4 && redist[3].end === 8, 'koreksi beda jumlah bagi rata durasi');

const words = Panel.distributeWords('halo dunia apa kabar', 4);
assert(words.length === 4 && words[0].start === 0 && words[3].end === 4, 'panel distributeWords rata');
for (const key of Object.keys(Panel.STYLES)) {
  const ass = Panel.buildAss(words, key);
  assert(ass.includes('PlayResX: 720') && ass.includes('Dialogue:'), 'ASS gaya ' + key + ' terbentuk');
}
assert(Panel.buildAss([{ w: 'a{b}\\c', start: 0, end: 1 }], 'karaoke').includes('abc'), 'ASS escape kurung/backslash');
assert(Panel.reframeFilter('crop').includes('crop=720:1280'), 'reframe crop 720x1280');
assert(Panel.reframeFilter('utuh').includes('gblur'), 'reframe utuh latar blur');

const boundary = '----testboundary';
const body = Buffer.concat([
  Buffer.from('--' + boundary + '\r\nContent-Disposition: form-data; name="start"\r\n\r\n5\r\n'),
  Buffer.from('--' + boundary + '\r\nContent-Disposition: form-data; name="video"; filename="a.mp4"\r\nContent-Type: video/mp4\r\n\r\n'),
  Buffer.from([0, 1, 2, 3, 255]),
  Buffer.from('\r\n--' + boundary + '--\r\n'),
]);
const parsed = Panel.parseMultipart(body, boundary);
assert(parsed.fields.start === '5' && parsed.file.data.length === 5, 'multipart field+berkas biner utuh');

assert(Core.FONTS.length === 6 && Core.ANIMS.length === 10, '6 font + 10 animasi caption');
for (const f of Core.FONTS) {
  const ass = Panel.buildAss(words, 'karaoke', f.key, 'pop');
  assert(ass.includes('Style: Cap,' + Panel.FONTS[f.key].family + ','), 'ASS font ' + f.key);
}
assert(Panel.buildAss(words, 'karaoke', 'anton', 'pop').includes('\\fscx140'), 'animasi pop ada transform skala');
assert(Panel.buildAss(words, 'karaoke', 'anton', 'bounce').includes('\\fscx130'), 'animasi bounce ada keyframe');
assert(Panel.buildAss(words, 'karaoke', 'anton', 'slideup').includes('\\move(360,1050,360,986'), 'animasi slide-up ada move');
assert(Panel.buildAss(words, 'karaoke', 'anton', 'zoom').includes('\\fscx165'), 'animasi zoom hook ada skala besar');
assert(!Panel.buildAss(words, 'karaoke', 'anton', 'tetap').includes('\\t('), 'animasi tetap tanpa transform');
assert(Panel.buildAss(words, 'karaoke', 'ngawur', 'ngawur').includes('Style: Cap,Anton,'), 'font/animasi ngawur jatuh ke default');

/* --- Saran momen, reframe, hapus jeda, hook/hashtag --- */
assert(Core.REFRAMES.map(r => r.key).join() === 'crop,face,blur', 'reframe crop/face/blur');
assert(Core.normalizeReframe('utuh') === 'blur' && Core.normalizeReframe('ngawur') === 'crop', 'reframe lama/ngawur dipetakan aman');
assert(Core.legacyMode('blur') === 'utuh' && Core.legacyMode('face') === 'crop', 'mode lama panel dari reframe');

const moments = Core.normalizeMoments([
  { start: 65, duration: 30, score: 72, reasons: ['hook kuat'], hook: 'Judul A', hashtags: ['fyp', '#viral'] },
  { start: 5, duration: 23, score: 140, reasons: 'emosi tinggi', hook: 'Judul B', hashtags: '#FYP #fyp' },
  { start: -1, duration: 30, score: 99 },
  { start: 10, duration: 0, score: 99 },
  'rusak',
]);
assert(moments.length === 2 && moments[0].hook === 'Judul B', 'momen rusak dibuang, urut skor tertinggi');
assert(moments[0].score === 100 && moments[0].reasons[0] === 'emosi tinggi', 'skor dijepit 100, alasan string jadi array');
assert(moments[0].hashtags.join() === '#FYP', 'hashtag dinormalisasi + dedupe');
assert(Core.momentRangeLabel(moments[1]) === '01:05–01:35 (30 detik)', 'label rentang momen mm:ss');
assert(Core.normalizeMoments(null).length === 0, 'moments kosong aman');

assert(Core.hookCopyText('Hook seru!', ['fyp', '#viral']) === 'Hook seru!\n\n#fyp #viral', 'hook+hashtag siap salin');
assert(Core.hookCopyText('', []) === '', 'hook kosong tidak menghasilkan teks');

const payload = Core.buildRenderPayload({
  words, style: 'karaoke', reframe: 'face', removeSilence: true,
  font: 'anton', anim: 'pop', start: 65, duration: 23,
  hookTitle: 'Hook', hashtags: ['fyp'],
});
assert(payload.reframe === 'face' && payload.removeSilence === true, 'render kirim reframe+removeSilence');
assert(payload.mode === 'crop' && payload.start === 65 && payload.duration === 23, 'render mode lama + rentang momen');
assert(Core.buildRenderPayload({ reframe: 'blur' }).removeSilence === false, 'removeSilence default mati di payload');

/* --- Caption + bagikan per platform --- */
assert(Core.PLATFORMS.map(p => p.key).join() === 'tiktok,shorts,reels,facebook', 'platform tiktok/shorts/reels/facebook');
const manyTags = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k'];
assert((Core.platformCaption('tiktok', 'Hook', manyTags).match(/#/g) || []).length === 5, 'caption TikTok maks 5 hashtag');
assert(Core.platformCaption('shorts', 'Hook', ['fyp']).includes('#Shorts'), 'caption Shorts wajib #Shorts');
assert((Core.platformCaption('facebook', 'Hook', manyTags).match(/#/g) || []).length === 3, 'caption FB ringkas 3 hashtag');
assert((Core.platformCaption('reels', 'Hook', manyTags).match(/#/g) || []).length === 10, 'caption IG Reels maks 10 hashtag');
assert(Core.platformCaption('ngawur', 'Hook', ['fyp']).startsWith('Hook'), 'platform ngawur jatuh ke TikTok');

/* --- Kontrak statis UI --- */
const fs = require('fs');
const path = require('path');
const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
const clipHtml = read('pages/clipper.html');
const clipJs = read('assets/js/clipper.js');
const indexHtml = read('index.html');
for (const id of ['clip-moments', 'clip-moment-list', 'clip-reframe', 'clip-remove-silence', 'clip-hook', 'clip-hook-copy', 'clip-caption-platform', 'clip-caption-copy']) {
  assert(clipHtml.includes('id="' + id + '"'), 'HTML ada #' + id);
}
for (const v of ['value="crop"', 'value="face"', 'value="blur"']) {
  assert(clipHtml.includes(v), 'pilihan reframe ' + v);
}
for (const p of ['tiktok', 'shorts', 'reels', 'facebook']) {
  assert(clipHtml.includes('data-platform="' + p + '"'), 'tombol bagikan ' + p);
}
assert(!clipHtml.includes('clip-sticker'), 'tombol stiker tidak ditekankan di hasil');
assert(clipHtml.includes('9:16') && clipHtml.includes('MP4'), 'format aman 9:16 MP4 disebut');
assert(clipJs.includes('j.moments') && clipJs.includes('j.hookTitle') && clipJs.includes('j.hashtags'), 'status job moments/hookTitle/hashtags dibaca');
assert(clipJs.includes('buildRenderPayload') && clipJs.includes('removeSilence'), 'render kirim reframe+removeSilence');
assert(clipJs.includes('navigator.canShare') && clipJs.includes('navigator.share'), 'Web Share API dipakai bila ada');
assert(clipJs.includes('fallbackDownload') && clipJs.includes('copyText(caption'), 'fallback unduh+salin caption');
assert(indexHtml.includes('href="pages/clipper.html"'), 'Beranda menautkan Clipper');
assert(indexHtml.includes('pages/studio.html') && indexHtml.includes('pages/downloader.html') && indexHtml.includes('pages/premium.html'), 'kartu fitur lama Beranda tetap ada');

/* --- Opus: resep/genre/rasio/layout/hook/brand/SRT --- */
assert(Core.RECIPES.length === 6 && Core.recipeByKey('gaming').set.layout === 'gameplay', '6 resep bawaan, gaming=gameplay');
assert(Core.GENRES.length === 15 && Core.LANGUAGES.length === 10, '15 genre + 10 bahasa');
assert(Core.RATIOS.map(r => r.key).join() === '9:16,4:5,1:1,16:9', 'rasio 9:16/4:5/1:1/16:9');
assert(Core.LAYOUTS.length === 7 && Core.layoutToReframe('terpisah') === 'crop', '7 tata letak');
assert(Core.creditSummary({ premium: true, duration: 60, ratio: '4:5' }).includes('tanpa watermark'), 'ringkasan kredit premium');
for (const key of Object.keys(Panel.STYLES)) {
  assert(Panel.buildAss(words, key, 'anton', 'pop', { width: 720, height: 900, hookText: 'Hook seru', hookStyle: 'pernyataan' }).includes('PlayResY: 900'), 'ASS 4:5 gaya ' + key);
}
assert(Panel.buildAss(words, 'neon', 'anton', 'glitch', { hookText: 'Rahasia viral', hookStyle: 'klasik' }).includes('RAHASIA VIRAL'), 'hook dibakar di ASS');
assert(!Panel.buildAss(words, 'neon', 'anton', 'pop', { captions: false, hookText: 'H', hookStyle: 'klasik' }).includes(',Cap,'), 'caption mati, hook tetap');
for (const layout of Panel.LAYOUTS) {
  const chain = Panel.reframeChain('0:v', 'crop', { layout, width: 720, height: 1280 });
  assert(chain.includes('[v0]'), 'layout ' + layout + ' terbentuk');
}
assert(Panel.reframeChain('0:v', 'crop', { layout: 'gameplay', width: 720, height: 1280 }).includes('vstack'), 'gameplay bertumpuk');
assert(Panel.parseSrt('1\n00:01:00,000 --> 00:01:02,000\nhalo dunia\n', 60, 15).length === 2, 'SRT diparse ke rentang');
assert(Panel.applyWordRules([{ w: 'kari', start: 0, end: 1 }], '', 'kari=Kari')[0].w === 'Kari', 'kosakata merek diterapkan');
assert(Panel.applyWordRules([{ w: 'rahasia', start: 0, end: 1 }], 'rahasia', '')[0].w === 'r***', 'kata disensor');
assert(Panel.emojiWords([{ w: 'uang', start: 0, end: 1 }])[0].w.includes('💰'), 'emoji otomatis kata kunci');
const genreMoment = Panel.scoreMoments({ words: Panel.distributeWords('cara promo gratis klik sekarang', 10), duration: 10, genre: 'pemasaran', prompt: 'promo gratis' })[0];
assert(genreMoment && genreMoment.reasons.some(r => r.includes('genre')), 'skor momen dipengaruhi genre+prompt');
assert(Panel.makeHashtags(words, 6, 'podcast')[0] === '#podcast', 'hashtag genre di depan');
for (const id of ['clip-recipes', 'clip-end', 'clip-language', 'clip-genre', 'clip-srt', 'clip-prompt', 'clip-ratio', 'clip-layout', 'clip-style-cards', 'clip-hook-cards', 'clip-brand', 'clip-censor', 'clip-vocab', 'clip-preview', 'clip-summary', 'clip-history']) {
  assert(clipHtml.includes('id="' + id + '"'), 'HTML Opus ada #' + id);
}
assert(clipHtml.includes('20261218-loading1') && !clipHtml.includes('20261218-viral1'), 'aset loading1 terpasang, viral1 diganti');

/* --- Polish cepat1: progres % + ETA, polling adaptif, skeleton, safe-area --- */
assert(Core.clampProgress(140) === 100 && Core.clampProgress(-5) === 0 && Core.clampProgress('x') === null, 'progres dijepit 0-100');
assert(Core.monotonicProgress(60, 40) === 60 && Core.monotonicProgress(60, 75) === 75, 'progres tidak mundur dalam satu fase');
assert(Core.progressStage(5) === 'Menyiapkan video' && Core.progressStage(70) === 'Render caption', 'label tahap progres');
assert(Core.progressStage(50, 'menunggu_koreksi').includes('koreksi') && Core.progressStage(100, 'ready') === 'Selesai', 'tahap status terminal/koreksi');
const etaSamples = [{ t: 0, progress: 10 }, { t: 10000, progress: 30 }];
assert(Core.estimateEtaSeconds(etaSamples, 10000) === 35, 'ETA dari laju persen nyata (2%/dtk, sisa 70)');
assert(Core.estimateEtaSeconds([{ t: 0, progress: 10 }], 0) === null, 'ETA belum cukup data = null');
assert(Core.estimateEtaSeconds(etaSamples, 10000 + 30000) === null, 'ETA persen mandek lama = null (jujur)');
assert(Core.estimateEtaSeconds([{ t: 0, progress: 100 }], 0) === 0, 'ETA selesai = 0');
assert(Core.formatEta(45) === '± 45 dtk lagi' && Core.formatEta(90) === '± 1 mnt 30 dtk lagi' && Core.formatEta(null) === '', 'format ETA Indonesia');
assert(Core.nextPollDelay({ status: 'ready' }) === 0 && Core.nextPollDelay({ status: 'menunggu_koreksi' }) === 0, 'polling berhenti di status terminal');
assert(Core.nextPollDelay({ hidden: true, progress: 95 }) === 15000, 'polling tab tersembunyi hemat 15 dtk');
assert(Core.nextPollDelay({ errorStreak: 1 }) === 3000 && Core.nextPollDelay({ errorStreak: 3 }) === 12000 && Core.nextPollDelay({ errorStreak: 9 }) === 20000, 'polling error backoff berlipat maks 20 dtk');
assert(Core.nextPollDelay({ progress: 95 }) < Core.nextPollDelay({ progress: 40 }), 'polling makin rapat saat hampir selesai');
assert(Core.nextPollDelay({ progress: 40, unchangedStreak: 4 }) > Core.nextPollDelay({ progress: 40 }), 'polling persen mandek makin renggang');
const safe916 = Core.previewSafeArea('9:16');
assert(safe916.captionBottom > safe916.bottom && safe916.right > safe916.left, 'safe-area 9:16 caption di atas zona UI, kanan rel tombol');
assert(Core.previewSafeArea('ngawur').right === safe916.right, 'safe-area rasio ngawur jatuh ke 9:16');
assert(Core.previewAnimClass('bounce') === 'clip-anim-bounce' && Core.previewAnimClass('ngawur') === 'clip-anim-pop', 'kelas animasi pratinjau + fallback');
assert(Core.previewCaptionColors('mono').base === '#111' && Core.previewCaptionColors('kotak').base === '#ffffff', 'warna dasar caption ikut terang/gelap latar gaya');
assert(Core.isLightColor('#fff') && !Core.isLightColor('#111'), 'deteksi warna terang');
for (const id of ['clip-progress', 'clip-progress-stage', 'clip-progress-pct', 'clip-progress-eta', 'clip-bar-fill', 'clip-skeleton', 'clip-safe-area']) {
  assert(clipHtml.includes('id="' + id + '"'), 'HTML polish ada #' + id);
}
assert(clipHtml.includes('role="progressbar"') && clipHtml.includes('prefers-reduced-motion'), 'progressbar aksesibel + hormati gerak dikurangi');
assert(clipJs.includes('nextPollDelay') && clipJs.includes('visibilitychange') && clipJs.includes('AbortController'), 'polling adaptif + jeda tab tersembunyi + timeout fetch');
assert(!clipJs.includes('setInterval(poll'), 'polling bukan setInterval tetap');
assert(clipJs.includes('estimateEtaSeconds') && clipJs.includes('formatEta') && clipJs.includes('showSkeleton'), 'ETA + skeleton terpasang di UI');
assert(clipHtml.includes('position:fixed') && clipHtml.includes('clip-spinner'), 'panel progres melayang + spinner terlihat di HP');
assert(clipJs.includes('j.etaSec') && clipJs.includes('j.phase') && clipJs.includes('setBusy(true)'), 'ETA/tahap server dipakai + tombol sibuk sejak klik');
assert(clipJs.includes('previewSafeArea') && clipJs.includes('previewAnimClass') && clipJs.includes('clip-pv-word'), 'pratinjau safe-area + animasi + kata aktif');
assert(clipJs.indexOf('var duration = effectiveDuration();') < clipJs.indexOf('Core.validateInput({'), 'durasi dihitung sebelum validasi (bug hoisting lama)');

/* --- Multi-clip skor viral --- */
assert(Core.viralLabel(92).includes('Sangat') && Core.scoreTier(92) === 'api', 'label/tier skor viral tinggi');
const batchPayload = Core.buildBatchRenderPayload({ words, clips: [
  { start: 30, duration: 15, score: 61, hook: 'B', reasons: ['x'], hashtags: ['fyp'] },
  { start: 0, duration: 15, score: 92, hook: 'A', reasons: ['hook kuat'], hashtags: ['viral'] },
]});
assert(batchPayload.clips.length === 2 && batchPayload.clips[0].score === 92, 'payload batch urut skor viral');
assert(batchPayload.start === undefined && batchPayload.clips[0].reasons[0] === 'hook kuat', 'payload batch tanpa start tunggal, alasan ikut');
const batchClips = Core.normalizeClips([
  { rank: 2, score: 61, status: 'ready', fileUrl: '/f?clip=1', hook: 'B' },
  { rank: 1, viralScore: 92, status: 'ready', fileUrl: '/f?clip=0', hook: 'A' },
]);
assert(batchClips[0].score === 92 && batchClips[0].viralLabel.includes('Sangat'), 'hasil batch dinormalisasi urut skor');
for (const id of ['clip-count', 'clip-analysis', 'clip-batch-result', 'clip-batch-list']) {
  assert(clipHtml.includes('id="' + id + '"'), 'HTML multi-clip ada #' + id);
}
assert(clipJs.includes('buildBatchRenderPayload') && clipJs.includes('renderBatch(j.clips)'), 'UI render batch + hasil batch');
assert(clipJs.includes('selectedMoments') && clipJs.includes('skor viral'), 'UI kartu momen berskor viral bisa dipilih');
assert(Panel.viralLabel(85).includes('Sangat') && Panel.MAX_BATCH_CLIPS === 5, 'panel label viral + maks batch 5');
const viralMoments = Panel.scoreMoments({ words: Panel.distributeWords('pembuka datar saja ternyata rahasia cuan jangan berhenti belajar konsisten posting penutup datar saja', 60), duration: 60, maxDuration: 15 });
assert(viralMoments[0].viralScore === viralMoments[0].score && viralMoments[0].rank === 1, 'momen panel membawa viralScore+rank');

console.log('\n' + passed + ' lulus, ' + failed + ' gagal');
process.exit(failed ? 1 : 0);
