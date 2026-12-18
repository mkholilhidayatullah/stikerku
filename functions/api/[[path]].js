/* ============================================================================
 * STIKERKU.ID — Proxy API lewat domain situs sendiri (Cloudflare Pages Function)
 *
 * Kenapa ada: sebagian operator seluler Indonesia memblokir/menekan domain
 * *.workers.dev, sehingga pengunjung paket data gagal terhubung ke API
 * ("Gagal terhubung ke server") walau situsnya sendiri terbuka normal.
 * Dengan proxy ini browser hanya bicara ke stikerku.pages.dev (domain yang
 * terbukti bisa dibuka), lalu Cloudflare meneruskannya ke Worker API.
 *
 * Jalur tepi (edge) Downloader X & Instagram (12 Des 2026):
 * yt-dlp di panel server ditolak kedua platform itu (IP datacenter /
 * guest-token GraphQL rapuh) sehingga /api/download membalas 502 untuk
 * X & Instagram, sementara TikTok/YouTube jalan. Untuk dua platform ini
 * media publik diselesaikan langsung di tepi Cloudflare:
 *  - X: endpoint syndication publik resmi embed X
 *    (cdn.syndication.twimg.com/tweet-result) -> varian MP4 video.twimg.com.
 *  - Instagram: halaman embed komunitas uuinstagram -> og:video yang
 *    mengarah ke CDN Instagram (scontent.cdninstagram.com).
 * Tanpa akun/cookies siapa pun, hanya konten publik. Bila jalur tepi
 * gagal, permintaan diteruskan ke panel seperti biasa (yt-dlp), dan UI
 * menampilkan pesan jujur + cadangan Bot WhatsApp bila tetap gagal.
 * Hasil tepi dikembalikan sebagai mediaUrl "/file/edge?u=..." yang
 * di-streaming functions/file dengan allowlist host CDN (bukan open proxy).
 * ========================================================================== */

const UPSTREAM = 'https://stikerku-api.mkholilhidayatullah.workers.dev';

/* CORS dibatasi ke situs kita sendiri (12 Des 2026): dulu '*', sehingga
 * situs mana pun bisa memanggil API dari browser pengunjungnya (abuse
 * antrean/kuota). Situs cadangan GitHub Pages tetap diizinkan. */
const ALLOWED_ORIGINS = new Set([
  'https://stikerku.pages.dev',
  'https://mkholilhidayatullah.github.io',
]);
function corsHeaders(request) {
  const origin = request.headers.get('Origin') || '';
  const h = {
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Idempotency-Key, Authorization',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
  if (ALLOWED_ORIGINS.has(origin)) h['Access-Control-Allow-Origin'] = origin;
  return h;
}

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ' +
  '(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const SEC = { 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'SAMEORIGIN', 'Referrer-Policy': 'strict-origin-when-cross-origin' };
function json(status, obj, cors) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...SEC, ...(cors||{}) },
  });
}

