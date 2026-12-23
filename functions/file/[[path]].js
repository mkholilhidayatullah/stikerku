/* ============================================================================
 * STIKERKU.ID — Proxy file hasil unduhan Downloader (Cloudflare Pages Function)
 *
 * API unduh mengembalikan mediaUrl "/file/<token>". Tanpa proxy ini,
 * stikerku.pages.dev/file/<token> menjawab halaman HTML 404 sehingga yang
 * terunduh pengguna adalah halaman error, bukan videonya (bug laporan
 * 12 Des 2026). Proxy ini meneruskan ke Worker API, sama seperti /api/*,
 * agar browser tetap hanya bicara ke domain situs (operator seluler
 * memblokir *.workers.dev).
 *
 * "/file/edge?u=<url>&name=<nama>" (12 Des 2026): streaming hasil jalur
 * tepi Downloader X & Instagram. HANYA host CDN platform yang diizinkan
 * (video.twimg.com, *.cdninstagram.com, *.fbcdn.net) agar tidak menjadi
 * open proxy.
 * ========================================================================== */

const UPSTREAM = 'https://stikerku-api.mkholilhidayatullah.workers.dev';

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ' +
  '(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

function hostAllowed(host) {
  return (
    host === 'video.twimg.com' ||
    host === 'pbs.twimg.com' ||
    /(^|\.)cdninstagram\.com$/.test(host) ||
    /(^|\.)fbcdn\.net$/.test(host)
  );
}

export async function onRequest(context) {
  const { request } = context;
  const url = new URL(request.url);

  // Hardening 23 Des 2026: unduhan hanya GET/HEAD, dan jalur traversal
  // ter-encode (mis. /file/%2e%2e%2fapi/...) tidak boleh diteruskan ke
  // upstream yang mungkin men-decode-nya jadi jalur API lain.
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response('Metode tidak diizinkan.', {
      status: 405, headers: { Allow: 'GET, HEAD' },
    });
  }
  if (/%2e|%5c|\.\.|\\/i.test(url.pathname)) {
    return new Response('Jalur tidak valid.', { status: 400 });
  }

  if (url.pathname === '/file/edge') {
    const media = url.searchParams.get('u') || '';
    const name = (url.searchParams.get('name') || 'stikerku-video.mp4')
      .replace(/[^\w.\- ]+/g, '_')
      .slice(0, 80);
    let mediaUrl;
    try {
      mediaUrl = new URL(media);
    } catch {
      return new Response('Tautan unduh tidak valid.', { status: 400 });
    }
    if (mediaUrl.protocol !== 'https:' || !hostAllowed(mediaUrl.hostname)) {
      return new Response('Sumber media tidak diizinkan.', { status: 403 });
    }
    const range = request.headers.get('Range');
    // Redirect manual + validasi host tiap hop (audit 13 Des 2026).
    let upstreamRes = null; let cur = mediaUrl.toString();
    for (let hop = 0; hop < 4; hop++) {
      const u = new URL(cur);
      if (u.protocol !== 'https:' || !hostAllowed(u.hostname)) {
        return new Response('Sumber media tidak diizinkan.', { status: 403 });
      }
      upstreamRes = await fetch(cur, {
        headers: { 'User-Agent': BROWSER_UA, ...(range ? { Range: range } : {}) },
        redirect: 'manual',
      });
      if (upstreamRes.status >= 300 && upstreamRes.status < 400 && upstreamRes.headers.get('location')) {
        cur = new URL(upstreamRes.headers.get('location'), cur).toString();
        try { if (upstreamRes.body) await upstreamRes.body.cancel(); } catch { /* abaikan */ }
        continue;
      }
      break;
    }
    if (!upstreamRes.ok || !upstreamRes.body) {
      return new Response(
        'Sumber media menolak permintaan (HTTP ' + upstreamRes.status +
          '). Buat ulang unduhannya dari halaman Downloader ya.',
        { status: 502 }
      );
    }
    const headers = new Headers();
    const upType = (upstreamRes.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    const SAFE_TYPES = new Set(['video/mp4','video/quicktime','video/webm','image/jpeg','image/png','image/webp']);
    headers.set('Content-Type', SAFE_TYPES.has(upType) ? upType : 'application/octet-stream');
    headers.set('X-Content-Type-Options', 'nosniff');
    headers.set(
      'Content-Disposition',
      `attachment; filename="${name.replace(/"/g, '')}"`
    );
    headers.set('Cache-Control', 'no-store');
    headers.set('Access-Control-Allow-Origin', '*');
    const len = upstreamRes.headers.get('content-length');
    if (len) headers.set('Content-Length', len);
    const cr = upstreamRes.headers.get('content-range');
    if (cr) headers.set('Content-Range', cr);
    headers.set('Accept-Ranges', 'bytes');
    return new Response(request.method === 'HEAD' ? null : upstreamRes.body, {
      status: upstreamRes.status === 206 ? 206 : 200,
      headers,
    });
  }

  const target = UPSTREAM + url.pathname + url.search;
  // HEAD & Range diteruskan apa adanya (unduhan bisa dilanjutkan /
  // dicek ukurannya tanpa mengunduh ulang dari awal).
  let upstreamRes;
  // Ulangi sekali bila 5xx (mux panel kadang gagal percobaan pertama,
  // teramati 17 Des 2026) — hanya GET, sebelum body terkirim.
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      upstreamRes = await fetch(new Request(target, request));
    } catch {
      if (attempt === 2) return new Response('Layanan unduh sedang gangguan sebentar. Coba lagi beberapa menit lagi ya.', { status: 502 });
      continue;
    }
    if (upstreamRes.status >= 500 && attempt < 2 && request.method === 'GET') {
      try { if (upstreamRes.body) await upstreamRes.body.cancel(); } catch { /* abaikan */ }
      continue;
    }
    break;
  }
  if (upstreamRes.status >= 520 && upstreamRes.status <= 530) {
    return new Response('Layanan unduh sedang gangguan sebentar. Coba lagi beberapa menit lagi ya.', { status: 502 });
  }
  // Upstream 5xx berupa halaman HTML (mis. 502 Bad gateway Cloudflare
  // saat panel gagal mengalirkan file YouTube, teramati 17 Des 2026)
  // TIDAK boleh diteruskan apa adanya: pengguna mengunduh halaman
  // error sebagai .mp4. Balas teks ramah 502.
  if (upstreamRes.status >= 500 &&
      (upstreamRes.headers.get('content-type') || '').includes('text/html')) {
    try { if (upstreamRes.body) await upstreamRes.body.cancel(); } catch { /* abaikan */ }
    return new Response('File gagal diambil dari server. Buat ulang unduhannya dari halaman Downloader ya.', { status: 502 });
  }
  const headers = new Headers(upstreamRes.headers);
  headers.set('Access-Control-Allow-Origin', '*');
  headers.set('X-Content-Type-Options', 'nosniff');
  // Jangan iklankan Range bila upstream tidak mendukungnya (panel lama
  // mengabaikan Range): DownloadManager Android yang mencoba resume
  // bisa gagal dan file hasil unduhan hilang/tidak dapat diakses.
  if (!upstreamRes.headers.get('accept-ranges')) headers.delete('Accept-Ranges');
  headers.set('Access-Control-Expose-Headers', 'Content-Length, Content-Range, Accept-Ranges');
  return new Response(request.method === 'HEAD' ? null : upstreamRes.body, {
    status: upstreamRes.status,
    statusText: upstreamRes.statusText,
    headers,
  });
}
