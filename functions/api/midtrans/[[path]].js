/* ============================================================================
 * STIKERKU.ID — Pembayaran OTOMATIS Midtrans (Cloudflare Pages Function)
 *
 * Jalur utama pembayaran Premium otomatis (Duitku = cadangan, manual
 * DANA = cadangan terakhir). Pola sama dengan functions/api/duitku:
 * secret di Cloudflare Pages settings, database Supabase lewat RPC
 * midtrans_* yang hanya bisa dipanggil service_role (lihat
 * supabase/payment-midtrans.sql).
 *
 * Endpoint:
 *   GET  /api/midtrans/status       -> {enabled, methods} (tanpa login)
 *   POST /api/midtrans/create       -> login wajib; {packageId, method}
 *                                      -> {paymentUrl, orderId, amount}
 *   POST /api/midtrans/notification -> webhook Midtrans (JSON)
 *   GET  /api/midtrans/check?orderId=... -> login wajib; status invoice
 *
 * Secret (Cloudflare Pages > Settings > Variables and secrets):
 *   MIDTRANS_SERVER_KEY, MIDTRANS_ENV ('sandbox' | 'production',
 *   default sandbox), SUPABASE_SERVICE_ROLE_KEY
 * Tanpa secret lengkap: status enabled=false dan UI menampilkan
 * "segera hadir" rapi, bukan error. Server key tidak pernah ke browser.
 *
 * Mengikuti docs.midtrans.com (Des 2026):
 *   Snap create: POST https://app.sandbox.midtrans.com/snap/v1/transactions
 *     (production: app.midtrans.com), Authorization Basic
 *     base64(serverKey + ':'), transaction_details {order_id,
 *     gross_amount}, enabled_payments, callbacks.finish.
 *     Respons {token, redirect_url}.
 *   enabled_payments: e-wallet gopay/ovo/dana/shopeepay, QRIS lain
 *     other_qris (gopay/shopeepay juga membawa QRIS-nya masing-masing).
 *   Notification signature_key =
 *     SHA512(order_id + status_code + gross_amount + serverKey)
 *     gross_amount dipakai persis seperti dikirim ("5500.00").
 *   Sukses: status_code 200 + transaction_status settlement/capture
 *     + fraud_status accept. Notifikasi bisa dobel / tidak urut:
 *     handler idempoten, pending tidak menimpa yang sudah lunas.
 * Metode HANYA QRIS + e-wallet: VA/retail/kartu potongan flat
 * Rp2.500-5.000, menghabiskan harga Premium Rp4.500/Rp5.500.
 * ========================================================================== */