function sanitizeFilename(title, platformKey, ext) {
  let base = String(title || '')
    .replace(/[\\/:*?"<>|#%&{}$!'@+=`~]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);
  if (!base) base = `stikerku-${platformKey}-${Date.now()}`;
  return `${base}.${ext}`;
}

function edgeResult(platform, title, mediaUrl, ext, kind, cors) {
  const filename = sanitizeFilename(title, platform, ext);
  return json(200, {
    ok: true,
    platform,
    title,
    filename,
    kind,
    mediaUrl:
      '/file/edge?u=' + encodeURIComponent(mediaUrl) +
      '&name=' + encodeURIComponent(filename),
    expiresInSec: 300,
  }, cors);
}

/* ------------------------------------------------------------------ X --- */
// Token syndication diturunkan dari ID postingan (cara yang sama dengan
// embed resmi X dan fallback internal yt-dlp).
function syndicationToken(id) {
  return ((Number(id) / 1e15) * Math.PI)
    .toString(36)
    .replace(/(0+|\.)/g, '');
}

async function resolveX(url, cors) {
  const m = url.pathname.match(/\/status(?:es)?\/(\d+)/);
  if (!m) return null;
  const id = m[1];
  const api =
    'https://cdn.syndication.twimg.com/tweet-result?id=' + id +
    '&lang=en&token=' + syndicationToken(id);
  const res = await fetch(api, {
    headers: { 'User-Agent': BROWSER_UA, Accept: 'application/json' },
  });
  if (!res.ok) return null;
  const data = await res.json().catch(() => null);
  if (!data || data.__typename === 'TweetTombstone') return null;

  const media = []
    .concat(data.mediaDetails || [])
    .concat(
      (data.quoted_tweet && data.quoted_tweet.mediaDetails) || []
    );
  for (const item of media) {
    const variants = ((item.video_info || {}).variants || []).filter(
      (v) =>
        v.content_type === 'video/mp4' &&
        typeof v.url === 'string' &&
        /^https:\/\/video\.twimg\.com\//.test(v.url)
    );
    if (variants.length) {
      // Utamakan bitrate tertinggi yang masih wajar (≤ ±2,5 Mbps ≈ 720p),
      // kalau semua di atas itu ambil yang terkecil.
      variants.sort((a, b) => (a.bitrate || 0) - (b.bitrate || 0));
      const fit = variants.filter((v) => (v.bitrate || 0) <= 2600000);
      const pick = fit.length ? fit[fit.length - 1] : variants[0];
      const title =
        (data.user && data.user.screen_name
          ? '@' + data.user.screen_name + ' '
          : '') + String(data.text || 'Video X').slice(0, 60);
      return edgeResult('x', title, pick.url, 'mp4', 'video', cors);
    }
  }
  // Foto tunggal.
  for (const item of media) {
    if (item.type === 'photo' && item.media_url_https) {
      return edgeResult('x', 'Foto X', item.media_url_https, 'jpg', 'image', cors);
    }
  }
  return null;
}

/* ---------------------------------------------------------- Instagram --- */
async function resolveInstagram(url, cors) {
  const m = url.pathname.match(/\/(?:reel|reels|p|tv)\/([A-Za-z0-9_-]+)/);
  if (!m) return null;
  const code = m[1];
  // Halaman embed komunitas: og:video mengarah ke /videos/<code>/1 yang
  // me-redirect ke CDN Instagram. Ambil URL CDN finalnya dan validasi host.
  const embed = 'https://uuinstagram.com/reel/' + code + '/';
  const res = await fetch(embed, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)',
    },
  });
  if (!res.ok) return null;
  const html = await res.text();
  const og =
    html.match(/property="og:video(?::url)?"\s+content="([^"]+)"/) ||
    html.match(/content="([^"]+)"\s+property="og:video(?::url)?"/);
  if (!og) return null;
  let videoPath = new URL(og[1].replace(/&amp;/g, '&'), embed).toString();
  // Validasi host SEBELUM fetch (audit 13 Des 2026): og:video dari pihak
  // ketiga tidak boleh mengarahkan fetch server ke host sembarang.
  const cdnOk = (h) => /(^|\.)cdninstagram\.com$/.test(h) || /(^|\.)fbcdn\.net$/.test(h);
  let head = null;
  for (let hop = 0; hop < 4; hop++) {
    const u = new URL(videoPath);
    if (u.protocol !== 'https:' || !(u.hostname === 'uuinstagram.com' || cdnOk(u.hostname))) return null;
    head = await fetch(videoPath, {
      method: 'GET',
      headers: { 'User-Agent': BROWSER_UA, Range: 'bytes=0-0' },
      redirect: 'manual',
    });
    if (head.status >= 300 && head.status < 400 && head.headers.get('location')) {
      videoPath = new URL(head.headers.get('location'), videoPath).toString();
      try { if (head.body) await head.body.cancel(); } catch { /* abaikan */ }
      continue;
    }
    break;
  }
  if (!head) return null;
  const finalUrl = videoPath;
  const finalType = (head.headers.get('content-type') || '').toLowerCase();
  try { if (head.body) await head.body.cancel(); } catch { /* abaikan */ }
  let host = '';
  let finalPath = '';
  try {
    const u = new URL(finalUrl);
    host = u.hostname;
    finalPath = u.pathname.toLowerCase();
  } catch { return null; }
  if (!/(^|\.)cdninstagram\.com$/.test(host) && !/(^|\.)fbcdn\.net$/.test(host)) {
    return null;
  }
  // Embed kadang mengembalikan sampul JPG sebagai "og:video" (reel lama,
  // teramati 13 Des 2026) — jangan labeli gambar sebagai MP4. Tolak jalur
  // tepi agar jatuh ke panel/UI jujur, kecuali memang video.
  const looksVideo =
    finalType.startsWith('video/') || /\.(mp4|mov|webm)$/.test(finalPath);
  if (!looksVideo) return null;
  const titleMatch = html.match(/property="og:title"\s+content="([^"]+)"/);
  const title = titleMatch
    ? titleMatch[1].replace(/&amp;/g, '&').slice(0, 60)
    : 'Video Instagram';
  return edgeResult('instagram', title, finalUrl, 'mp4', 'video', cors);
}


