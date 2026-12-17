/* Tes pembayaran otomatis Duitku (16 Des 2026).
   - Signature createInvoice/callback V2 lawan hitungan HMAC independen.
   - Callback: valid, dobel (idempoten), signature palsu, nominal
     manipulasi ditolak, metode VA/retail/kartu ditolak.
   - Tanpa secret: status enabled=false (UI nonaktif rapi).
   - Kontrak statis SQL + HTML. */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');
const root = path.join(__dirname, '..');
let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };

/* --- muat Pages Function (ESM) lewat vm --- */
const src = fs.readFileSync(path.join(root, 'functions/api/duitku/[[path]].js'), 'utf8')
  .replace(/^export /gm, '');
const sandbox = { crypto: globalThis.crypto, TextEncoder, URL, Response, Request, FormData, console };
vm.createContext(sandbox);
vm.runInContext(src + '\n;globalThis.__api={METHODS,sha256Hex,hmacSha256Hex,createInvoiceSignature,callbackSignature,safeEqual,isAllowedMethod,makeOrderId,onRequest};', sandbox);
const F = sandbox.__api;

const ui = require(path.join(root, 'assets/js/duitku.js'));

(async () => {
  const apiKey = 'test-api-key-rahasia';
  const merchantCode = 'DXXXX';

  /* signature createInvoice V2 */
  const body = JSON.stringify({ paymentAmount: 5000, merchantOrderId: 'SKTEST1' });
  const ts = '1773728479616';
  const expectCreate = crypto.createHmac('sha256', apiKey)
    .update(merchantCode + ts + crypto.createHash('sha256').update(body).digest('hex'))
    .digest('hex');
  ok(await F.createInvoiceSignature(merchantCode, ts, body, apiKey) === expectCreate,
    'signature createInvoice V2 cocok hitungan independen');

  /* signature callback V2 */
  const p = {
    merchantCode, amount: '5000', merchantOrderId: 'SKTEST1',
    reference: 'DXXXXREF', paymentCode: 'DA', resultCode: '00',
    publisherOrderId: 'PUB123',
  };
  const expectCb = crypto.createHmac('sha256', apiKey)
    .update('DXXXX5000SKTEST1DXXXXREFDA00PUB123').digest('hex');
  const sig = await F.callbackSignature(p, apiKey);
  ok(sig === expectCb, 'signature callback V2 cocok hitungan independen');
  ok(F.safeEqual(sig, sig) && !F.safeEqual(sig, sig.replace(/.$/, '0') === sig ? sig.replace(/.$/, '1') : sig.replace(/.$/, '0')),
    'safeEqual membedakan signature');

  /* metode hanya QRIS + e-wallet */
  ok(['SP', 'DA', 'OV', 'SA', 'LA'].every(F.isAllowedMethod), 'QRIS+e-wallet diizinkan');
  ok(!['BC', 'M2', 'BT', 'FT', 'IR', 'VC'].some(F.isAllowedMethod), 'VA/retail/kartu ditolak');
  ok(ui.isAllowedMethod('DA') && !ui.isAllowedMethod('BC'), 'UI metode sama dengan server');
  ok(F.makeOrderId().length <= 50, 'merchantOrderId <= 50 char');

  /* tanpa secret: nonaktif rapi */
  let res = await F.onRequest({
    request: new Request('https://stikerku.pages.dev/api/duitku/status'), env: {},
  });
  let data = await res.json();
  ok(res.status === 200 && data.enabled === false && data.methods.length === 5,
    'status tanpa secret enabled=false');

  /* callback simulasi dengan RPC mock */
  const env = {
    DUITKU_MERCHANT_CODE: merchantCode, DUITKU_API_KEY: apiKey,
    DUITKU_ENV: 'sandbox', SUPABASE_SERVICE_ROLE_KEY: 'svc-test',
  };
  let rpcCalls = [];
  let rpcReply = { ok: true, already: false };
  sandbox.fetch = async (url, opts) => {
    rpcCalls.push({ url: String(url), body: JSON.parse(opts.body) });
    return { ok: true, status: 200, json: async () => rpcReply };
  };
  const cbReq = (params) => new Request('https://stikerku.pages.dev/api/duitku/callback', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params).toString(),
  });

  res = await F.onRequest({ request: cbReq({ ...p, signature: sig }), env });
  ok(res.status === 200 && (await res.text()) === 'SUCCESS', 'callback valid -> SUCCESS');
  ok(rpcCalls.length === 1 && rpcCalls[0].url.includes('gateway_mark_paid') &&
     rpcCalls[0].body.p_amount === 5000, 'callback memanggil gateway_mark_paid nominal benar');

  rpcReply = { ok: true, already: true };
  res = await F.onRequest({ request: cbReq({ ...p, signature: sig }), env });
  ok(res.status === 200 && (await res.text()) === 'SUCCESS', 'callback dobel idempoten -> SUCCESS');

  rpcCalls = [];
  res = await F.onRequest({ request: cbReq({ ...p, signature: 'f'.repeat(64) }), env });
  ok(res.status === 400 && rpcCalls.length === 0, 'signature palsu ditolak sebelum RPC');

  /* nominal dimanipulasi: signature dihitung ulang penyerang tanpa key
     tetap gagal; dan bila RPC bilang amount_mismatch, bukan SUCCESS */
  const pBad = { ...p, amount: '1000' };
  res = await F.onRequest({ request: cbReq({ ...pBad, signature: sig }), env });
  ok(res.status === 400, 'nominal diubah -> signature tidak cocok ditolak');
  rpcReply = { ok: false, error: 'amount_mismatch' };
  const sigBadAmt = await F.callbackSignature(pBad, apiKey);
  res = await F.onRequest({ request: cbReq({ ...pBad, signature: sigBadAmt }), env });
  ok(res.status === 400, 'amount_mismatch dari DB -> bukan SUCCESS');

  /* create tanpa login ditolak */
  sandbox.fetch = async () => ({ ok: false, status: 401, json: async () => ({}) });
  res = await F.onRequest({
    request: new Request('https://stikerku.pages.dev/api/duitku/create', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ packageId: '30d', method: 'DA' }),
    }), env,
  });
  ok(res.status === 401, 'create tanpa login 401');

  /* kontrak SQL */
  const sql = fs.readFileSync(path.join(root, 'supabase/payment-duitku.sql'), 'utf8');
  ok(/v_package\.price_idr/.test(sql), 'SQL nominal dari premium_packages');
  ok(sql.includes("p_amount is distinct from v_invoice.amount_idr"), 'SQL tolak nominal callback beda');
  ok(sql.includes("v_invoice.status = 'approved'") && sql.includes("'already', true"),
    'SQL callback dobel idempoten');
  ok((sql.match(/revoke all on function public\.gateway_/g) || []).length === 5,
    'SQL semua RPC gateway dicabut dari publik');
  ok((sql.match(/to service_role;/g) || []).length === 5, 'SQL RPC hanya service_role');
  ok(!/DUITKU_API_KEY\s*=\s*['"][A-Za-z0-9]/.test(sql + src), 'tidak ada API key hardcode');

  /* kontrak HTML */
  const html = fs.readFileSync(path.join(root, 'pages/premium.html'), 'utf8');
  ok(html.includes('id="bayar-otomatis"') && html.includes('data-gw-package="30d"'),
    'HTML panel bayar otomatis ada');
  ok(!html.includes('Bayar Manual via DANA') && !html.includes('id="bayar"'),
    'HTML manual DANA dihapus dari UI (backend tetap)');
  ok(!/Virtual Account|Indomaret|Alfamart/.test(html.split('bayar-otomatis')[1].split('</section>')[0]),
    'HTML panel otomatis tanpa VA/retail');

  console.log(fails ? `\n${fails} FAIL` : '\nSEMUA LULUS');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
