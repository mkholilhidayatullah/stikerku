/* Clipper StikerKu — logika murni (diuji di tests/clipper.test.js). */
(function (root) {
  'use strict';
  var STYLES = [
    { key: 'karaoke', name: 'Karaoke Kuning' },
    { key: 'putih', name: 'Putih Tebal' },
    { key: 'kotak', name: 'Kotak Hitam' },
  ];
  var DURATIONS = [15, 30, 60];
  function validateInput(o) {
    o = o || {};
    if (!o.hasFile && !/^https?:\/\/\S+$/i.test(String(o.url || '').trim())) {
      return 'Tempel tautan video yang valid atau upload berkas MP4.';
    }
    if (DURATIONS.indexOf(Number(o.duration)) === -1) return 'Durasi clip pilih 15, 30, atau 60 detik.';
    if (!(Number(o.start) >= 0)) return 'Detik mulai tidak boleh negatif.';
    return null;
  }
  function wordsToText(words) {
    return (words || []).map(function (w) { return w.w; }).join(' ');
  }
  /* Koreksi pengguna: jumlah kata sama → timestamp lama dipertahankan;
     beda → bagi rata durasi (jujur, sinkron kasar). */
  function applyCorrection(oldWords, text, duration) {
    var ws = String(text || '').trim().split(/\s+/).filter(Boolean);
    if (!ws.length) return [];
    if (oldWords && oldWords.length === ws.length) {
      return ws.map(function (w, i) { return { w: w, start: oldWords[i].start, end: oldWords[i].end }; });
    }
    var step = duration / ws.length;
    return ws.map(function (w, i) {
      return { w: w, start: +(i * step).toFixed(3), end: +((i + 1) * step).toFixed(3) };
    });
  }
  var api = { STYLES: STYLES, DURATIONS: DURATIONS, validateInput: validateInput, wordsToText: wordsToText, applyCorrection: applyCorrection };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.ClipperCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
