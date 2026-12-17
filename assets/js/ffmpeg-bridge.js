/* ============================================================================
 * STIKERKU.ID — ffmpeg-bridge.js  (satu-satunya ES module di situs ini)
 *
 * KEPUTUSAN DESAIN — kenapa file ini berbentuk module + global bridge:
 * Semua script lain di situs ini adalah classic script (bukan module),
 * jadi bridge ini dimuat dengan <script type="module"> dan mengekspos
 * satu global kecil, window.StikerKuFF, yang bisa dipanggil studio.js:
 *
 *   await StikerKuFF.load(onProgress)               // muat ffmpeg (malas)
 *   const blob = await StikerKuFF.exec({ inputs, args, outputName, mime,
 *                                        timeout, onProgress })
 *   StikerKuFF.isLoaded()
 *
 * Pustaka @ffmpeg/ffmpeg SENGAJA tidak diimpor statis di baris atas file:
 * ia diambil dengan dynamic import() di dalam load(), sehingga
 *   (1) halaman Studio tetap ringan dan semua fitur non-ffmpeg (termasuk
 *       stiker foto .webp via canvas) tetap jalan walau CDN gagal/offline;
 *   (2) unduhan besar (core wasm ±31 MB) hanya terjadi saat ekspor
 *       pertama yang benar-benar membutuhkan ffmpeg dimulai.
 *
 * Core yang dipakai adalah @ffmpeg/core SINGLE-THREAD (bukan core-mt):
 * hosting statis (GitHub Pages / Cloudflare Pages) tidak dapat memasang
 * header COOP/COEP yang dibutuhkan SharedArrayBuffer oleh core-mt.
 *
 * Pola pemuatan mengikuti dokumentasi resmi ffmpeg.wasm:
 * - coreURL & wasmURL diubah menjadi blob URL dengan toBlobURL agar
 *   lolos aturan same-origin untuk worker.
 * - classWorkerURL: worker kelas @ffmpeg/ffmpeg juga harus same-origin,
 *   jadi kita beri blob URL berisi SATU baris import() ke URL CDN worker
 *   aslinya. Impor relatif di dalam worker.js (./const.js, dst.) tetap
 *   mengacu ke URL CDN worker itu sendiri, sehingga tetap bisa dimuat.
 *
 * Kegagalan memuat (offline, CDN down) melempar Error('ffmpeg-load-failed')
 * dan kegagalan proses melempar Error('ffmpeg-exec-failed'); studio.js
 * menerjemahkannya menjadi pesan maskot berbahasa Indonesia.
 * ========================================================================== */

const FFMPEG_ESM = 'https://cdn.jsdelivr.net/npm/@ffmpeg/ffmpeg@0.12.15/dist/esm/index.js';
const FFMPEG_WORKER = 'https://cdn.jsdelivr.net/npm/@ffmpeg/ffmpeg@0.12.15/dist/esm/worker.js';
const UTIL_ESM = 'https://cdn.jsdelivr.net/npm/@ffmpeg/util@0.12.2/dist/esm/index.js';
const CORE_BASE = 'https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/esm';

let ffmpegInstance = null;
let utilMod = null;
let loadPromise = null;
let activeProgress = null;

function emitProgress(p) {
  if (!activeProgress) return;
  const v = (typeof p === 'number' && isFinite(p)) ? Math.max(0, Math.min(1, p)) : 0;
  try { activeProgress(v); } catch (e) { /* callback UI tidak boleh merusak proses */ }
}

async function load(onProgress) {
  if (onProgress) activeProgress = onProgress;
  if (ffmpegInstance && ffmpegInstance.loaded) return true;
  if (loadPromise) return loadPromise;
  loadPromise = (async () => {
    const ffmpegMod = await import(FFMPEG_ESM);
    utilMod = await import(UTIL_ESM);
    const ff = new ffmpegMod.FFmpeg();
    ff.on('progress', (event) => emitProgress(event && event.progress));
    const workerBlob = new Blob(
      ['import "' + FFMPEG_WORKER + '";'],
      { type: 'text/javascript' }
    );
    const classWorkerURL = URL.createObjectURL(workerBlob);
    await ff.load({
      classWorkerURL: classWorkerURL,
      coreURL: await utilMod.toBlobURL(CORE_BASE + '/ffmpeg-core.js', 'text/javascript'),
      wasmURL: await utilMod.toBlobURL(CORE_BASE + '/ffmpeg-core.wasm', 'application/wasm')
    });
    ffmpegInstance = ff;
    return true;
  })();
  try {
    return await loadPromise;
  } catch (cause) {
    // Gagal memuat: bersihkan janji agar klik ekspor berikutnya bisa mencoba lagi.
    loadPromise = null;
    const err = new Error('ffmpeg-load-failed');
    err.cause = cause;
    throw err;
  }
}

