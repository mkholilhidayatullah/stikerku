/* ============================================================================
 * STIKERKU.ID — Proxy file hasil unduhan Downloader (Cloudflare Pages Function)
 *
 * API unduh mengembalikan mediaUrl "/file/<token>". Tanpa proxy ini,
 * stikerku.pages.dev/file/<token> menjawab halaman HTML 404 sehingga yang
 * terunduh pengguna adalah halaman error, bukan videonya (bug laporan
 * 12 Des 2026). Proxy ini meneruskan ke Worker API, sama seperti /api/*,
 * agar browser tetap hanya bicara ke domain situs (operator seluler
 * memblokir *.workers.dev).
 * ========================================================================== */

const UPSTREAM = 'https://stikerku-api.mkholilhidayatullah.workers.dev';

export async function onRequest(context) {
  const { request } = context;
  const url = new URL(request.url);
  const target = UPSTREAM + url.pathname + url.search;
  const upstreamRes = await fetch(new Request(target, request));
  const headers = new Headers(upstreamRes.headers);
  headers.set('Access-Control-Allow-Origin', '*');
  return new Response(upstreamRes.body, {
    status: upstreamRes.status,
    statusText: upstreamRes.statusText,
    headers,
  });
}