// Starter Pack individu hanya QRIS + GoPay yang aktif; DANA/OVO/ShopeePay
// masuk lewat QRIS. Metode di luar ini ditolak sebelum ke Snap.
export const METHODS = {
  qris: { label: 'QRIS', enabledPayments: ['other_qris'] },
  gopay: { label: 'GoPay', enabledPayments: ['gopay'] },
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
  const serverKey = (env.MIDTRANS_SERVER_KEY || '').trim();
  // Sejak 28 Okt 2026 signature_key notifikasi dihitung dengan
  // Signature Secret Key (Access Keys), BUKAN Server Key lagi
  // (docs.midtrans.com/docs/access-keys). Tanpa env ini webhook
  // asli ditolak 403 bad_signature dan tercatat Undelivered.
  const signatureKey = (env.MIDTRANS_SIGNATURE_KEY || '').trim();
  const serviceKey = (env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const mode = (env.MIDTRANS_ENV || 'sandbox').trim().toLowerCase();
  return {
    serverKey,
    signatureKey,
    serviceKey,
    mode: mode === 'production' ? 'production' : 'sandbox',
    enabled: !!(serverKey && serviceKey),
  };
}

/* ---------------- kripto (WebCrypto, jalan di CF + node tes) ---------------- */

const enc = new TextEncoder();

export function toHex(buf) {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function sha512Hex(text) {
  return toHex(await crypto.subtle.digest('SHA-512', enc.encode(text)));
}

// signature_key notifikasi Midtrans (docs: Handling HTTP Notification).
export async function notificationSignature(p, serverKey) {
  return sha512Hex(
    String(p.order_id || '') + String(p.status_code || '') +
    String(p.gross_amount || '') + serverKey);
}

// Bandingkan signature tanpa bocor waktu (panjang tetap hex 128).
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

export function enabledPaymentsFor(code) {
  return isAllowedMethod(code) ? METHODS[code].enabledPayments.slice() : null;
}

// order_id unik maks 50 char alfanumerik: SK + waktu base36 + acak.
export function makeOrderId(now = Date.now(), rand = Math.random) {
  const t = now.toString(36).toUpperCase();
  let r = '';
  for (let i = 0; i < 8; i++) r += 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[Math.floor(rand() * 31)];
  return `SK${t}${r}`;
}

// gross_amount notifikasi berbentuk string desimal ("5500.00").
// Kembalikan integer rupiah, atau -1 bila bukan nominal bulat valid.
export function parseGrossAmount(v) {
  const s = String(v == null ? '' : v).trim();
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return -1;
  const n = Number(s);
  return Number.isInteger(n) && n > 0 ? n : -1;
}

// Klasifikasi notifikasi setelah signature terbukti valid.
// 'paid' hanya status_code 200 + settlement/capture + fraud accept
// (fraud_status tidak ada pada e-wallet/QRIS = boleh; challenge/deny
// tidak pernah mengaktifkan Premium).
export function classifyNotification(p) {
  const ts = String(p.transaction_status || '');
  const fraud = String(p.fraud_status || '');
  if ((ts === 'settlement' || ts === 'capture') &&
      String(p.status_code || '') === '200' &&
      fraud !== 'deny' && fraud !== 'challenge') {
    return 'paid';
  }
  if (ts === 'deny' || ts === 'cancel' || ts === 'expire' || ts === 'failure') {
    return 'failed';
  }
  // pending / capture challenge / refund / lainnya: catat saja,
  // jangan aktifkan, jangan gagalkan (refund ditangani manual admin).
  return 'ignore';
}

/* ---------------- Supabase ---------------- */

// Slug aman dari pesan error PostgREST (nama kolom/constraint saja,
// tanpa secret) agar kegagalan RPC tidak tertelan kode generik.
export function rpcErrorSlug(data) {
  const raw = `${(data && data.code) || ''} ${(data && data.message) || ''}`;
  return raw.toLowerCase().replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '').slice(0, 80) || 'unknown';
}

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
  if (!res.ok) {
    const err = new Error(`rpc ${name} ${res.status}`);
    err.rpcSlug = rpcErrorSlug(data);
    throw err;
  }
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
    created = await rpc(cfg, 'midtrans_create_invoice', {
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

  const name = meta.full_name || meta.name || 'Pengguna StikerKu';
  const payload = {
    transaction_details: { order_id: orderId, gross_amount: amount },
    item_details: [{
      id: invoice.package_id, price: amount, quantity: 1,
      name: `${invoice.package_name} StikerKu`.slice(0, 50),
    }],
    customer_details: {
      first_name: name.split(' ')[0].slice(0, 20),
      last_name: name.split(' ').slice(1).join(' ').slice(0, 20),
      email: user.email || '',
    },
    enabled_payments: enabledPaymentsFor(method),
    callbacks: { finish: `${SITE_ORIGIN}/pages/premium?midtrans=return` },
    expiry: { unit: 'minutes', duration: 60 },
    custom_field1: invoice.package_id,
  };
  const url = cfg.mode === 'production'
    ? 'https://app.midtrans.com/snap/v1/transactions'
    : 'https://app.sandbox.midtrans.com/snap/v1/transactions';

  let res, data;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: 'Basic ' + btoa(cfg.serverKey + ':'),
      },
      body: JSON.stringify(payload),
    });
    data = await res.json().catch(() => null);
  } catch {
    return json(502, { ok: false, error: 'gateway_unreachable' });
  }
  if (!res.ok || !data || !data.redirect_url) {
    return json(502, {
      ok: false, error: 'gateway_rejected',
      statusMessage: (data && (data.error_messages || []).join('; ')) || `HTTP ${res.status}`,
    });
  }

  // Token Snap disimpan sebagai reference untuk pencocokan/audit;
  // gagal simpan tidak menggagalkan pembayaran (notifikasi tetap
  // cocok lewat order_id).
  try {
    await rpc(cfg, 'midtrans_attach_reference', {
      p_order_id: orderId, p_reference: data.token || '',
    });
  } catch { /* abaikan */ }

  return json(200, {
    ok: true, enabled: true, orderId, amount,
    method, paymentUrl: data.redirect_url,
  });
}