/* ---------- Saring pesan error (12 Des 2026) ----------
 * Server panel pernah mengembalikan banner ffmpeg / stderr mentah dan
 * itu tampil ke pengguna. Semua respons JSON error dari upstream
 * disaring di sini jadi pesan ramah Bahasa Indonesia; detail teknis
 * tidak diteruskan. */
const TECH_LEAK = /ffmpeg|ffprobe|libx264|codec|stream #|input #|output #|error opening|invalid data found|conversion_failed|enoent|eacces|stack trace|node_modules|\/home\/|\/usr\/|\.cjs|\.mjs|syntaxerror|typeerror|referenceerror|unauthorized|loggedout|session expired/i;

function friendlyMessage(status, raw) {
  const m = String(raw || '').trim();
  if (status === 521 || status === 522 || status === 523 || status === 502 || status === 503 || status === 504) {
    return 'Layanan sedang gangguan sebentar. Coba lagi beberapa menit lagi ya.';
  }
  if (status === 413) return 'Berkasmu terlalu besar. Pakai berkas yang lebih kecil ya.';
  if (status === 429) {
    // Pesan kuota harian server kita diteruskan apa adanya (18 Des 2026):
    // 429 generik menyembunyikan alasan sebenarnya (mis. kuota Clipper habis).
    if (/^Kuota (Clipper|harian|tautan)/i.test(m) && m.length <= 220 && !TECH_LEAK.test(m)) return m;
    return 'Terlalu banyak permintaan. Tunggu sebentar lalu coba lagi ya.';
  }
  if (status === 404) return 'Data yang diminta tidak ditemukan. Muat ulang halamannya lalu coba lagi ya.';
  if (/ffmpeg_unavailable|ffprobe_unavailable|tidak tersedia di server/i.test(m)) {
    return 'Layanan kirim stiker sedang gangguan di server. Berkasmu tidak salah — coba lagi beberapa menit lagi ya.';
  }
  if (!m || TECH_LEAK.test(m) || m.length > 220) {
    return 'Server gagal memproses permintaanmu. Coba lagi sebentar lagi ya.';
  }
  return m;
}

