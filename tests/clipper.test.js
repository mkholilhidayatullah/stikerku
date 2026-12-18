'use strict';
const Core = require('../assets/js/clipper-core.js');
const Panel = require('../../integrasi-stikerku-saluran/production/api/clipper.cjs');
let passed = 0, failed = 0;
function assert(c, label) { if (c) { passed++; console.log('  ✔ ' + label); } else { failed++; console.log('  ✘ ' + label); } }

assert(Core.validateInput({ url: 'https://youtu.be/x', start: 0, duration: 30 }) === null, 'tautan valid lolos');
assert(Core.validateInput({ url: 'bukan tautan', start: 0, duration: 30 }) !== null, 'tautan invalid ditolak');
assert(Core.validateInput({ hasFile: true, start: 0, duration: 45 }) === null, 'durasi saran momen 45 detik lolos');
assert(Core.validateInput({ hasFile: true, start: 0, duration: 90 }) !== null, 'durasi di atas 60 ditolak');
assert(Core.STYLES.length === 3, '3 gaya caption');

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

assert(Core.FONTS.length === 6 && Core.ANIMS.length === 6, '6 font + 6 animasi caption');
for (const f of Core.FONTS) {
  const ass = Panel.buildAss(words, 'karaoke', f.key, 'pop');
  assert(ass.includes('Style: Cap,' + Panel.FONTS[f.key].family + ','), 'ASS font ' + f.key);
}
assert(Panel.buildAss(words, 'karaoke', 'anton', 'pop').includes('\\fscx140'), 'animasi pop ada transform skala');
assert(Panel.buildAss(words, 'karaoke', 'anton', 'bounce').includes('\\fscx130'), 'animasi bounce ada keyframe');
assert(Panel.buildAss(words, 'karaoke', 'anton', 'slideup').includes('\\move(360,1045,360,980'), 'animasi slide-up ada move');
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

console.log('\n' + passed + ' lulus, ' + failed + ' gagal');
process.exit(failed ? 1 : 0);
