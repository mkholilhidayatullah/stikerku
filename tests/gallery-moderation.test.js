'use strict';
/* Uji statis moderasi galeri: SQL admin-only, proxy menyaring, UI admin. */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
let pass = 0, fail = 0;
function assert(cond, label) {
  if (cond) { pass++; console.log('  ✔ ' + label); }
  else { fail++; console.log('  ✘ ' + label); }
}
const sql = read('supabase/gallery-moderation.sql');
assert(sql.includes('create table if not exists public.gallery_hidden'), 'tabel gallery_hidden');
assert((sql.match(/perform public\.assert_admin\(\)/g) || []).length >= 3, 'hide/unhide/list assert_admin');
assert(sql.includes('revoke all on public.gallery_hidden from anon, authenticated'), 'RLS revoke publik');
assert(sql.includes('gallery_hidden_ids'), 'RPC daftar tersembunyi untuk proxy');
const fn = read('functions/api/[[path]].js');
assert(fn.includes('gallery_hidden_ids'), 'proxy membaca daftar tersembunyi');
assert(fn.includes('hidden.has(galleryFileMatch[1])'), 'proxy menolak berkas tersembunyi');
assert(fn.includes('!hidden.has(it.id)'), 'proxy menyaring daftar galeri');
assert(fn.includes('requesterIsAdmin'), 'pratinjau admin terverifikasi server');
const admin = read('assets/js/admin.js');
assert(admin.includes('admin_hide_gallery') && admin.includes('admin_unhide_gallery'), 'UI hapus + pulihkan');
assert(admin.includes('admin_list_hidden_gallery'), 'UI daftar tersembunyi');
const html = read('pages/admin.html');
assert(html.includes('Moderasi Galeri') && html.includes('admin-gallery-grid'), 'bagian moderasi di panel');
console.log(`\n${pass} lulus, ${fail} gagal`);
process.exit(fail ? 1 : 0);
