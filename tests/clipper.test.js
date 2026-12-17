'use strict';
const Core = require('../assets/js/clipper-core.js');
const Panel = require('../../integrasi-stikerku-saluran/production/api/clipper.cjs');
let passed = 0, failed = 0;
function assert(c, label) { if (c) { passed++; console.log('  ✔ ' + label); } else { failed++; console.log('  ✘ ' + label); } }

assert(Core.validateInput({ url: 'https://youtu.be/x', start: 0, duration: 30 }) === null, 'tautan valid lolos');
assert(Core.validateInput({ url: 'bukan tautan', start: 0, duration: 30 }) !== null, 'tautan invalid ditolak');
assert(Core.validateInput({ hasFile: true, start: 0, duration: 45 }) !== null, 'durasi di luar 15/30/60 ditolak');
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

console.log('\n' + passed + ' lulus, ' + failed + ' gagal');
process.exit(failed ? 1 : 0);