async function sanitizeErrorResponse(res, cors) {
  const ct = res.headers.get('content-type') || '';
  if (res.ok) return res;
  if (!ct.includes('application/json')) {
    // Halaman HTML error upstream (mis. 502 Bad gateway) tidak diteruskan:
    // hostname upstream bocor dan kontrak JSON rusak (audit 13 Des 2026).
    return json(res.status >= 500 ? 502 : res.status, {
      ok: false, error: friendlyMessage(res.status, ''),
    }, cors);
  }
  const data = await res.clone().json().catch(() => null);
  if (!data || typeof data !== 'object') {
    return json(res.status >= 500 ? 502 : res.status, {
      ok: false,
      error: friendlyMessage(res.status, ''),
    }, cors);
  }
  const raw = data.error || data.message || '';
  // Pesan batas kuota harian tautan dari server kita sendiri diteruskan
  // apa adanya (429 generik akan menyembunyikan alasan sebenarnya),
  // beserta sisa kuotanya yang disaring ke angka/boolean saja.
  const isLinkLimit = data.code === 'link_daily_limit';
  const clean = {
    ok: false,
    error: isLinkLimit && raw && !TECH_LEAK.test(raw) && raw.length <= 220
      ? raw : friendlyMessage(res.status, raw),
  };
  if (typeof data.code === 'string') clean.code = data.code;
  if (isLinkLimit && data.quota && typeof data.quota === 'object') {
    clean.quota = {
      limit: Number(data.quota.limit) || 3,
      used: Number(data.quota.used) || 0,
      remaining: Number(data.quota.remaining) || 0,
      premium: !!data.quota.premium,
    };
  }
  return json(res.status, clean, cors);
}

/* ---------- Idempotensi kirim job (12 Des 2026) ----------
 * Klien mengirim header Idempotency-Key per niat kirim. Respons
 * sukses pertama (202 + jobId) disimpan di Cache API tepi 15 menit;
 * kirim ulang dengan kunci sama (jaringan putus, tombol dobel)
 * mengembalikan job yang sama, bukan membuat stiker duplikat. */
async function idemCacheKey(pathname, key) {
  const digest = await crypto.subtle.digest(
    'SHA-256', new TextEncoder().encode(pathname + '\n' + key));
  const hex = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return new Request('https://stikerku-idem.internal/' + hex);
}

/* ---------- Moderasi galeri (14 Des 2026) ----------
 * Stiker yang disembunyikan super admin dicatat di Supabase
 * (gallery_hidden, RPC admin_hide_gallery khusus akun Kholi).
 * Di sini daftar galeri publik disaring dan berkas stiker
 * tersembunyi ditolak 404 untuk publik. Berkas asli di panel
 * tidak dihapus, jadi admin bisa memulihkan (unhide). Admin yang
 * login tetap bisa melihat berkas tersembunyi untuk pratinjau:
 * header Authorization diverifikasi ke RPC is_admin Supabase.
 * Bila Supabase tak terjangkau: fail-open (galeri tetap jalan,
 * moderasi tertunda) agar gangguan Supabase tidak mematikan galeri. */
const SUPABASE_URL = 'https://peagzyjdicvddwaewnik.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_Ze3ombiaz1zpak2xSVxKEg_VxSYe6M-';

async function hiddenGalleryIds(context) {
  const cacheReq = new Request('https://stikerku-hidden.internal/ids');
  try {
    const hit = await caches.default.match(cacheReq);
    if (hit) return new Set(await hit.json());
  } catch { /* abaikan */ }
  try {
    const res = await fetch(SUPABASE_URL + '/rest/v1/rpc/gallery_hidden_ids', {
      method: 'POST',
      headers: {
        apikey: SUPABASE_PUBLISHABLE_KEY,
        Authorization: 'Bearer ' + SUPABASE_PUBLISHABLE_KEY,
        'Content-Type': 'application/json',
      },
      body: '{}',
    });
    if (!res.ok) return new Set();
    const ids = await res.json().catch(() => []);
    const list = Array.isArray(ids) ? ids.filter((x) => typeof x === 'string') : [];
    try {
      context.waitUntil(caches.default.put(cacheReq, new Response(JSON.stringify(list), {
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'max-age=30' },
      })));
    } catch { /* abaikan */ }
    return new Set(list);
  } catch {
    return new Set();
  }
}

async function requesterIsAdmin(request) {
  const auth = request.headers.get('Authorization') || '';
  if (!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(auth)) return false;
  try {
    const res = await fetch(SUPABASE_URL + '/rest/v1/rpc/is_admin', {
      method: 'POST',
      headers: {
        apikey: SUPABASE_PUBLISHABLE_KEY,
        Authorization: auth,
        'Content-Type': 'application/json',
      },
      body: '{}',
    });
    if (!res.ok) return false;
    return (await res.json().catch(() => false)) === true;
  } catch {
    return false;
  }
}