/**
 * exec({ inputs:[{name, file}], args, outputName, mime, timeout, onProgress })
 * Menulis semua input ke FS ffmpeg, menjalankan args (array string persis
 * seperti yang dibangun studio-core.js), membaca outputName, lalu
 * membersihkan file-file sementara. Mengembalikan Blob hasil.
 */
/* Antrean exec: satu instance ffmpeg + satu FS dipakai bersama,
   jadi dua ekspor bersamaan (mis. Studio + Poster Lagu, atau klik
   dobel) harus jalan BERURUTAN — kalau tidak, file input/output
   bernama sama saling menimpa dan progresnya tercampur. Panggilan
   berikutnya menunggu yang sedang jalan selesai (sukses/gagal). */
let execQueue = Promise.resolve();
function exec(options) {
  const run = () => execOnce(options);
  const result = execQueue.then(run, run);
  execQueue = result.then(() => {}, () => {});
  return result;
}

async function execOnce(options) {
  const opts = options || {};
  const inputs = opts.inputs || [];
  const outputName = opts.outputName;
  const timeout = typeof opts.timeout === 'number' ? opts.timeout : 180000;
  await load(opts.onProgress);
  if (opts.onProgress) activeProgress = opts.onProgress;
  const ff = ffmpegInstance;
  const written = [];
  try {
    for (const inp of inputs) {
      await ff.writeFile(inp.name, await utilMod.fetchFile(inp.file));
      written.push(inp.name);
    }
    const code = await ff.exec(opts.args, timeout);
    if (code !== 0) {
      const err = new Error('ffmpeg-exec-failed');
      err.exitCode = code;
      throw err;
    }
    const data = await ff.readFile(outputName);
    return new Blob([data], { type: opts.mime || 'application/octet-stream' });
  } finally {
    activeProgress = null;
    for (const name of written) {
      try { await ff.deleteFile(name); } catch (e) { /* abaikan */ }
    }
    if (outputName) {
      try { await ff.deleteFile(outputName); } catch (e) { /* abaikan */ }
    }
  }
}

/**
 * execFrames({ inputs, args, framePattern, maxFrames, timeout, onProgress })
 * Sama seperti exec(), tetapi keluaran berupa urutan frame bernomor
 * (framePattern mis. 'frame%03d.webp' -> frame001.webp, frame002.webp,
 * ...). Mengembalikan array Uint8Array, satu per frame, berurutan.
 * Dipakai Studio untuk stiker bergerak HQ: frame WebP still di-mux
 * jadi animasi di JS (studio-core.js muxAnimatedWebP), menggantikan
 * libwebp_anim yang menghasilkan blok hitam rusak. Jumlah frame tidak
 * diketahui persis di muka (filter fps), jadi frame dibaca satu-satu
 * sampai readFile gagal (file tidak ada) atau maxFrames tercapai.
 * Setiap frame dihapus dari FS setelah dibaca.
 */
function execFrames(options) {
  const run = () => execFramesOnce(options);
  const result = execQueue.then(run, run);
  execQueue = result.then(() => {}, () => {});
  return result;
}

async function execFramesOnce(options) {
  const opts = options || {};
  const inputs = opts.inputs || [];
  const pattern = opts.framePattern || 'frame%03d.webp';
  const maxFrames = typeof opts.maxFrames === 'number' ? opts.maxFrames : 260;
  const timeout = typeof opts.timeout === 'number' ? opts.timeout : 300000;
  await load(opts.onProgress);
  if (opts.onProgress) activeProgress = opts.onProgress;
  const ff = ffmpegInstance;
  const written = [];
  const frames = [];
  try {
    for (const inp of inputs) {
      await ff.writeFile(inp.name, await utilMod.fetchFile(inp.file));
      written.push(inp.name);
    }
    const code = await ff.exec(opts.args, timeout);
    if (code !== 0) {
      const err = new Error('ffmpeg-exec-failed');
      err.exitCode = code;
      throw err;
    }
    for (let i = 1; i <= maxFrames; i++) {
      const name = pattern.replace('%03d', String(i).padStart(3, '0'));
      let data;
      try {
        data = await ff.readFile(name);
      } catch (e) {
        break; // frame berikutnya tidak ada -> urutan selesai
      }
      frames.push(data instanceof Uint8Array ? data : new Uint8Array(data));
      try { await ff.deleteFile(name); } catch (e) { /* abaikan */ }
    }
    if (!frames.length) throw new Error('ffmpeg-exec-failed');
    return frames;
  } finally {
    activeProgress = null;
    for (const name of written) {
      try { await ff.deleteFile(name); } catch (e) { /* abaikan */ }
    }
  }
}

window.StikerKuFF = {
  load: load,
  exec: exec,
  execFrames: execFrames,
  isLoaded: function () { return !!(ffmpegInstance && ffmpegInstance.loaded); }
};
