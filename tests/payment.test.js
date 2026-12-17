/* Tes sistem pembayaran Premium DANA (16 Des 2026).
   - Fungsi murni payment.js (format, label status, validasi bukti).
   - Kontrak statis SQL: RLS, nominal dari paket, approve sekali,
     bucket privat, tidak ada nomor DANA hardcode.
   - HTML: tombol beli, section bayar, section admin pembayaran. */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };

/* --- muat payment.js dengan stub DOM minimal --- */
global.window = {
  STIKERKU_SUPABASE: { url: 'https://example.supabase.co', anonKey: 'test' },
  supabase: { createClient: () => ({
    auth: { getSession: async () => ({ data: { session: null } }),
            onAuthStateChange: () => {}, setSession: async () => ({ data: {} }) },
    rpc: async () => ({ data: { ok: true, invoices: [] }, error: null }),
    from: () => ({ select: () => ({ eq: () => ({ order: async () => ({ data: [], error: null }) }) }) }),
    storage: { from: () => ({}) }
  }) },
  localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
  addEventListener: () => {},
  location: { origin: 'https://stikerku.pages.dev', pathname: '/pages/premium' }
};
global.document = {
  getElementById: () => null,
  querySelectorAll: () => [],
  addEventListener: () => {},
  visibilityState: 'visible'
};
eval(fs.readFileSync(path.join(root, 'assets/js/payment.js'), 'utf8'));
const T = global.window.StikerPayment && global.window.StikerPayment._test;
ok(!!T, 'StikerPayment._test terekspos');

ok(T.formatRupiah(4000) === 'Rp4.000', 'formatRupiah 4000');
ok(T.formatRupiah(5000) === 'Rp5.000', 'formatRupiah 5000');
ok(T.formatRupiah(1234567) === 'Rp1.234.567', 'formatRupiah jutaan');

const labels = {
  pending_payment: 'Menunggu Pembayaran',
  pending_verification: 'Menunggu Verifikasi Admin',
  approved: 'Disetujui — Premium Aktif', rejected: 'Ditolak Admin',
  expired: 'Kedaluwarsa', refunded: 'Dana Dikembalikan'
};
for (const [k, v] of Object.entries(labels)) {
  ok(T.statusLabel(k) === v, 'label status ' + k);
}

/* validasi meta berkas bukti */
ok(T.validateProofMeta({ type: 'image/jpeg', size: 1000, name: 'a.jpg' }).ok, 'jpeg kecil lolos');
ok(T.validateProofMeta({ type: 'image/png', size: 2 * 1024 * 1024, name: 'a.png' }).ok, 'png tepat 2MB lolos');
ok(!T.validateProofMeta({ type: 'image/png', size: 2 * 1024 * 1024 + 1, name: 'a.png' }).ok, 'lebih 2MB ditolak');
ok(!T.validateProofMeta({ type: 'application/pdf', size: 1000, name: 'a.pdf' }).ok, 'pdf ditolak');
ok(!T.validateProofMeta({ type: 'image/jpeg', size: 1000, name: 'a.png' }).ok, 'ekstensi tak cocok ditolak');
ok(!T.validateProofMeta({ type: 'image/webp', size: 0, name: 'a.webp' }).ok, 'berkas kosong ditolak');

/* magic bytes */
ok(T.detectImageType(new Uint8Array([0xFF, 0xD8, 0xFF, 0xE0, 0, 0, 0, 0, 0, 0, 0, 0])) === 'jpeg', 'magic jpeg');
ok(T.detectImageType(new Uint8Array([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0])) === 'png', 'magic png');
const webp = new Uint8Array(12); webp.set([0x52, 0x49, 0x46, 0x46], 0); webp.set([0x57, 0x45, 0x42, 0x50], 8);
ok(T.detectImageType(webp) === 'webp', 'magic webp');
ok(T.detectImageType(new Uint8Array([0x47, 0x49, 0x46, 0x38, 0, 0, 0, 0, 0, 0, 0, 0])) === null, 'gif ditolak magic');
ok(T.detectImageType(new Uint8Array([])) === null, 'kosong ditolak magic');

/* escape XSS */
ok(T.esc('<script>"x"</script>') === '&lt;script&gt;&quot;x&quot;&lt;/script&gt;', 'esc XSS');

/* --- kontrak SQL statis --- */
const sql = fs.readFileSync(path.join(root, 'supabase/payment-dana.sql'), 'utf8');
for (const t of ['premium_packages', 'payment_settings', 'payment_invoices',
                 'payment_activations', 'admin_audit_log']) {
  ok(sql.includes('create table if not exists public.' + t), 'tabel ' + t);
  ok(sql.includes('alter table public.' + t + ' enable row level security'), 'RLS ' + t);
}
for (const fn of ['create_payment_invoice', 'get_payment_settings', 'list_my_invoices',
                  'submit_payment_proof', 'admin_list_invoices', 'admin_approve_payment',
                  'admin_reject_payment', 'admin_refund_payment',
                  'admin_update_payment_settings', 'admin_update_package',
                  'admin_list_audit', 'admin_get_payment_settings']) {
  ok(sql.includes('function public.' + fn), 'RPC ' + fn);
}
ok(sql.includes("'7d'") && sql.includes('4500') && sql.includes("'30d'") && sql.includes('5500'),
   'seed paket 7d/4500 30d/5500');
ok(/invoice_id uuid[^,]*unique|unique[^)]*invoice_id/.test(sql) || sql.includes('invoice_id uuid not null unique') || /payment_activations[\s\S]{0,400}unique/.test(sql),
   'aktivasi unik per invoice');
ok(sql.includes('greatest(coalesce(') || sql.includes('greatest('), 'perpanjangan dari expiry lama');
ok(sql.includes("'payment-proofs'") && sql.includes("'payment-assets'"), 'bucket bukti+aset');
ok((sql.match(/public\s*=\s*false/g) || []).length >= 2, 'bucket privat');
ok(sql.includes('2097152'), 'batas berkas 2MB di bucket');
ok(!/08[0-9]{8,12}/.test(sql.replace(/--.*$/gm, '')), 'tidak ada nomor DANA hardcode di SQL');
ok(sql.includes('assert_admin()'), 'RPC admin dijaga assert_admin');
ok(!/grant (insert|update|delete)[^;]*payment_invoices/i.test(sql),
   'invoice tanpa grant tulis langsung');

/* --- HTML --- */
const premium = fs.readFileSync(path.join(root, 'pages/premium.html'), 'utf8');
ok(!premium.includes('data-buy-package'), 'tombol beli manual dihapus dari UI');
ok(!premium.includes('id="bayar"') && !premium.includes('payment.js'), 'section manual + payment.js dihapus dari UI (backend tetap)');
ok(!premium.includes('account-redeem-form') && !premium.includes('premium-code-form'), 'panel kode dihapus dari UI (backend tetap)');
const admin = fs.readFileSync(path.join(root, 'pages/admin.html'), 'utf8');
ok(/Pembayaran Premium/.test(admin) && /Pengaturan DANA/.test(admin) && /Log Tindakan Admin/.test(admin),
   'section admin pembayaran/pengaturan/log');
ok(admin.includes('admin-gallery-grid') && admin.includes('admin-announce-form'),
   'section admin lama tetap ada');
const payJs = fs.readFileSync(path.join(root, 'assets/js/payment.js'), 'utf8');
ok(!/08[0-9]{8,12}/.test(payJs), 'tidak ada nomor DANA hardcode di payment.js');

console.log(fails ? ('\n' + fails + ' GAGAL') : '\nSEMUA LULUS');
process.exit(fails ? 1 : 0);
