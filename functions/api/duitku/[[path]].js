/* ============================================================================
 * STIKERKU.ID — Pembayaran OTOMATIS Duitku (Cloudflare Pages Function)
 *
 * Kenapa Pages Function, bukan Supabase Edge Function: deploy ikut repo
 * yang sama (push = live), secret tinggal di Cloudflare Pages settings,
 * dan tidak perlu CLI/dashboard kedua. Database tetap Supabase lewat RPC
 * gateway_* yang hanya bisa dipanggil service_role (lihat
 * supabase/payment-duitku.sql).
 *
 * Endpoint:
 *   GET  /api/duitku/status    -> {enabled, methods} (tanpa login)
 *   POST /api/duitku/create    -> login wajib; {packageId, method}
 *                                 -> {paymentUrl, orderId, amount}
 *   POST /api/duitku/callback  -> webhook Duitku (form-urlencoded)
 *   GET  /api/duitku/check?orderId=... -> login wajib; status invoice
 *
 * Secret (Cloudflare Pages > Settings > Variables and secrets):
 *   DUITKU_MERCHANT_CODE, DUITKU_API_KEY,
 *   DUITKU_ENV ('sandbox' | 'production', default sandbox),
 *   SUPABASE_SERVICE_ROLE_KEY
 * Tanpa secret lengkap: status enabled=false dan UI menampilkan
 * "segera hadir" rapi, bukan error. API key tidak pernah ke browser.
 *
 * Signature mengikuti docs.duitku.com/pop/id (Des 2026, HMAC-SHA256 V2):
 *   createInvoice header x-duitku-signature =
 *     HMAC_SHA256(merchantCode + timestamp + sha256(minify(json)), apiKey)
 *   callback signature =
 *     HMAC_SHA256(merchantCode + amount + merchantOrderId + reference
 *                 + paymentCode + resultCode + publisherOrderId, apiKey)
 * Metode yang diizinkan HANYA QRIS + e-wallet (SP/DA/OV/SA/LA):
 * VA/retail/kartu potongannya Rp2.500-5.000, menghabiskan harga Premium.
 * ========================================================================== */