/* ------------------------------------------------------------ Spotify ---
 * Impor Poster Lagu (15 Des 2026): pengguna menempel tautan playlist/
 * album/lagu Spotify publik. Halaman embed resmi Spotify memuat data
 * __NEXT_DATA__ (daftar lagu, artis, cuplikan audio, sampul) tanpa
 * akun/kunci API, tapi tidak mengirim header CORS sehingga browser
 * tidak bisa membacanya langsung — dibaca di tepi sini lalu
 * dikembalikan sebagai JSON ringkas. Hanya ID tervalidasi ketat yang
 * dipakai membangun URL embed (bukan open proxy/SSRF). Playlist
 * privat tidak terbaca dari embed publik: dibalas pesan jujur. */
function parseSpotifyRef(raw) {
  const s = String(raw || '').trim();
  let m = s.match(/^spotify:(?:user:[A-Za-z0-9._-]+:)?(playlist|album|track):([A-Za-z0-9]{10,30})$/);
  if (m) return { type: m[1], id: m[2] };
  let u;
  try { u = new URL(s); } catch { return null; }
  if (u.protocol !== 'https:') return null;
  const host = u.hostname.toLowerCase();
  if (host === 'spotify.link' || host === 'spotify.app.link') {
    /* Tautan pendek: simpan host ASLINYA (spotify.app.link bukan
       spotify.link) + path apa adanya — path bisa multi-segmen dan
       slash-nya tidak boleh di-encode jadi %2F. Query dipertahankan
       (sebagian tautan pendek membutuhkannya). Path divalidasi ketat
       agar tidak jadi open proxy. */
    if (!/^\/[A-Za-z0-9._~!$&'()*+,;=:@%/-]+$/.test(u.pathname) ||
        u.pathname.split('/').includes('..') || u.pathname.length > 300) return null;
    return { type: 'short', host, path: u.pathname, search: u.search };
  }
  if (host !== 'open.spotify.com') return null;
  /* terima awalan intl-xx / embed / user/<nama> dan segmen ekor
     sesudah ID; yang dipakai hanya type + ID tervalidasi */
  m = u.pathname.match(/^\/(?:intl-[a-z]{2}(?:-[a-z]{2})?\/)?(?:embed\/|user\/[A-Za-z0-9._-]+\/)?(playlist|album|track)\/([A-Za-z0-9]{10,30})(?:\/.*)?$/i);
  if (!m) return null;
  return { type: m[1].toLowerCase(), id: m[2] };
}

function spotifyCover(entity) {
  const sources = (entity.coverArt && entity.coverArt.sources) || [];
  if (sources.length && sources[0].url) return sources[0].url;
  const imgs = (entity.visualIdentity && entity.visualIdentity.image) || [];
  let best = null;
  for (const im of imgs) {
    if (im && im.url && (!best || (im.maxWidth || 0) > (best.maxWidth || 0))) best = im;
  }
  return best ? best.url : '';
}

async function resolveSpotify(raw, cors) {
  let ref = parseSpotifyRef(raw);
  if (!ref) {
    return json(400, { ok: false, error: 'Tautan Spotify tidak dikenali. Tempel tautan playlist, album, atau lagu dari aplikasi Spotify ya.' }, cors);
  }
  if (ref.type === 'short') {
    // Tautan pendek bagikan Spotify: fetch host yang benar dengan
    // path+query apa adanya (slash tidak di-encode), ikuti redirect
    // maks 3 lompatan (app.link bisa memantul ke tautan pendek lain),
    // validasi tujuan akhir.
    try {
      for (let hop = 0; ref.type === 'short'; hop++) {
        if (hop >= 3) throw new Error('too many short hops');
        const head = await fetch('https://' + ref.host + ref.path + ref.search, {
          method: 'GET', redirect: 'manual', headers: { 'User-Agent': BROWSER_UA },
        });
        const loc = head.headers.get('location') || '';
        try { if (head.body) await head.body.cancel(); } catch { /* abaikan */ }
        if (!loc) throw new Error('bad short link');
        ref = parseSpotifyRef(new URL(loc, 'https://' + ref.host).toString());
        if (!ref) throw new Error('bad short link');
      }
    } catch {
      return json(400, { ok: false, error: 'Tautan pendek Spotify itu tidak bisa dibuka. Salin tautan playlistnya langsung dari aplikasi Spotify ya.' }, cors);
    }
  }
  const embed = 'https://open.spotify.com/embed/' + ref.type + '/' + ref.id;
  let html = '';
  try {
    const res = await fetch(embed, {
      headers: { 'User-Agent': BROWSER_UA, Accept: 'text/html' },
    });
    if (!res.ok) throw new Error('embed ' + res.status);
    html = await res.text();
  } catch {
    return json(502, { ok: false, error: 'Spotify sedang tidak bisa dihubungi. Coba lagi sebentar lagi ya.' }, cors);
  }
  const m = html.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/);
  let entity = null;
  try {
    const data = JSON.parse(m[1]);
    entity = data.props.pageProps.state.data.entity;
  } catch { entity = null; }
  if (!entity || (!entity.trackList && ref.type !== 'track')) {
    return json(404, { ok: false, error: 'Playlist/lagu itu tidak bisa dibaca. Pastikan playlistnya publik (bukan privat), lalu coba lagi ya.' }, cors);
  }
  const clean = (v, max) => String(v || '').replace(/\u00a0/g, ' ').trim().slice(0, max || 160);
  let tracks;
  if (ref.type === 'track') {
    tracks = [{
      id: ref.id,
      title: clean(entity.title || entity.name),
      artist: clean((entity.artists || []).map((a) => a && a.name).filter(Boolean).join(', ')),
      cover: spotifyCover(entity),
      preview: (entity.audioPreview && entity.audioPreview.url) || '',
      durationMs: entity.duration || 0,
    }];
  } else {
    tracks = (entity.trackList || [])
      .filter((t) => t && t.title)
      .slice(0, 100)
      .map((t) => {
        const idm = String(t.uri || '').match(/spotify:track:([A-Za-z0-9]{10,30})/);
        return {
          id: idm ? idm[1] : '',
          title: clean(t.title),
          artist: clean(t.subtitle),
          cover: '',
          preview: (t.audioPreview && t.audioPreview.url) || '',
          durationMs: t.duration || 0,
        };
      });
  }
  /* track kosong tanpa judul (embed ada tapi entitasnya kosong)
     adalah 404 jujur, bukan lagu kosong yang terpasang di poster */
  tracks = tracks.filter((t) => t && t.title);
  if (!tracks.length) {
    return json(404, { ok: false, error: 'Tidak ada lagu yang terbaca dari tautan itu. Pastikan playlistnya publik dan berisi lagu ya.' }, cors);
  }
  return json(200, {
    ok: true,
    type: ref.type,
    name: clean(entity.name || entity.title),
    cover: spotifyCover(entity),
    tracks,
  }, cors);
}

