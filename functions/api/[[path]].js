/* ============================================================================
 * STIKERKU.ID — Proxy API lewat domain situs sendiri (Cloudflare Pages Function)
 *
 * Kenapa ada: sebagian operator seluler Indonesia memblokir/menekan domain
 * *.workers.dev, sehingga pengunjung paket data gagal terhubung ke API
 * ("Gagal terhubung ke server") walau situsnya sendiri terbuka normal.
 * Dengan proxy ini browser hanya bicara ke stikerku.pages.dev (domain yang
 * terbukti bisa dibuka), lalu Cloudflare meneruskannya ke Worker API.
 * ========================================================================== */

const UPSTREAM = 'https://stikerku-api.mkholilhidayatullah.workers.dev';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400',
};

export async function onRequest(context) {
  const { request } = context;
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS });
  }
  const url = new URL(request.url);
  const target = UPSTREAM + url.pathname + url.search;
  // Teruskan apa adanya: metode, header, dan body (unggahan besar mengalir).
  const upstreamRes = await fetch(new Request(target, request));
  const headers = new Headers(upstreamRes.headers);
  for (const [k, v] of Object.entries(CORS)) headers.set(k, v);
  return new Response(upstreamRes.body, {
    status: upstreamRes.status,
    statusText: upstreamRes.statusText,
    headers,
  });
}