export const METHODS = {
  SP: 'QRIS',
  DA: 'DANA',
  OV: 'OVO',
  SA: 'ShopeePay',
  LA: 'LinkAja',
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
  const merchantCode = (env.DUITKU_MERCHANT_CODE || '').trim();
  const apiKey = (env.DUITKU_API_KEY || '').trim();
  const serviceKey = (env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const mode = (env.DUITKU_ENV || 'sandbox').trim().toLowerCase();
  return {
    merchantCode,
    apiKey,
    serviceKey,
    mode: mode === 'production' ? 'production' : 'sandbox',
    enabled: !!(merchantCode && apiKey && serviceKey),
  };
}

/* ---------------- kripto (WebCrypto, jalan di CF + node tes) ---------------- */

const enc = new TextEncoder();

export function toHex(buf) {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function sha256Hex(text) {
  return toHex(await crypto.subtle.digest('SHA-256', enc.encode(text)));
}

export async function hmacSha256Hex(text, key) {
  const k = await crypto.subtle.importKey(
    'raw', enc.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return toHex(await crypto.subtle.sign('HMAC', k, enc.encode(text)));
}

// Signature header createInvoice V2 (docs Duitku POP).
export async function createInvoiceSignature(merchantCode, timestamp, bodyJson, apiKey) {
  const bodyHash = await sha256Hex(bodyJson);
  return hmacSha256Hex(merchantCode + timestamp + bodyHash, apiKey);
}

// Signature callback V2 (docs Duitku POP).
export async function callbackSignature(p, apiKey) {
  const s = String(p.merchantCode || '') + String(p.amount || '') +
    String(p.merchantOrderId || '') + String(p.reference || '') +
    String(p.paymentCode || '') + String(p.resultCode || '') +
    String(p.publisherOrderId || '');
  return hmacSha256Hex(s, apiKey);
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

// merchantOrderId unik maks 50 char: SK + waktu base36 + acak.
export function makeOrderId(now = Date.now(), rand = Math.random) {
  const t = now.toString(36).toUpperCase();
  let r = '';
  for (let i = 0; i < 8; i++) r += 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[Math.floor(rand() * 31)];
  return `SK${t}${r}`;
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

  const orderId = makeOrderId();
  const meta = user.user_metadata || {};
  let created;
  try {
    created = await rpc(cfg, 'gateway_create_invoice', {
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

  const payload = {
    paymentAmount: amount,
    merchantOrderId: orderId,
    productDetails: `${invoice.package_name} StikerKu`,
    additionalParam: '',
    merchantUserInfo: user.email || '',
    paymentMethod: method,
    customerVaName: (meta.full_name || meta.name || 'Pengguna StikerKu').slice(0, 20),
    email: user.email || '',
    phoneNumber: '',
    itemDetails: [{ name: invoice.package_name, price: amount, quantity: 1 }],
    customerDetail: {
      firstName: (meta.full_name || meta.name || 'Pengguna').split(' ')[0],
      lastName: '',
      email: user.email || '',
      phoneNumber: '',
    },
    callbackUrl: `${SITE_ORIGIN}/api/duitku/callback`,
    returnUrl: `${SITE_ORIGIN}/pages/premium?duitku=return&order=${encodeURIComponent(orderId)}`,
    expiryPeriod: 60,
  };
  const bodyJson = JSON.stringify(payload);
  const timestamp = String(Date.now());
  const signature = await createInvoiceSignature(cfg.merchantCode, timestamp, bodyJson, cfg.apiKey);
  const url = cfg.mode === 'production'
    ? 'https://api-prod.duitku.com/api/merchant/createInvoice'
    : 'https://api-sandbox.duitku.com/api/merchant/createInvoice';

  let res, data;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-duitku-signature': signature,
        'x-duitku-timestamp': timestamp,
        'x-duitku-merchantcode': cfg.merchantCode,
        'x-duitku-signature-version': '2',
      },
      body: bodyJson,
    });
    data = await res.json().catch(() => null);
  } catch {
    return json(502, { ok: false, error: 'gateway_unreachable' });
  }
  if (!res.ok || !data || data.statusCode !== '00' || !data.paymentUrl) {
    return json(502, {
      ok: false, error: 'gateway_rejected',
      statusMessage: (data && data.statusMessage) || `HTTP ${res.status}`,
    });
  }

  // Reference disimpan untuk pencocokan callback; gagal simpan tidak
  // menggagalkan pembayaran (callback tetap cocok lewat orderId).
  try {
    await rpc(cfg, 'gateway_attach_reference', {
      p_order_id: orderId, p_reference: data.reference || '',
    });
  } catch { /* abaikan */ }

  return json(200, {
    ok: true, enabled: true, orderId, amount,
    method, paymentUrl: data.paymentUrl, reference: data.reference || null,
  });
}

async function handleCallback(request, cfg) {
  // Duitku mengharap balasan teks "SUCCESS" untuk callback valid.
  const text = (status, body) => new Response(body, {
    status, headers: { 'Content-Type': 'text/plain; charset=utf-8', ...SEC },
  });
  if (!cfg.enabled) return text(503, 'NOT CONFIGURED');

  let form;
  try { form = await request.formData(); } catch { return text(400, 'Bad Parameter'); }
  const p = {};
  for (const [k, v] of form.entries()) p[k] = String(v);

  if (!p.merchantCode || !p.amount || !p.merchantOrderId || !p.signature) {
    return text(400, 'Bad Parameter');
  }
  if (p.merchantCode !== cfg.merchantCode) return text(400, 'Bad Merchant');
  const expected = await callbackSignature(p, cfg.apiKey);
  if (!safeEqual(expected, p.signature)) return text(400, 'Bad Signature');

  const amount = Number(p.amount);
  try {
    if (p.resultCode === '00') {
      const out = await rpc(cfg, 'gateway_mark_paid', {
        p_order_id: p.merchantOrderId,
        p_amount: Number.isInteger(amount) ? amount : -1,
        p_reference: p.reference || '',
        p_payment_code: p.paymentCode || '',
        p_result_code: p.resultCode,
      });
      // Nominal tidak cocok / invoice tidak dikenal: jangan SUCCESS,
      // biar Duitku mengulang & masalahnya terlihat di log mereka.
      if (!out || !out.ok) return text(400, 'Rejected');
    } else if (p.resultCode === '02' || p.resultCode === '01') {
      await rpc(cfg, 'gateway_mark_failed', {
        p_order_id: p.merchantOrderId, p_result_code: p.resultCode,
      });
    }
    // resultCode lain (pending): tidak mengubah apa-apa.
  } catch {
    return text(500, 'DB Error');
  }
  return text(200, 'SUCCESS');
}

async function handleCheck(request, cfg, url) {
  if (!cfg.enabled) return json(200, { ok: false, enabled: false, error: 'not_configured' });
  const user = await verifyUser(request);
  if (!user) return json(401, { ok: false, error: 'not_logged_in' });
  const orderId = url.searchParams.get('orderId') || '';
  if (!orderId) return json(400, { ok: false, error: 'bad_request' });
  try {
    const out = await rpc(cfg, 'gateway_invoice_status', {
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
  const action = url.pathname.replace(/^\/api\/duitku\/?/, '').replace(/\/$/, '');
  const cfg = config(env || {});

  if (request.method === 'GET' && action === 'status') {
    return json(200, {
      ok: true, enabled: cfg.enabled, mode: cfg.enabled ? cfg.mode : null,
      methods: Object.entries(METHODS).map(([code, label]) => ({ code, label })),
    });
  }
  if (request.method === 'POST' && action === 'create') return handleCreate(request, cfg);
  if (request.method === 'POST' && action === 'callback') return handleCallback(request, cfg);
  if (request.method === 'GET' && action === 'check') return handleCheck(request, cfg, url);
  return json(404, { ok: false, error: 'not_found' });
}
