/* Tes pembayaran otomatis Midtrans (16 Des 2026).
   - signature_key SHA512 lawan hitungan independen.
   - Notifikasi: valid lunas, dobel idempoten, signature palsu ditolak
     sebelum RPC, nominal manipulasi ditolak, pending tidak menimpa,
     fraud challenge tidak mengaktifkan.
   - Metode hanya QRIS + e-wallet; VA/retail/kartu ditolak server+UI.
   - Tanpa secret: status enabled=false; create tanpa login 401.
   - Kontrak statis SQL + HTML. */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');
const root = path.join(__dirname, '..');
let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };

/* --- mock fetch: Supabase RPC + Auth, catat panggilan --- */
const rpcCalls = [];
let rpcResponder = () => ({ ok: true });
let rpcHttpError = null; // {name, status, body} -> RPC itu membalas error HTTP
let midtransStatusResponder = null;
const mockFetch = async (url, opts = {}) => {
  const u = String(url);
  if (u.includes('api.sandbox.midtrans.com/v2/')) {
    const data = midtransStatusResponder ? midtransStatusResponder(u, opts) : null;
    return new Response(JSON.stringify(data || {}),
      { status: data ? 200 : 404, headers: { 'Content-Type': 'application/json' } });
  }
  if (u.includes('/auth/v1/user')) {
    return new Response(JSON.stringify({ id: 'user-1', email: 'tes@example.com', user_metadata: { full_name: 'Tes Pengguna' } }),
      { status: 200, headers: { 'Content-Type': 'application/json' } });
  }
  const m = u.match(/\/rpc\/([a-z_]+)/);
  if (m) {
    const args = JSON.parse(opts.body || '{}');
    rpcCalls.push({ name: m[1], args });
    if (rpcHttpError && rpcHttpError.name === m[1]) {
      return new Response(JSON.stringify(rpcHttpError.body),
        { status: rpcHttpError.status, headers: { 'Content-Type': 'application/json' } });
    }
    return new Response(JSON.stringify(rpcResponder(m[1], args)),
      { status: 200, headers: { 'Content-Type': 'application/json' } });
  }
  throw new Error('fetch tak terduga: ' + u);
};

const src = fs.readFileSync(path.join(root, 'functions/api/midtrans/[[path]].js'), 'utf8')
  .replace(/^export /gm, '');
const sandbox = {
  crypto: globalThis.crypto, TextEncoder, URL, Response, Request, FormData,
  console, fetch: mockFetch, btoa: (s) => Buffer.from(s).toString('base64'),
};
vm.createContext(sandbox);
vm.runInContext(src + '\n;globalThis.__api={METHODS,sha512Hex,notificationSignature,safeEqual,isAllowedMethod,enabledPaymentsFor,makeOrderId,parseGrossAmount,classifyNotification,midtransStatusUrl,onRequest};', sandbox);
const F = sandbox.__api;
const ui = require(path.join(root, 'assets/js/midtrans.js'));

const SERVER_KEY = 'SB-Mid-server-test-rahasia';
const ENV = { MIDTRANS_SERVER_KEY: SERVER_KEY, MIDTRANS_ENV: 'sandbox', SUPABASE_SERVICE_ROLE_KEY: 'service-test' };

function notif(over = {}) {
  const p = {
    order_id: 'SKTESTORDER1', status_code: '200', gross_amount: '5500.00',
    transaction_status: 'settlement', fraud_status: 'accept',
    payment_type: 'qris', transaction_id: 'tx-123', ...over,
  };
  p.signature_key = crypto.createHash('sha512')
    .update(p.order_id + p.status_code + p.gross_amount + SERVER_KEY).digest('hex');
  return p;
}
const postNotif = (p, env = ENV) => F.onRequest({
  request: new Request('https://stikerku.pages.dev/api/midtrans/notification', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(p),
  }), env,
});