async function handleNotification(request, cfg) {
  if (!cfg.enabled) return json(503, { ok: false, error: 'not_configured' });

  let p;
  try { p = await request.json(); } catch { return json(400, { ok: false, error: 'bad_request' }); }
  if (!p || !p.order_id || !p.status_code || !p.gross_amount || !p.signature_key) {
    return json(400, { ok: false, error: 'bad_request' });
  }
  // Terima signature dari Signature Secret Key (baru) maupun Server
  // Key (lama, masa transisi) — dua-duanya rahasia server.
  const keys = [cfg.signatureKey, cfg.serverKey].filter(Boolean);
  let signatureOk = false;
  for (const key of keys) {
    if (safeEqual(await notificationSignature(p, key), p.signature_key)) {
      signatureOk = true;
      break;
    }
  }
  if (!signatureOk) {
    return json(403, { ok: false, error: 'bad_signature' });
  }

  const kind = classifyNotification(p);
  try {
    if (kind === 'paid') {
      const out = await rpc(cfg, 'midtrans_mark_paid', {
        p_order_id: String(p.order_id),
        p_amount: parseGrossAmount(p.gross_amount),
        p_reference: String(p.transaction_id || ''),
        p_payment_code: String(p.payment_type || ''),
        p_result_code: String(p.transaction_status || ''),
      });
      // Nominal tidak cocok / invoice tidak dikenal: balas non-200
      // supaya Midtrans mengulang & masalahnya terlihat, Premium
      // TIDAK diaktifkan.
      if (!out || !out.ok) return json(400, { ok: false, error: (out && out.error) || 'rejected' });
    } else if (kind === 'failed') {
      await rpc(cfg, 'midtrans_mark_failed', {
        p_order_id: String(p.order_id),
        p_result_code: String(p.transaction_status || ''),
      });
    }
    // 'ignore' (pending/challenge/refund): 200 agar tidak diulang,
    // tanpa mengubah status — pending susulan tidak menimpa lunas.
  } catch (e) {
    return json(500, {
      ok: false, error: 'db_unavailable',
      detail: (e && e.rpcSlug) || 'net',
    });
  }
  return json(200, { ok: true });
}

// Verifikasi server-ke-server ke Midtrans (cadangan bila webhook
// Undelivered/tidak sampai): GET /v2/{order_id}/status dengan Basic
// auth server key. Respons memakai field yang sama dengan notifikasi.
export function midtransStatusUrl(mode, orderId) {
  const host = mode === 'production' ? 'api.midtrans.com' : 'api.sandbox.midtrans.com';
  return `https://${host}/v2/${encodeURIComponent(orderId)}/status`;
}

async function fetchMidtransStatus(cfg, orderId) {
  const res = await fetch(midtransStatusUrl(cfg.mode, orderId), {
    headers: {
      Accept: 'application/json',
      Authorization: 'Basic ' + btoa(cfg.serverKey + ':'),
    },
  });
  const data = await res.json().catch(() => null);
  return { httpStatus: res.status, data };
}

