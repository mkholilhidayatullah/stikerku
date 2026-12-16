/* ============================================================================
 * STIKERKU.ID — Pembayaran OTOMATIS Sakurupiah (Cloudflare Pages Function)
 *
 * Jalur utama pembayaran Premium otomatis pilihan Kholi (16 Des 2026);
 * Midtrans/Duitku cadangan, manual DANA cadangan terakhir. Pola sama
 * dengan functions/api/midtrans: secret di Cloudflare Pages settings,
 * database Supabase lewat RPC sakurupiah_* yang hanya bisa dipanggil
 * service_role (lihat supabase/payment-sakurupiah.sql).
 *
 * Endpoint:
 *   GET  /api/sakurupiah/status   -> {enabled, methods} (tanpa login)
 *   POST /api/sakurupiah/create   -> login wajib; {packageId, method, phone}
 *                                    -> {paymentUrl, orderId, amount}
 *   POST /api/sakurupiah/callback -> webhook Sakurupiah (JSON)
 *   GET  /api/sakurupiah/check?orderId=... -> login wajib; status invoice
 *
 * Secret (Cloudflare Pages > Settings > Variables and secrets):
 *   SAKURUPIAH_API_ID, SAKURUPIAH_API_KEY,
 *   SAKURUPIAH_ENV ('sandbox' | 'production', default sandbox),
 *   SUPABASE_SERVICE_ROLE_KEY
 * Tanpa secret lengkap: status enabled=false dan UI menampilkan
 * "segera hadir" rapi, bukan error. API key tidak pernah ke browser.
 *
 * Mengikuti dokumentasi resmi https://sakurupiah.id/developers/api-dokumentasi
 * (dibaca 16 Des 2026):
 *   Base production https://sakurupiah.id/api/
 *   Base sandbox    https://sakurupiah.id/api-sanbox/  (ejaan resmi docs)
 *   Create: POST create.php, form-data, Authorization: Bearer <API_KEY>,
 *     signature = HMAC-SHA256(api_id + method + merchant_ref + amount,
 *     api_key). Field wajib: api_id, method, phone, amount,
 *     merchant_fee (1 = fee ditanggung merchant, pembeli bayar pas),
 *     merchant_ref unik, callback_url, return_url, signature.
 *     Respons data[0]: trx_id, merchant_ref, total, payment_status,
 *     qr (khusus QRIS), checkout_url.
 *   Cek status: POST status-transaction.php {api_id, method:'status',
 *     trx_id} -> data[0].status pending|berhasil|expired.
 *   Callback: POST JSON {trx_id, merchant_ref, status, status_kode}
 *     header X-Callback-Event: payment_status dan
 *     X-Callback-Signature = HMAC-SHA256(body JSON mentah, api_key).
 *     berhasil = status 'berhasil' + status_kode 1; expired kode 2;
 *     pending kode 0. Callback TIDAK membawa nominal, jadi nominal
 *     dikunci dari invoice DB (merchant_ref) dan sebelum aktivasi
 *     status dicek ulang ke API Sakurupiah (trx_id harus 'berhasil').
 *
 * Metode HANYA QRIS2 (0,9% tanpa komponen tetap, min Rp100 maks
 * Rp10.000.000): dari Rp5.500 potongan ±Rp50, pembeli DANA/OVO/
 * ShopeePay/GoPay/m-banking tetap bisa bayar lewat QRIS. E-wallet
 * redirect 3%, VA Rp3.500-4.200, retail Rp3.000 tidak ditawarkan —
 * menghabiskan harga Premium Rp4.500/Rp5.500.
 *
 * Catatan jujur: Sakurupiah agregator lewat mitra PJP berlisensi,
 * bukan PJP sendiri; biaya pencairan tidak tercantum publik dan
 * wajib dikonfirmasi Kholi ke CS sebelum go-live uang asli
 * (lihat panduan-sakurupiah-otomatis.md).
 * ========================================================================== */

export const METHODS = {
  qris: { label: 'QRIS', channel: 'QRIS2' },
};