(async () => {
  /* signature */
  const p0 = notif();
  ok(await F.notificationSignature(p0, SERVER_KEY) === p0.signature_key,
    'signature_key SHA512 cocok hitungan independen');
  ok(F.safeEqual(p0.signature_key, p0.signature_key) &&
     !F.safeEqual(p0.signature_key, p0.signature_key.replace(/.$/, '0')),
    'safeEqual membedakan signature');

  /* metode */
  ok(['qris', 'gopay'].every(F.isAllowedMethod), 'QRIS+GoPay diizinkan');
  ok(!['dana', 'ovo', 'shopeepay'].some(F.isAllowedMethod), 'DANA/OVO/ShopeePay langsung ditolak (lewat QRIS)');
  ok(!['bca_va', 'permata_va', 'echannel', 'alfamart', 'indomaret', 'credit_card', 'akulaku', 'kredivo']
    .some(F.isAllowedMethod), 'VA/retail/kartu/BNPL ditolak server');
  ok(JSON.stringify(F.enabledPaymentsFor('qris')) === '["other_qris"]', 'QRIS -> enabled_payments other_qris');
  ok(JSON.stringify(F.enabledPaymentsFor('gopay')) === '["gopay"]', 'GoPay -> enabled_payments gopay');
  ok(ui.isAllowedMethod('gopay') && !ui.isAllowedMethod('bca_va'), 'UI metode sama dengan server');
  ok(F.makeOrderId().length <= 50, 'order_id <= 50 char');

  /* nominal + klasifikasi */
  ok(F.parseGrossAmount('5500.00') === 5500 && F.parseGrossAmount('4500') === 4500, 'gross_amount desimal -> integer');
  ok(F.parseGrossAmount('5500.50') === -1 && F.parseGrossAmount('abc') === -1 && F.parseGrossAmount('-5') === -1,
    'nominal bukan bulat/invalid ditolak');
  ok(F.classifyNotification(notif()) === 'paid', 'settlement 200 accept = paid');
  ok(F.classifyNotification(notif({ transaction_status: 'capture' })) === 'paid', 'capture 200 accept = paid');
  ok(F.classifyNotification(notif({ transaction_status: 'capture', fraud_status: 'challenge' })) === 'ignore',
    'fraud challenge tidak mengaktifkan');
  ok(F.classifyNotification(notif({ transaction_status: 'pending', status_code: '201' })) === 'ignore',
    'pending diabaikan (tidak menimpa lunas)');
  ok(F.classifyNotification(notif({ transaction_status: 'expire', status_code: '407' })) === 'failed',
    'expire = failed');
  ok(F.classifyNotification(notif({ transaction_status: 'settlement', status_code: '201' })) === 'ignore',
    'settlement tanpa status_code 200 tidak paid');

  /* tanpa secret: nonaktif rapi */
  let res = await F.onRequest({
    request: new Request('https://stikerku.pages.dev/api/midtrans/status'), env: {},
  });
  let data = await res.json();
  ok(res.status === 200 && data.enabled === false && data.methods.length === 2,
    'status tanpa secret enabled=false + 2 metode (QRIS+GoPay)');
  res = await postNotif(notif(), {});
  ok(res.status === 503, 'notifikasi tanpa secret 503 rapi');

  /* create tanpa login / metode mahal */
  res = await F.onRequest({
    request: new Request('https://stikerku.pages.dev/api/midtrans/create', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ packageId: '30d', method: 'qris' }),
    }), env: ENV,
  });
  ok(res.status === 401, 'create tanpa login 401');
  res = await F.onRequest({
    request: new Request('https://stikerku.pages.dev/api/midtrans/create', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token-tes' },
      body: JSON.stringify({ packageId: '30d', method: 'bca_va' }),
    }), env: ENV,
  });
  ok(res.status === 400, 'create metode VA ditolak 400');

  /* notifikasi lunas valid -> mark_paid nominal DB */
  rpcCalls.length = 0;
  rpcResponder = () => ({ ok: true, already: false, premium_expires_at: '2027-01-15T00:00:00Z' });
  res = await postNotif(notif());
  ok(res.status === 200 && rpcCalls.length === 1 && rpcCalls[0].name === 'midtrans_mark_paid' &&
     rpcCalls[0].args.p_amount === 5500 && rpcCalls[0].args.p_order_id === 'SKTESTORDER1',
    'notifikasi lunas valid -> midtrans_mark_paid 5500');

  /* dobel idempoten */
  rpcResponder = () => ({ ok: true, already: true });
  res = await postNotif(notif());
  ok(res.status === 200, 'notifikasi dobel tetap 200 idempoten');

  /* signature palsu: ditolak sebelum RPC */
  rpcCalls.length = 0;
  const palsu = notif(); palsu.signature_key = 'a'.repeat(128);
  res = await postNotif(palsu);
  ok(res.status === 403 && rpcCalls.length === 0, 'signature palsu 403 tanpa RPC');

  /* nominal dimanipulasi: signature atas nominal lain tidak cocok */
  rpcCalls.length = 0;
  const manip = notif(); manip.gross_amount = '1000.00'; // signature lama
  res = await postNotif(manip);
  ok(res.status === 403 && rpcCalls.length === 0, 'nominal dimanipulasi ditolak signature');

  /* nominal cocok signature tapi beda DB: RPC menolak -> 400 */
  rpcResponder = () => ({ ok: false, error: 'amount_mismatch' });
  res = await postNotif(notif({ gross_amount: '4500.00' }));
  ok(res.status === 400, 'amount_mismatch DB -> 400, Premium tidak aktif');

  /* pending susulan: 200 tanpa RPC */
  rpcCalls.length = 0;
  res = await postNotif(notif({ transaction_status: 'pending', status_code: '201' }));
  ok(res.status === 200 && rpcCalls.length === 0, 'pending susulan 200 tanpa mengubah status');

  /* expire -> mark_failed */
  rpcCalls.length = 0;
  rpcResponder = () => ({ ok: true, status: 'failed' });
  res = await postNotif(notif({ transaction_status: 'expire', status_code: '407' }));
  ok(res.status === 200 && rpcCalls.length === 1 && rpcCalls[0].name === 'midtrans_mark_failed',
    'expire -> midtrans_mark_failed');

  /* signature secret key (sejak 28 Okt 2026 bukan server key) */
  rpcCalls.length = 0;
  rpcResponder = () => ({ ok: true, already: false });
  const SIG_KEY = 'signature-secret-tes';
  const sigNotif = notif();
  sigNotif.signature_key = crypto.createHash('sha512')
    .update(sigNotif.order_id + sigNotif.status_code + sigNotif.gross_amount + SIG_KEY)
    .digest('hex');
  res = await postNotif(sigNotif, { ...ENV, MIDTRANS_SIGNATURE_KEY: SIG_KEY });
  ok(res.status === 200 && rpcCalls.some((c) => c.name === 'midtrans_mark_paid'),
    'notifikasi signature secret key diterima');
  res = await postNotif(sigNotif);
  ok(res.status === 403, 'tanpa MIDTRANS_SIGNATURE_KEY signature baru ditolak (akar Undelivered)');

  /* rekonsiliasi check: webhook Undelivered, Midtrans settlement */
  ok(F.midtransStatusUrl('sandbox', 'SK1') === 'https://api.sandbox.midtrans.com/v2/SK1/status' &&
     F.midtransStatusUrl('production', 'SK1') === 'https://api.midtrans.com/v2/SK1/status',
    'URL status Midtrans sandbox/production benar');
  const checkReq = () => F.onRequest({
    request: new Request('https://stikerku.pages.dev/api/midtrans/check?orderId=SKTESTORDER1', {
      headers: { Authorization: 'Bearer token-tes' },
    }), env: ENV,
  });
  let statusCalls = 0;
  rpcCalls.length = 0;
  rpcResponder = (name) => {
    if (name === 'midtrans_invoice_status') {
      statusCalls++;
      return statusCalls === 1
        ? { ok: true, status: 'pending_payment', amount_idr: 4500 }
        : { ok: true, status: 'approved', amount_idr: 4500, premium_expires_at: '2027-05-21T00:00:00Z' };
    }
    if (name === 'midtrans_mark_paid') return { ok: true, already: false };
    return { ok: true };
  };
  midtransStatusResponder = (u, opts) => {
    ok(u.endsWith('/v2/SKTESTORDER1/status') &&
       opts.headers.Authorization === 'Basic ' + Buffer.from(SERVER_KEY + ':').toString('base64'),
      'check GET status Midtrans dengan Basic auth server key');
    return {
      order_id: 'SKTESTORDER1', status_code: '200', gross_amount: '4500.00',
      transaction_status: 'settlement', payment_type: 'qris', transaction_id: 'tx-9',
    };
  };
  res = await checkReq();
  data = await res.json();
  ok(res.status === 200 && data.status === 'approved' &&
     rpcCalls.some((c) => c.name === 'midtrans_mark_paid' && c.args.p_amount === 4500),
    'check merekonsiliasi settlement -> mark_paid -> approved');

  /* rekonsiliasi nominal beda: tidak mengaktifkan */
  statusCalls = 0;
  rpcCalls.length = 0;
  midtransStatusResponder = () => ({
    order_id: 'SKTESTORDER1', status_code: '200', gross_amount: '1000.00',
    transaction_status: 'settlement', payment_type: 'qris', transaction_id: 'tx-9',
  });
  res = await checkReq();
  data = await res.json();
  ok(data.status === 'pending_payment' &&
     !rpcCalls.some((c) => c.name === 'midtrans_mark_paid'),
    'rekonsiliasi nominal tidak cocok tidak mengaktifkan');

  /* rekonsiliasi masih pending di Midtrans: tetap pending */
  statusCalls = 0;
  rpcCalls.length = 0;
  midtransStatusResponder = () => ({
    order_id: 'SKTESTORDER1', status_code: '201', gross_amount: '4500.00',
    transaction_status: 'pending', payment_type: 'qris', transaction_id: 'tx-9',
  });
  res = await checkReq();
  data = await res.json();
  ok(data.status === 'pending_payment' && rpcCalls.length === 1,
    'rekonsiliasi pending Midtrans tidak mengubah invoice');

  /* rekonsiliasi ditolak Midtrans (403 izin kunci): debug tidak diam */
  statusCalls = 0;
  rpcCalls.length = 0;
  midtransStatusResponder = () => null; // mock membalas 404
  res = await checkReq();
  data = await res.json();
  ok(data.status === 'pending_payment' && data.reconcile === 'midtrans_http_404',
    'rekonsiliasi gagal memuat kode debug midtrans_http_*');

  /* RPC mark_paid error DB: kode asli tampil, tidak tertelan generik */
  statusCalls = 0;
  rpcCalls.length = 0;
  rpcResponder = (name) => (name === 'midtrans_invoice_status'
    ? { ok: true, status: 'pending_payment', amount_idr: 4500 }
    : { ok: true });
  rpcHttpError = {
    name: 'midtrans_mark_paid', status: 500,
    body: { code: '23503', message: 'insert or update on table "premium_bindings" violates foreign key constraint' },
  };
  midtransStatusResponder = () => ({
    order_id: 'SKTESTORDER1', status_code: '200', gross_amount: '4500.00',
    transaction_status: 'settlement', payment_type: 'qris', transaction_id: 'tx-9',
  });
  res = await checkReq();
  data = await res.json();
  ok(data.status === 'pending_payment' &&
     /^rpc_error_23503_insert_or_update_on_table_premium_bindings/.test(data.reconcile || ''),
    'error RPC mark_paid tampil sebagai kode diagnostik spesifik');
  rpcHttpError = null;

  /* kontrak statis */
  const sql = fs.readFileSync(path.join(root, 'supabase/payment-midtrans.sql'), 'utf8');
  ok(sql.includes("gateway = 'midtrans'") && sql.includes('midtrans_mark_paid') &&
     sql.includes('payment_activations') && sql.includes('to service_role') &&
     sql.includes("p_payment_method not in ('qris', 'gopay', 'dana', 'ovo', 'shopeepay')"),
    'SQL midtrans: gateway, aktivasi sekali, service_role, metode terkunci');
  ok(sql.includes("c.confrelid = 'public.premium_codes'::regclass") &&
     sql.includes('drop constraint %I') &&
     sql.includes("a.attname = 'code'"),
    'SQL midtrans melepas FK premium_bindings.code (bug 23503 tidak terulang)');
  const html = fs.readFileSync(path.join(root, 'pages/premium.html'), 'utf8');
  ok(html.includes('id="bayar-otomatis"') && html.includes('data-gw-package="30d"') &&
     html.includes('Rp4.500') && html.includes('Rp5.500') && html.includes('sakurupiah.js'),
    'HTML panel otomatis harga baru + sakurupiah.js');
  const fn = fs.readFileSync(path.join(root, 'functions/api/midtrans/[[path]].js'), 'utf8');
  ok(!/SB-Mid-server-[A-Za-z0-9]/.test(fn) && !fn.includes('Mid-server-'),
    'tidak ada server key hardcode di function');

  console.log(fails ? `\n${fails} FAIL` : '\nSEMUA LULUS');
  process.exit(fails ? 1 : 0);
})();
