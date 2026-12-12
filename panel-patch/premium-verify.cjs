'use strict';
/* ============================================================================
 * premium-verify.cjs — verifikasi Premium AKUN untuk panel 661.
 *
 * Masalah: fitur Premium server (prioritas antrean, durasi 60 dtk,
 * teks animasi, TTS, hapus latar, Emoji Mix) selama ini hanya menerima
 * premiumCode dari localStorage. Pengguna Premium akun yang login di
 * perangkat baru tidak punya kode tersimpan (kode sudah hangus saat
 * aktivasi) sehingga fitur terkunci walau bintangnya tampil.
 *
 * Web kini mengirim settings.premiumToken (access token Supabase dari
 * sesi login Google pengguna sendiri). Panel memverifikasinya ke
 * Supabase RPC premium_status — server Supabase yang memutuskan aktif
 * atau tidak dari auth.uid() token itu, panel tidak percaya klaim
 * klien. Aturan kode sekali pakai hangus TIDAK berubah.
 *
 * Pasang di panel (sesudah backup GitHub panel, repo privat):
 *   const { verifyPremiumToken } = require('./premium-verify.cjs');
 *   // di titik validasi premium yang sekarang membaca premiumCode:
 *   const accountPremium = settings.premiumToken
 *     ? await verifyPremiumToken(settings.premiumToken) : false;
 *   const isPremium = accountPremium || validPremiumCode(settings.premiumCode);
 * ========================================================================== */

const SUPABASE_URL = 'https://peagzyjdicvddwaewnik.supabase.co';
// Publishable key: aman publik, akses dibatasi RLS + RPC.
const PUBLISHABLE_KEY = 'sb_publishable_Ze3ombiaz1zpak2xSVxKEg_VxSYe6M-';

// Cache singkat per token agar antrean ramai tidak membanjiri Supabase.
const cache = new Map(); // token -> { active, until }
const CACHE_MS = 60 * 1000;

async function verifyPremiumToken(token, fetchImpl) {
  if (!token || typeof token !== 'string' || token.length < 20) return false;
  const now = Date.now();
  const hit = cache.get(token);
  if (hit && hit.until > now) return hit.active;
  const doFetch = fetchImpl || globalThis.fetch;
  try {
    const res = await doFetch(SUPABASE_URL + '/rest/v1/rpc/premium_status', {
      method: 'POST',
      headers: {
        apikey: PUBLISHABLE_KEY,
        Authorization: 'Bearer ' + token,
        'Content-Type': 'application/json',
      },
      body: '{}',
    });
    if (!res.ok) return false;
    const data = await res.json().catch(() => null);
    const active = !!(data && data.active);
    cache.set(token, { active, until: now + CACHE_MS });
    if (cache.size > 500) cache.clear();
    return active;
  } catch {
    return false; // Supabase tak terjangkau: jangan beri Premium gratis
  }
}

module.exports = { verifyPremiumToken };