// Rekonsiliasi invoice pending langsung ke Midtrans; aktivasi lewat
// RPC idempoten yang sama dengan webhook. Nominal wajib cocok invoice.
// Mengembalikan {changed, debug}: debug kode pendek tanpa secret agar
// kegagalan (mis. 403 izin kunci) tidak diam-diam.
async function reconcilePending(cfg, orderId, invoice) {
  let fetched;
  try {
    fetched = await fetchMidtransStatus(cfg, orderId);
  } catch {
    return { changed: false, debug: 'midtrans_unreachable' };
  }
  const st = fetched.data;
  if (!st || String(st.order_id || '') !== orderId) {
    return { changed: false, debug: `midtrans_http_${fetched.httpStatus}` };
  }
  const kind = classifyNotification(st);
  try {
    if (kind === 'paid') {
      if (parseGrossAmount(st.gross_amount) !== Number(invoice.amount_idr)) {
        return { changed: false, debug: 'amount_mismatch' };
      }
      const out = await rpc(cfg, 'midtrans_mark_paid', {
        p_order_id: orderId,
        p_amount: Number(invoice.amount_idr),
        p_reference: String(st.transaction_id || ''),
        p_payment_code: String(st.payment_type || ''),
        p_result_code: String(st.transaction_status || ''),
      });
      return out && out.ok
        ? { changed: true, debug: 'reconciled_paid' }
        : { changed: false, debug: `rpc_${(out && out.error) || 'rejected'}` };
    }
    if (kind === 'failed') {
      await rpc(cfg, 'midtrans_mark_failed', {
        p_order_id: orderId,
        p_result_code: String(st.transaction_status || ''),
      });
      return { changed: true, debug: 'reconciled_failed' };
    }
  } catch (e) {
    return { changed: false, debug: `rpc_error_${(e && e.rpcSlug) || 'net'}` };
  }
  return {
    changed: false,
    debug: `midtrans_${String(st.transaction_status || 'unknown')}_${String(st.status_code || '')}`,
  };
}

async function handleCheck(request, cfg, url) {
  if (!cfg.enabled) return json(200, { ok: false, enabled: false, error: 'not_configured' });
  const user = await verifyUser(request);
  if (!user) return json(401, { ok: false, error: 'not_logged_in' });
  const orderId = url.searchParams.get('orderId') || '';
  if (!orderId) return json(400, { ok: false, error: 'bad_request' });
  try {
    let out = await rpc(cfg, 'midtrans_invoice_status', {
      p_order_id: orderId, p_user_id: user.id,
    });
    // Webhook bisa Undelivered: invoice masih pending padahal di
    // Midtrans sudah settlement. Cek langsung server-ke-server,
    // lalu baca ulang status invoice dari DB.
    if (out && out.ok && out.status === 'pending_payment') {
      const rec = await reconcilePending(cfg, orderId, out)
        .catch(() => ({ changed: false, debug: 'reconcile_error' }));
      if (rec.changed) {
        out = await rpc(cfg, 'midtrans_invoice_status', {
          p_order_id: orderId, p_user_id: user.id,
        });
      }
      if (out && typeof out === 'object') out.reconcile = rec.debug;
    }
    return json(200, out || { ok: false, error: 'not_found' });
  } catch {
    return json(502, { ok: false, error: 'db_unavailable' });
  }
}

export async function onRequest(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const action = url.pathname.replace(/^\/api\/midtrans\/?/, '').replace(/\/$/, '');
  const cfg = config(env || {});

  if (request.method === 'GET' && action === 'status') {
    return json(200, {
      ok: true, enabled: cfg.enabled, mode: cfg.enabled ? cfg.mode : null,
      methods: Object.entries(METHODS).map(([code, m]) => ({ code, label: m.label })),
    });
  }
  if (request.method === 'POST' && action === 'create') return handleCreate(request, cfg);
  if (request.method === 'POST' && action === 'notification') return handleNotification(request, cfg);
  if (request.method === 'GET' && action === 'check') return handleCheck(request, cfg, url);
  return json(404, { ok: false, error: 'not_found' });
}
