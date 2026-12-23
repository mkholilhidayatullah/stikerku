/* Blokir berkas internal agar tidak ter-serve ke publik (ASM, 12 Des 2026;
 * hardening 23 Des 2026: folder audit/SQL baru + normalisasi jalur).
 * panel-patch/ = patch server panel, supabase/ + sql-pasang-17des/ = SQL
 * skema/admin, tests/ = berkas uji, folder audit = laporan audit,
 * docs/ + scripts/ = catatan & skrip internal. Bukan untuk pengunjung. */
const BLOCKED = [
  '/panel-patch/', '/supabase/', '/tests/', '/audit-20261213/',
  '/audit-sqli-20261223/', '/sql-pasang-17des/', '/docs/', '/scripts/',
];
/* Berkas sensitif di root: _redirects kalah dari aset statis yang ada,
 * jadi diblokir di middleware (/.gitignore terbukti masih 200 live
 * 23 Des 2026 sebelum baris ini). */
const BLOCKED_EXACT = new Set([
  '/.gitignore', '/.env', '/package.json', '/wp-config.php', '/config.php',
]);
const BLOCKED_SUFFIX = ['.sql', '.map'];

/* Samakan bentuk jalur sebelum dicocokkan: decode persen berulang
 * (mis. %73upabase, %252e), backslash -> slash, slash ganda diringkas,
 * huruf kecil. Tanpa ini varian ter-encode lolos dari startsWith. */
function normalizePath(pathname) {
  let p = String(pathname || '/');
  for (let i = 0; i < 3; i++) {
    try {
      const decoded = decodeURIComponent(p);
      if (decoded === p) break;
      p = decoded;
    } catch { break; }
  }
  p = p.replace(/\\/g, '/').replace(/\/{2,}/g, '/').toLowerCase();
  if (!p.startsWith('/')) p = '/' + p;
  return p;
}

export async function onRequest(context) {
  const { pathname } = new URL(context.request.url);
  const normalized = normalizePath(pathname);
  if (BLOCKED.some((prefix) => normalized.startsWith(prefix))
      || BLOCKED_EXACT.has(normalized)
      || normalized.startsWith('/.env.')
      || normalized.startsWith('/.git/')
      || BLOCKED_SUFFIX.some((suffix) => normalized.endsWith(suffix))) {
    return new Response('Tidak ditemukan.', {
      status: 404,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }
  return context.next();
}
