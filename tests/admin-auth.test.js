/* Tes perbaikan bug panel admin 16 Des 2026: header profil tampil
   (cache lokal) tetapi panel tetap gerbang login karena sesi hasil
   OAuth tidak terbaca setSession/getSession. Kontrak statis:
   token hash/backup disimpan manual + dipakai header Authorization,
   token kedaluwarsa tetap dicoba refresh, event login memicu
   pemeriksaan ulang, gerbang non-admin tetap ada. */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const js = fs.readFileSync(path.join(root, 'assets/js/admin.js'), 'utf8');
const html = fs.readFileSync(path.join(root, 'pages/admin.html'), 'utf8');

ok(js.includes('useFallbackToken'), 'fallback token ada');
ok(js.includes("Authorization: 'Bearer ' + token"), 'header Authorization manual dipasang');
ok(js.includes('persistSessionManually(at, rt)'), 'token hash disimpan manual');
ok(js.includes('stikerku_auth_backup'), 'cadangan sesi dibaca/ditulis');
ok(!js.includes('b.expires_at * 1000 > Date.now()'),
   'token kedaluwarsa tidak ditolak sebelum refresh dicoba');
ok(js.includes("event === 'SIGNED_IN'"), 'event login memicu cek ulang');
ok(js.includes("rpc('is_admin')"), 'panel tetap digerbang is_admin server');
ok(js.includes('Bukan area publik'), 'gerbang non-admin tetap ada');
ok(html.includes('admin.js?v=20261216-adminfix1'), 'versi aset admin dinaikkan');
new Function(js); // sintaks valid
ok(true, 'sintaks admin.js valid');
console.log(fails ? fails + ' GAGAL' : 'SEMUA LULUS');
process.exit(fails ? 1 : 0);
