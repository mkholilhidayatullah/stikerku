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
const mockFetch = async (url, opts = {}) => {
  const u = String(url);
  if (u.includes('/auth/v1/user')) {
    return new Response(JSON.stringify({ id: 'user-1', email: 'tes@example.com', user_metadata: { full_name: 'Tes Pengguna' } }),
      { status: 200, headers: { 'Content-Type': 'application/json' } });
  }
  const m = u.match(/\/rpc\/([a-z_]+)/);
  if (m) {
    const args = JSON.parse(opts.body || '{}');
    rpcCalls.push({ name: m[1], args });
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
vm.runInContext(src + '\n;globalThis.__api={METHODS,sha512Hex,notificationSignature,safeEqual,isAllowedMethod,enabledPaymentsFor,makeOrderId,parseGrossAmount,classifyNotification,onRequest};', sandbox);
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

  /* kontrak statis */
  const sql = fs.readFileSync(path.join(root, 'supabase/payment-midtrans.sql'), 'utf8');
  ok(sql.includes("gateway = 'midtrans'") && sql.includes('midtrans_mark_paid') &&
     sql.includes('payment_activations') && sql.includes('to service_role') &&
     sql.includes("p_payment_method not in ('qris', 'gopay', 'dana', 'ovo', 'shopeepay')"),
    'SQL midtrans: gateway, aktivasi sekali, service_role, metode terkunci');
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