const SUPABASE_URL = 'https://peagzyjdicvddwaewnik.supabase.co';
// Publishable key: aman publik, sama dengan assets/js/supabase-config.js.
const SUPABASE_ANON_KEY = 'sb_publishable_Ze3ombiaz1zpak2xSVxKEg_VxSYe6M-';
const SITE_ORIGIN = 'https://stikerku.pages.dev';

const SEC = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'SAMEORIGIN',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Cache-Control': 'no-store',
};

function json(status, obj) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...SEC },
  });
}

function config(env) {
  const apiId = (env.SAKURUPIAH_API_ID || '').trim();
  const apiKey = (env.SAKURUPIAH_API_KEY || '').trim();
  const serviceKey = (env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const mode = (env.SAKURUPIAH_ENV || 'sandbox').trim().toLowerCase();
  return {
    apiId,
    apiKey,
    serviceKey,
    mode: mode === 'production' ? 'production' : 'sandbox',
    enabled: !!(apiId && apiKey && serviceKey),
  };
}

export function apiBase(mode) {
  return mode === 'production'
    ? 'https://sakurupiah.id/api/'
    : 'https://sakurupiah.id/api-sanbox/';
}

/* ---------------- kripto (WebCrypto, jalan di CF + node tes) ---------------- */

const enc = new TextEncoder();

export function toHex(buf) {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function hmacSha256Hex(key, text) {
  const cryptoKey = await crypto.subtle.importKey(
    'raw', enc.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return toHex(await crypto.subtle.sign('HMAC', cryptoKey, enc.encode(text)));
}

// Signature create invoice (docs: PEMBUATAN SIGNATURE).
export function createSignature(cfg, channel, merchantRef, amount) {
  return hmacSha256Hex(cfg.apiKey, cfg.apiId + channel + merchantRef + String(amount));
}

// Signature callback atas body JSON mentah persis seperti diterima.
export function callbackSignature(rawBody, apiKey) {
  return hmacSha256Hex(apiKey, rawBody);
}

// Bandingkan signature tanpa bocor waktu (panjang tetap hex 64).
export function safeEqual(a, b) {
  const x = String(a || '').toLowerCase();
  const y = String(b || '').toLowerCase();
  if (x.length !== y.length || x.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return diff === 0;
}

export function isAllowedMethod(code) {
  return Object.prototype.hasOwnProperty.call(METHODS, code);
}

export function channelFor(code) {
  return isAllowedMethod(code) ? METHODS[code].channel : null;
}

// merchant_ref unik per transaksi (docs: harus berbeda tiap invoice).
export function makeOrderId(now = Date.now(), rand = Math.random) {
  const t = now.toString(36).toUpperCase();
  let r = '';
  for (let i = 0; i < 8; i++) r += 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[Math.floor(rand() * 31)];
  return `SK${t}${r}`;
}

// Nomor HP pembeli wajib menurut docs (Indonesia/Malaysia).
// Terima 08xxx / 62xxx / +62xxx, kembalikan format 62xxx atau ''.
export function normalizePhone(v) {
  let s = String(v == null ? '' : v).replace(/[\s.\-()]/g, '');
  if (s.startsWith('+')) s = s.slice(1);
  if (s.startsWith('0')) s = '62' + s.slice(1);
  return /^62\d{8,13}$/.test(s) ? s : '';
}

// Klasifikasi callback setelah signature terbukti valid.
export function classifyCallback(p) {
  const status = String((p && p.status) || '');
  const kode = Number(p && p.status_kode);
  if (status === 'berhasil' && kode === 1) return 'paid';
  if (status === 'expired' && kode === 2) return 'failed';
  return 'ignore'; // pending (kode 0) / tak dikenal: catat saja
}

/* ---------------- Supabase ---------------- */

async function rpc(cfg, name, args) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: {
      apikey: cfg.serviceKey,
      Authorization: `Bearer ${cfg.serviceKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(args),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`rpc ${name} ${res.status}`);
  return data;
}

// Verifikasi JWT pengguna ke Supabase Auth (bukan percaya klaim klien).
async function verifyUser(request) {
  const auth = request.headers.get('Authorization') || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (!token) return null;
  const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${token}` },
  });
  if (!res.ok) return null;
  const user = await res.json().catch(() => null);
  return user && user.id ? user : null;
}

/* ---------------- Sakurupiah API ---------------- */

async function sakurupiahPost(cfg, endpoint, fields) {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.append(k, String(v));
  const res = await fetch(apiBase(cfg.mode) + endpoint, {
    method: 'POST',
    headers: { Authorization: `Bearer ${cfg.apiKey}`, Accept: 'application/json' },
    body: form,
  });
  const data = await res.json().catch(() => null);
  return { res, data };
}

// Cek status transaksi ke Sakurupiah (docs: Cek Status Transaksi).
// Kembalikan 'pending'|'berhasil'|'expired' atau null bila tak terbaca.
export async function fetchTrxStatus(cfg, trxId) {
  try {
    const { res, data } = await sakurupiahPost(cfg, 'status-transaction.php', {
      api_id: cfg.apiId, method: 'status', trx_id: trxId,
    });
    const row = data && Array.isArray(data.data) ? data.data[0] : null;
    if (!res.ok || !row || !row.status) return null;
    return String(row.status);
  } catch {
    return null;
  }
}

/* ---------------- handler ---------------- */

async function handleCreate(request, cfg) {
  if (!cfg.enabled) return json(200, { ok: false, enabled: false, error: 'not_configured' });
  const user = await verifyUser(request);
  if (!user) return json(401, { ok: false, error: 'not_logged_in' });

  let body;
  try { body = await request.json(); } catch { return json(400, { ok: false, error: 'bad_request' }); }
  const packageId = String(body.packageId || '');
  const method = String(body.method || '');
  if (!isAllowedMethod(method)) return json(400, { ok: false, error: 'bad_method' });
  const phone = normalizePhone(body.phone);
  if (!phone) return json(400, { ok: false, error: 'bad_phone' });

  const orderId = makeOrderId();
  const meta = user.user_metadata || {};
  let created;
  try {
    created = await rpc(cfg, 'sakurupiah_create_invoice', {
      p_user_id: user.id,
      p_user_email: user.email || null,
      p_user_name: meta.full_name || meta.name || null,
      p_package_id: packageId,
      p_payment_method: method,
      p_order_id: orderId,
    });
  } catch {
    return json(502, { ok: false, error: 'db_unavailable' });
  }
  if (!created || !created.ok) {
    return json(200, { ok: false, error: (created && created.error) || 'create_failed' });
  }
  const invoice = created.invoice;
  const amount = invoice.amount_idr; // nominal dari DB, bukan dari klien
  const channel = channelFor(method);
  const signature = await createSignature(cfg, channel, orderId, amount);

  let res, data;
  try {
    ({ res, data } = await sakurupiahPost(cfg, 'create.php', {
      api_id: cfg.apiId,
      method: channel,
      name: meta.full_name || meta.name || 'Pengguna StikerKu',
      email: user.email || '',
      phone,
      amount,
      merchant_fee: 1, // fee ditanggung merchant; pembeli bayar pas
      merchant_ref: orderId,
      expired: 2, // jam; sama dengan masa invoice di DB
      'produk[]': `${invoice.package_name} StikerKu`,
      'qty[]': 1,
      'harga[]': amount,
      callback_url: `${SITE_ORIGIN}/api/sakurupiah/callback`,
      return_url: `${SITE_ORIGIN}/pages/premium?sakurupiah=return&order=${orderId}`,
      signature,
    }));
  } catch {
    return json(502, { ok: false, error: 'gateway_unreachable' });
  }
  const row = data && Array.isArray(data.data) ? data.data[0] : null;
  if (!res.ok || !data || String(data.status) !== '200' || !row || !row.checkout_url) {
    return json(502, {
      ok: false, error: 'gateway_rejected',
      statusMessage: (data && data.message) || `HTTP ${res.status}`,
    });
  }
  // Respons gateway harus cocok dengan invoice server; bila tidak,
  // jangan arahkan pembeli ke tagihan yang salah nominal/ref.
  if (String(row.merchant_ref || '') !== orderId ||
      Number(row.total) !== amount ||
      String(row.payment_kode || '') !== channel) {
    return json(502, { ok: false, error: 'gateway_mismatch' });
  }

  // trx_id disimpan sebagai reference untuk pencocokan callback;
  // gagal simpan tidak menggagalkan pembayaran (callback tetap
  // cocok lewat merchant_ref + cek status API).
  try {
    await rpc(cfg, 'sakurupiah_attach_reference', {
      p_order_id: orderId, p_reference: row.trx_id || '',
    });
  } catch { /* abaikan */ }

  return json(200, {
    ok: true, enabled: true, orderId, amount,
    method, paymentUrl: row.checkout_url,
  });
}

async function handleCallback(request, cfg) {
  if (!cfg.enabled) return json(503, { ok: false, error: 'not_configured' });

  const raw = await request.text();
  const given = request.headers.get('X-Callback-Signature') || '';
  const event = request.headers.get('X-Callback-Event') || '';
  const expected = await callbackSignature(raw, cfg.apiKey);
  if (!safeEqual(expected, given)) {
    return json(403, { ok: false, error: 'bad_signature' });
  }
  if (event !== 'payment_status') {
    return json(400, { ok: false, error: 'bad_event' });
  }
  let p;
  try { p = JSON.parse(raw); } catch { return json(400, { ok: false, error: 'bad_request' }); }
  if (!p || !p.trx_id || !p.merchant_ref || !p.status) {
    return json(400, { ok: false, error: 'bad_request' });
  }

  const kind = classifyCallback(p);
  try {
    if (kind === 'paid') {
      // Callback tidak membawa nominal: kunci nominal dari invoice DB
      // di RPC, dan buktikan dulu ke API Sakurupiah bahwa trx ini
      // benar 'berhasil'. Status tak terbaca = 500 supaya Sakurupiah
      // mengulang callback, Premium TIDAK diaktifkan membabi buta.
      const live = await fetchTrxStatus(cfg, String(p.trx_id));
      if (live === null) return json(500, { ok: false, error: 'status_unverified' });
      if (live !== 'berhasil') {
        return json(400, { ok: false, error: 'status_mismatch', status: live });
      }
      const out = await rpc(cfg, 'sakurupiah_mark_paid', {
        p_order_id: String(p.merchant_ref),
        p_reference: String(p.trx_id),
        p_payment_code: 'QRIS2',
        p_result_code: String(p.status_kode),
      });
      if (!out || !out.ok) return json(400, { ok: false, error: (out && out.error) || 'rejected' });
    } else if (kind === 'failed') {
      await rpc(cfg, 'sakurupiah_mark_failed', {
        p_order_id: String(p.merchant_ref),
        p_result_code: String(p.status_kode),
      });
    }
    // 'ignore' (pending): 200 agar tidak diulang, tanpa mengubah
    // status — pending susulan tidak menimpa yang sudah lunas.
  } catch {
    return json(500, { ok: false, error: 'db_unavailable' });
  }
  return json(200, { ok: true });
}

async function handleCheck(request, cfg, url) {
  if (!cfg.enabled) return json(200, { ok: false, enabled: false, error: 'not_configured' });
  const user = await verifyUser(request);
  if (!user) return json(401, { ok: false, error: 'not_logged_in' });
  const orderId = url.searchParams.get('orderId') || '';
  if (!orderId) return json(400, { ok: false, error: 'bad_request' });
  try {
    const out = await rpc(cfg, 'sakurupiah_invoice_status', {
      p_order_id: orderId, p_user_id: user.id,
    });
    return json(200, out || { ok: false, error: 'not_found' });
  } catch {
    return json(502, { ok: false, error: 'db_unavailable' });
  }
}

export async function onRequest(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const action = url.pathname.replace(/^\/api\/sakurupiah\/?/, '').replace(/\/$/, '');
  const cfg = config(env || {});

  if (request.method === 'GET' && action === 'status') {
    return json(200, {
      ok: true, enabled: cfg.enabled, mode: cfg.enabled ? cfg.mode : null,
      methods: Object.entries(METHODS).map(([code, m]) => ({ code, label: m.label })),
    });
  }
  if (request.method === 'POST' && action === 'create') return handleCreate(request, cfg);
  if (request.method === 'POST' && action === 'callback') return handleCallback(request, cfg);
  if (request.method === 'GET' && action === 'check') return handleCheck(request, cfg, url);
  return json(404, { ok: false, error: 'not_found' });
}
