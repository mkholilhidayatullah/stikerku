/* Blokir berkas internal agar tidak ter-serve ke publik (ASM, 12 Des 2026).
 * panel-patch/ = patch server panel, supabase/ = SQL skema/admin,
 * tests/ = berkas uji. Semuanya bukan untuk pengunjung situs. */
const BLOCKED = ['/panel-patch/', '/supabase/', '/tests/', '/audit-20261213/'];

export async function onRequest(context) {
  const { pathname } = new URL(context.request.url);
  if (BLOCKED.some((prefix) => pathname.startsWith(prefix))) {
    return new Response('Tidak ditemukan.', {
      status: 404,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }
  return context.next();
}