/* --------------------------------------------------------------- Main --- */
export async function onRequest(context) {
  const { request } = context;
  const CORS = corsHeaders(request);
  const reqOrigin = request.headers.get('Origin');
  if (request.method === 'POST' && reqOrigin && !ALLOWED_ORIGINS.has(reqOrigin)) {
    return json(403, { ok: false, error: 'Permintaan dari situs lain ditolak.' }, CORS);
  }
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS });
  }
  const url = new URL(request.url);
  if (/%2e|\.\./i.test(url.pathname)) return json(400, { ok: false, error: 'Jalur tidak valid.' }, CORS);

  // Impor Spotify Poster Lagu: baca embed publik di tepi (lihat atas).
  if (request.method === 'GET' && url.pathname === '/api/spotify') {
    return resolveSpotify(url.searchParams.get('url') || '', CORS);
  }

  // Jalur tepi khusus Downloader X & Instagram.
  if (request.method === 'POST' && url.pathname === '/api/download') {
    try {
      const payload = await request.clone().json().catch(() => null);
      const raw = payload && typeof payload.url === 'string'
        ? payload.url.trim()
        : '';
      if (raw) {
        const target = new URL(raw);
        const host = target.hostname.toLowerCase().replace(/^www\./, '');
        let edge = null;
        if (host === 'x.com' || host === 'twitter.com' ||
            host.endsWith('.x.com') || host.endsWith('.twitter.com')) {
          edge = await resolveX(target, CORS).catch(() => null);
        } else if (host === 'instagram.com' || host === 'instagr.am' ||
                   host.endsWith('.instagram.com')) {
          edge = await resolveInstagram(target, CORS).catch(() => null);
        }
        if (edge) return edge;
        // Jalur tepi gagal -> lanjut ke panel (yt-dlp) di bawah.
      }
    } catch { /* abaikan, teruskan ke panel */ }
  }

  // Moderasi galeri: saring daftar publik, tolak berkas tersembunyi.
  const galleryFileMatch = url.pathname.match(/^\/api\/gallery\/([A-Za-z0-9_-]{8,128})$/);
  if (request.method === 'GET' && galleryFileMatch) {
    const hidden = await hiddenGalleryIds(context);
    if (hidden.has(galleryFileMatch[1]) && !(await requesterIsAdmin(request))) {
      return json(404, { ok: false, error: 'Data yang diminta tidak ditemukan. Muat ulang halamannya lalu coba lagi ya.' }, CORS);
    }
  }

  const target = UPSTREAM + url.pathname + url.search;

  // Idempotensi: hanya untuk POST pembuat job dengan kunci dari klien.
  const idemKey = request.headers.get('Idempotency-Key');
  let cacheReq = null;
  if (request.method === 'POST' && idemKey && url.pathname.startsWith('/api/channel-jobs')) {
    try {
      cacheReq = await idemCacheKey(url.pathname, idemKey);
      const hit = await caches.default.match(cacheReq);
      if (hit) return hit;
    } catch { cacheReq = null; }
  }

  let upstreamRes;
  try {
    // Teruskan apa adanya: metode, header, dan body (unggahan besar mengalir).
    upstreamRes = await fetch(new Request(target, request));
  } catch {
    return json(502, {
      ok: false,
      error: 'Layanan sedang gangguan sebentar. Coba lagi beberapa menit lagi ya.',
    }, CORS);
  }

  // Panel mati (Cloudflare 521/522/523 halaman HTML) -> JSON ramah.
  if (upstreamRes.status >= 520 && upstreamRes.status <= 530) {
    return json(502, {
      ok: false,
      error: 'Layanan sedang gangguan sebentar. Coba lagi beberapa menit lagi ya.',
    }, CORS);
  }

  if (request.method === 'GET' && url.pathname === '/api/gallery' && upstreamRes.ok) {
    const hidden = await hiddenGalleryIds(context);
    if (hidden.size) {
      const data = await upstreamRes.clone().json().catch(() => null);
      if (data && Array.isArray(data.items)) {
        data.items = data.items.filter((it) => it && !hidden.has(it.id));
        return json(200, data, CORS);
      }
    }
  }

  const clean = await sanitizeErrorResponse(upstreamRes, CORS);
  if (clean !== upstreamRes) return clean;

  const headers = new Headers(upstreamRes.headers);
  for (const [k, v] of Object.entries(CORS)) headers.set(k, v);
  for (const [k, v] of Object.entries(SEC)) headers.set(k, v);
  const out = new Response(upstreamRes.body, {
    status: upstreamRes.status,
    statusText: upstreamRes.statusText,
    headers,
  });

  if (cacheReq && upstreamRes.status === 202) {
    try {
      const toStore = out.clone();
      const storeHeaders = new Headers(toStore.headers);
      storeHeaders.set('Cache-Control', 'max-age=900');
      context.waitUntil(caches.default.put(cacheReq, new Response(toStore.body, {
        status: toStore.status,
        headers: storeHeaders,
      })));
    } catch { /* idempotensi tepi gagal: job tetap jalan */ }
  }
  return out;
}
