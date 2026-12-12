/* ============================================================================
 * STIKERKU.ID — creator-record.js
 * Mencatat pembuat stiker BARU untuk panel admin: bila pengguna sedang
 * login Google, job yang dikirim ke saluran dicatat ke Supabase
 * (RPC record_sticker) beserta waktu buatnya; saat terbit, statusnya
 * diperbarui (mark_sticker_published). Identitas pembuat diambil server
 * dari sesi login — klien hanya mengirim jobId + jenis stiker, jadi
 * tidak bisa dipalsukan. Tamu (belum login) tidak tercatat.
 * Email pembuat hanya terlihat admin; galeri publik tidak berubah.
 * Kegagalan pencatatan tidak pernah menghalangi pembuatan stiker.
 * ========================================================================== */
(function () {
  'use strict';

  var SUPABASE_URL = 'https://peagzyjdicvddwaewnik.supabase.co';
  var PUBLISHABLE_KEY = 'sb_publishable_Ze3ombiaz1zpak2xSVxKEg_VxSYe6M-';

  function accessToken() {
    try {
      var backup = window.localStorage.getItem('stikerku_auth_backup');
      if (backup) {
        var b = JSON.parse(backup);
        if (b && b.access_token && (!b.expires_at || b.expires_at * 1000 > Date.now())) {
          return b.access_token;
        }
      }
      for (var i = 0; i < window.localStorage.length; i++) {
        var k = window.localStorage.key(i);
        if (k && /^sb-.*-auth-token$/.test(k)) {
          var s = JSON.parse(window.localStorage.getItem(k) || '{}');
          if (s && s.access_token && (!s.expires_at || s.expires_at * 1000 > Date.now())) {
            return s.access_token;
          }
        }
      }
    } catch (e) { /* abaikan */ }
    return null;
  }

  function callRpc(name, body) {
    var token = accessToken();
    if (!token) return; // tamu: tidak tercatat
    try {
      fetch(SUPABASE_URL + '/rest/v1/rpc/' + name, {
        method: 'POST',
        headers: {
          'apikey': PUBLISHABLE_KEY,
          'Authorization': 'Bearer ' + token,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(body),
        keepalive: true
      }).catch(function () { /* abaikan */ });
    } catch (e) { /* abaikan */ }
  }

  window.StikerCreatorRecord = {
    created: function (jobId, kind) {
      if (jobId) callRpc('record_sticker', { p_job_id: String(jobId), p_kind: String(kind || '') });
    },
    published: function (jobId) {
      if (jobId) callRpc('mark_sticker_published', { p_job_id: String(jobId) });
    }
  };
})();
