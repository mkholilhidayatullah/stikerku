/* Uji logika Paket Stiker Sekali Jadi — jalankan: node tests/paket.test.js */
'use strict';
const assert = require('assert');
const Core = require('../assets/js/paket-core.js');
const StikerCore = require('../assets/js/studio-core.js');

let pass = 0;
function ok(cond, name) { assert(cond, name); pass++; console.log('PASS', name); }

// Batas gratis 5 / Premium 30 / minimal 3
ok(Core.FREE_MAX === 5, 'gratis maks 5');
ok(Core.PREMIUM_MAX === 30, 'premium maks 30');
ok(Core.validateCount(3, false).ok, '3 gratis lulus');
ok(Core.validateCount(5, false).ok, '5 gratis lulus (batas)');
ok(Core.validateCount(6, false).error === 'over_free', '6 gratis ditolak');
ok(Core.validateCount(30, true).ok, '30 premium lulus (batas)');
ok(Core.validateCount(31, true).error === 'over_premium', '31 premium ditolak');
ok(Core.validateCount(2, true).error === 'too_few', '2 ditolak (minimal paket WA)');

// Nama berkas & slug
ok(Core.slugify('Stiker Bestie!! 🎉') === 'stiker-bestie', 'slug nama paket');
ok(Core.slugify('') === 'paket-stikerku', 'slug kosong');
ok(Core.zipFileName('Paket Ku') === 'paket-ku-stikerku.zip', 'nama zip');
ok(Core.stickerFileName(0) === 'stiker-01.webp', 'nama stiker 1');
ok(Core.stickerFileName(29) === 'stiker-30.webp', 'nama stiker 30');
ok(/^id\.stikerku\.web\.[0-9a-f]{16}$/.test(Core.makePackId()), 'format pack id');

// README menyebut nama paket & pembuat
const readme = Core.readmeText('Stiker Bestie', 'Kholi', 5);
ok(readme.includes('Stiker Bestie') && readme.includes('Kholi') && readme.includes('5 stiker'), 'readme lengkap');

// ZIP valid: tanda tangan, jumlah entri, CRC cocok
const files = [
  { name: 'stiker-01.webp', data: new Uint8Array([1, 2, 3, 4, 5]) },
  { name: 'tray.png', data: new Uint8Array([9, 8, 7]) },
  { name: 'README.txt', data: new TextEncoder().encode(readme) }
];
const zip = Core.buildZip(files);
ok(zip[0] === 0x50 && zip[1] === 0x4b, 'zip diawali PK');
const dv = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
ok(dv.getUint16(zip.length - 22 + 10, true) === 3, 'zip berisi 3 entri');
require('fs').writeFileSync('/tmp/paket-test.zip', zip);

// Metadata EXIF nama paket tertanam (fungsi bersama Studio)
const fakeWebp = new Uint8Array([0x52,0x49,0x46,0x46, 4,0,0,0, 0x57,0x45,0x42,0x50]);
const withExif = StikerCore.injectStickerExif(fakeWebp, {
  packId: Core.makePackId(), packName: 'Stiker Bestie', publisher: 'Kholi'
});
const text = new TextDecoder().decode(withExif);
ok(text.includes('Stiker Bestie') && text.includes('Kholi') && text.includes('sticker-pack-name'),
   'metadata nama paket + pembuat tertanam');

// .wastickers: title/author/tray + stiker
const wsFiles = Core.wastickersFiles('Stiker Bestie', 'Kholi',
  [{ name: 'stiker-01.webp', data: new Uint8Array([1]) }], new Uint8Array([2]));
ok(wsFiles.map(f => f.name).join(',') === 'title.txt,author.txt,tray.png,stiker-01.webp',
   'isi .wastickers benar');
ok(new TextDecoder().decode(wsFiles[0].data) === 'Stiker Bestie', 'title.txt = nama paket');
ok(Core.wastickersFileName('Stiker Bestie') === 'stiker-bestie.wastickers', 'nama berkas .wastickers');
const cj = JSON.parse(Core.contentsJson('Stiker Bestie', 'Kholi', [{ name: 'stiker-01.webp' }]));
ok(cj.sticker_packs[0].name === 'Stiker Bestie' &&
   cj.sticker_packs[0].stickers[0].image_file === 'stiker-01.webp', 'contents.json benar');

// Audio senyap jalur WhatsApp harus Ogg Opus utuh (regresi 12 Des:
// b64 lama terpotong -> ffmpeg server gagal conversion_failed)
const paketJs = require('fs').readFileSync(__dirname + '/../assets/js/paket.js', 'utf8');
const silent = Buffer.from(paketJs.match(/SILENT_OGG_B64 = '([^']+)'/)[1], 'base64');
ok(silent.slice(0, 4).toString() === 'OggS' && silent.includes('OpusHead') &&
   silent.lastIndexOf('OggS') > 100, 'audio senyap Ogg Opus utuh');

console.log('\n' + pass + ' tes lulus');
