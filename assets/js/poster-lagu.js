/* Poster Lagu — 1–5 kartu pemutar kaca melayang nembus 3D di foto asli
   (jumlah poster bisa dipilih pakai centang per lagu / chip jumlah):
   foto tetap utuh latarnya, semua kartu di belakang orangnya jadi
   tidak ada poster yang numpuk menutupi orangnya. Ekspor 9:16.
   Sampul/poster tiap lagu dicari otomatis dari katalog iTunes (gratis,
   tanpa kunci) atau diunggah sendiri. Semua render lokal di canvas. */
(function () {
  'use strict';
  var W = 1080, H = 1920;
  var canvas = document.getElementById('pl-canvas');
  /* alpha:false + desynchronized: canvas selalu opaque (latar penuh)
     dan jalur gambar ke layar/encoder lebih pendek di Chrome Android,
     mengurangi frame drop saat ekspor video realtime. */
  var ctx = canvas.getContext('2d', { alpha: false, desynchronized: true });

  var DEFAULTS = [
    { title: 'Evaluasi', artist: 'Hindia' },
    { title: 'Sial', artist: 'Mahalini' },
    { title: 'Komang', artist: 'Raim Laode' },
    { title: 'Tak Segampang Itu', artist: 'Anggi Marito' },
    { title: 'Satu Bulan', artist: 'Bernadya' }
  ];
  var GRADS = [
    ['#7C3AED', '#312E81'], ['#EC4899', '#831843'], ['#F59E0B', '#7C2D12'],
    ['#06B6D4', '#164E63'], ['#22C55E', '#14532D']
  ];
  /* Susunan kartu seperti referensi: Orbit / Kipas / Baris / Kolom /
     Kolase / Satu besar. Kartu miring 3D mengikuti arah hadapnya.
     d = kedalaman 3D. SEMUA kartu belakang = digambar SEBELUM orang
     terpotong, jadi tertutup badannya dan tidak ada poster yang
     numpuk di depan menutupi orangnya.
     PENTING efek nembus: kartu harus MASUK ke zona siluet orangnya
     (kepala/bahu/badan di tengah), bukan cuma melayang di tepi atas
     & samping. Kalau kartu menghindari badan, tidak ada bagian kartu
     yang tertutup orangnya dan efek nembusnya tidak kelihatan sama
     sekali (keluhan Kholi 15 Des: "kok gak ada yg tembus"). Jadi tiap
     kartu sengaja tumpang tindih dengan kepala/bahu/badan: bagian
     yang di balik badan hilang tertutup, sisanya mengintip keluar —
     persis referensi. Anti-kepotong tepi tetap menjaga kartu utuh
     di dalam poster. */
  var LAYOUTS = [
    /* Orbit: halo rapat mengelilingi kepala/bahu, semua kartu
       sebagian tertutup kepala/bahu/lengan orangnya */
    [{ x: .13, y: .20, r: -10, d: .88, belakang: true }, { x: .57, y: .19, r: 9, d: .90, belakang: true },
     { x: .10, y: .39, r: 8, d: .88, belakang: true }, { x: .64, y: .39, r: -9, d: .88, belakang: true },
     { x: .35, y: .18, r: -4, d: .84, belakang: true }],
    /* Kipas: lima kartu membuka seperti kipas, pangkalnya di
       belakang kepala/bahu jadi ujung bawahnya tertutup orangnya */
    [{ x: .02, y: .26, r: -18, d: .82, belakang: true }, { x: .18, y: .16, r: -9, d: .86, belakang: true },
     { x: .36, y: .12, r: 0, d: .90, belakang: true }, { x: .54, y: .16, r: 9, d: .86, belakang: true },
     { x: .68, y: .26, r: 18, d: .82, belakang: true }],
    /* Baris: sebaris melengkung, barisnya turun sampai di belakang
       kepala/bahu agar kartu tengah & samping tertutup orangnya */
    [{ x: .01, y: .22, r: -7, d: .80, belakang: true }, { x: .19, y: .15, r: 5, d: .84, belakang: true },
     { x: .37, y: .13, r: -3, d: .88, belakang: true }, { x: .55, y: .15, r: 6, d: .84, belakang: true },
     { x: .71, y: .22, r: -7, d: .80, belakang: true }],
    /* Kolom: dua kolom rapat kiri-kanan badan, sisi dalamnya
       tertutup bahu/lengan orangnya */
    [{ x: .10, y: .13, r: -9, d: .86, belakang: true }, { x: .63, y: .24, r: 9, d: .88, belakang: true },
     { x: .10, y: .38, r: 7, d: .88, belakang: true }, { x: .63, y: .49, r: -8, d: .86, belakang: true },
     { x: .10, y: .60, r: -7, d: .86, belakang: true }],
    /* Kolase: tempelan acak ukuran & miring beda-beda, semuanya
       menyentuh zona kepala/bahu/badan */
    [{ x: .06, y: .14, r: -13, d: .92, belakang: true }, { x: .62, y: .15, r: 11, d: .84, belakang: true },
     { x: .34, y: .26, r: -5, d: .78, belakang: true }, { x: .09, y: .44, r: 10, d: .84, belakang: true },
     { x: .65, y: .42, r: -12, d: .90, belakang: true }],
    /* Satu besar: kartu utama besar di belakang kepala (bawahnya
       tertutup kepala/bahu), empat kecil rapat di samping badan */
    [{ x: .28, y: .10, r: -5, d: 1.28, belakang: true }, { x: .13, y: .36, r: -11, d: .66, belakang: true },
     { x: .70, y: .36, r: 11, d: .66, belakang: true }, { x: .13, y: .58, r: 9, d: .66, belakang: true },
     { x: .70, y: .58, r: -9, d: .66, belakang: true }]
  ];
  /* Jumlah poster bisa dipilih 1–5 (centang per lagu di tab Lagu,
     atau chip jumlah di tab Kartu). Posisi kartu menyesuaikan
     jumlahnya: subset posisi tiap susunan dipilih agar tetap
     seimbang mengelilingi kepala/bahu dan tetap nembus tertutup
     badan, bukan meninggalkan lubang kosong bekas kartu yang
     tidak dicentang. Indeks = posisi di LAYOUTS[layout]. */
  var SUBSETS = [
    /* Orbit */      { 2: [0, 1], 3: [0, 4, 1], 4: [0, 1, 2, 3] },
    /* Kipas */      { 2: [1, 3], 3: [0, 2, 4], 4: [0, 1, 3, 4] },
    /* Baris */      { 2: [1, 3], 3: [0, 2, 4], 4: [0, 1, 3, 4] },
    /* Kolom */      { 2: [0, 1], 3: [0, 1, 2], 4: [0, 1, 2, 3] },
    /* Kolase */     { 2: [0, 1], 3: [0, 1, 2], 4: [0, 1, 3, 4] },
    /* Satu besar */ { 2: [0, 2], 3: [0, 1, 2], 4: [0, 1, 2, 3] }
  ];
  /* satu poster saja: besar di tengah belakang kepala, bawahnya
     tertutup kepala/bahu (efek nembus tetap kelihatan) */
  var SINGLE_POS = { x: .35, y: .15, r: -4, d: 1.08, belakang: true };
  function layoutPositions(layoutIdx, n) {
    if (n >= 5) return LAYOUTS[layoutIdx];
    if (n === 1) return [layoutIdx === 5 ? LAYOUTS[5][0] : SINGLE_POS];
    return SUBSETS[layoutIdx][n].map(function (idx) { return LAYOUTS[layoutIdx][idx]; });
  }
  var BG = {
    malam: ['#171638', '#050510'], ungu: ['#7C3AED', '#2E1065'],
    senja: ['#F97316', '#831843'], laut: ['#0EA5E9', '#082F49']
  };

  var state = {
    songs: DEFAULTS.map(function (d, i) {
      return { title: d.title, artist: d.artist, cover: null, coverUrl: '', preview: '', prog: .25 + i * .13, aktif: true };
    }),
    bgImg: null, bgFile: null, cutImg: null, cutout: true, cutting: false,
    bgStyle: 'malam', cardStyle: 'kaca', layout: 0,
    dim: 0, blur: 0, glow: 45, zoom: 100, pan: 0, mirror: false, seed: 7,
    persp: 70, thick: 55, frost: 60, fx: 'asli', pendar: 15,
    kilau: true, stBurung: false, stHati: false, stBintang: false, gerak: 100, judul: '', format: 'png', durasi: 10, suara: true,
    tab: 'video', laguIdx: 0, mulai: 0, kualitas: 1080, fps: 30,
    liveVideo: null, liveUrl: '', exporting: false, selected: -1,
    /* dx/dy = geseran drag kartu di pratinjau (px poster 1080×1920) */
    cardAdj: [{r:0,d:1,dx:0,dy:0},{r:0,d:1,dx:0,dy:0},{r:0,d:1,dx:0,dy:0},
              {r:0,d:1,dx:0,dy:0},{r:0,d:1,dx:0,dy:0}]
  };

  function toast(type, msg) { if (window.StikerUI) window.StikerUI.toast(type, msg); }
  /* poster yang dicentang untuk dimasukkan (1–5) */
  function activeSongs() {
    var out = [];
    state.songs.forEach(function (song, i) { if (song.aktif) out.push({ song: song, i: i }); });
    return out.length ? out : [{ song: state.songs[0], i: 0 }];
  }
  function activeCount() {
    return state.songs.filter(function (s) { return s.aktif; }).length;
  }
  function rr(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r); c.closePath();
  }
  function imgW(img) { return img.videoWidth || img.width; }
  function imgH(img) { return img.videoHeight || img.height; }
  function coverDraw(c, img, x, y, w, h) {
    var s = Math.max(w / imgW(img), h / imgH(img));
    var dw = imgW(img) * s, dh = imgH(img) * s;
    c.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  }
  function trunc(c, text, max) {
    if (c.measureText(text).width <= max) return text;
    while (text.length > 1 && c.measureText(text + '…').width > max) text = text.slice(0, -1);
    return text + '…';
  }
  /* Kilau bintang di-render sekali jadi sprite, lalu tinggal
     drawImage per frame (path kuadratik 26x/frame ikut bikin
     frame drop saat ekspor video). */
  var sparkleSprite = null;
  function sparkle(c, x, y, r, alpha) {
    if (!sparkleSprite) {
      sparkleSprite = document.createElement('canvas');
      sparkleSprite.width = sparkleSprite.height = 96;
      var sc = sparkleSprite.getContext('2d');
      sc.fillStyle = '#FFF7CC';
      sc.beginPath();
      sc.moveTo(48, 2); sc.quadraticCurveTo(48, 48, 94, 48);
      sc.quadraticCurveTo(48, 48, 48, 94); sc.quadraticCurveTo(48, 48, 2, 48);
      sc.quadraticCurveTo(48, 48, 48, 2); sc.fill();
    }
    c.save(); c.globalAlpha = alpha;
    c.drawImage(sparkleSprite, x - r, y - r, r * 2, r * 2);
    c.restore();
  }

  function drawCard(c, song, i, pos, t) {
    var cw = 330, ch = 452;
    var adj = state.cardAdj[i] || { r: 0, d: 1 };
    /* ukuran kartu proporsional dengan orangnya, tidak kegedean:
       skala dasar dikecilkan agar kartu mengelilingi kepala/bahu
       tanpa mendominasi foto */
    /* poster lebih sedikit = kartu sedikit lebih besar agar tetap
       proporsional dengan orangnya, tidak kekecilan di poster */
    var nAktif = state._activeCount || 5;
    var depth = (pos.d || 1) * adj.d * .86 * (nAktif === 1 ? 1.12 : nAktif === 2 ? 1.06 : 1);
    /* melayang 3D: naik-turun + ayunan miring seperti kartu kaca asli
       yang berputar pelan di udara, amplitudo mengikuti kedalaman */
    var bob = Math.sin(t / 900 + i * 1.7) * 14 * depth * state.gerak / 100;
    var sway = Math.sin(t / 1400 + i * 2.3) * 2.6 * state.gerak / 100;
    var tiltY = Math.sin(t / 1700 + i * 1.9) * .07 * state.persp / 50;
    var tiltX = Math.cos(t / 1900 + i * 2.6) * .045 * state.persp / 50;
    /* arah hadap mengikuti posisi: kartu kiri menghadap kanan,
       kartu kanan menghadap kiri, seperti referensi 3D miring */
    var face = (pos.x < .28 ? 1 : pos.x > .58 ? -1 :
      (pos.r > 0 ? 1 : pos.r < 0 ? -1 : 0)) * state.persp / 50;
    var ang = (pos.r * state.persp / 50 + adj.r + sway) * Math.PI / 180;
    /* anti kepotong tepi: hitung kotak batas kartu SETELAH miring 3D,
       perspektif, dan sisi ketebalan kaca, lalu jepit pusat kartu agar
       seluruh kartu utuh di dalam poster (margin 18px). Tanpa ini kartu
       kanan seperti Sial/Satu Bulan terpotong tepi kanan canvas. */
    var ex0 = -face * state.thick / 2.2, ey0 = state.thick / 1.9;
    var fa = 1 - Math.abs(face) * .15, fb = tiltY + face * .085;
    var fc = tiltX, fd = 1 - Math.abs(face) * .035;
    var cosA = Math.cos(ang), sinA = Math.sin(ang);
    var minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
    [[0, 0], [cw, 0], [0, ch], [cw, ch],
     [ex0, ey0], [cw + ex0, ey0], [ex0, ch + ey0], [cw + ex0, ch + ey0]
    ].forEach(function (pt) {
      var px = (pt[0] - cw / 2) * depth, py = (pt[1] - ch / 2) * depth;
      var qx = fa * px + fc * py, qy = fb * px + fd * py;
      var rx = qx * cosA - qy * sinA, ry = qx * sinA + qy * cosA;
      if (rx < minX) minX = rx; if (rx > maxX) maxX = rx;
      if (ry < minY) minY = ry; if (ry > maxY) maxY = ry;
    });
    var margin = 18;
    /* pusat kartu + geseran drag pengguna (dx/dy), lalu dijepit
       anti-kepotong di bawah agar hasil geser tetap utuh di poster */
    var cx = pos.x * W + cw / 2 + (adj.dx || 0);
    var cy = pos.y * H + ch / 2 + bob + (adj.dy || 0);
    cx = Math.max(margin - minX, Math.min(W - margin - maxX, cx));
    cy = Math.max(margin - minY, Math.min(H - margin - maxY, cy));
    (state._cardCenters = state._cardCenters || [])[i] = { x: cx, y: cy };
    c.save();
    c.translate(cx, cy);
    c.rotate(ang);
    /* perspektif 3D semu: foreshortening + skew mengikuti arah miring
       kartu, sisi yang menjauh tampak menyempit */
    c.transform(fa, fb, fc, fd, 0, 0);
    c.scale(depth, depth);
    c.translate(-cw / 2, -ch / 2);
    /* Isi kartu (sampul, teks, bayangan, ketebalan kaca) tidak
       berubah selama animasi, jadi di-render SEKALI jadi sprite
       lalu per frame tinggal drawImage dengan transform 3D-nya.
       Sebelumnya tiap frame menggambar ulang 5 kartu lengkap
       (shadowBlur + gradasi + clip + teks) di 1080x1920 sambil
       MediaRecorder encode realtime -> frame drop di HP. */
    var sprite = cardSprite(song, i, face);
    c.drawImage(sprite.canvas, -sprite.pad, -sprite.pad,
      cw + sprite.pad * 2, ch + sprite.pad * 2);
    /* tanda kartu terpilih (hanya pratinjau, tidak ikut ekspor) */
    if (i === state.selected && !state.exporting) {
      c.save();
      c.strokeStyle = '#FFC531'; c.lineWidth = 6; c.setLineDash([18, 12]);
      rr(c, -10, -10, cw + 20, ch + 20, 42); c.stroke();
      c.restore();
    }
    c.restore();
  }

  /* Sprite isi kartu: padding menampung halo/bayangan/ketebalan
     agar tidak terpotong, supersample 1.5x agar tetap tajam saat
     kartu dibesarkan. Cache dibatasi agar slider tidak menumpuk. */
  var cardSpriteCache = {};
  function cardSprite(song, i, face) {
    var key = [i, song.title, song.artist, song.prog.toFixed(3),
      song.cover ? (song.coverUrl || 'cover') : 'tanpa-cover',
      state.cardStyle, state.frost, state.glow, state.thick,
      face.toFixed(2)].join('|');
    var hit = cardSpriteCache[key];
    if (hit) return hit;
    if (Object.keys(cardSpriteCache).length > 24) cardSpriteCache = {};
    var cw = 330, ch = 452, pad = 88, ss = 1.5;
    var cv = document.createElement('canvas');
    cv.width = Math.round((cw + pad * 2) * ss);
    cv.height = Math.round((ch + pad * 2) * ss);
    var sc = cv.getContext('2d');
    sc.scale(ss, ss);
    sc.translate(pad, pad);
    drawCardBody(sc, song, i, face);
    hit = { canvas: cv, pad: pad };
    cardSpriteCache[key] = hit;
    return hit;
  }
  function drawCardBody(c, song, i, face) {
    var cw = 330, ch = 452;
    /* bayangan melayang: kartu terangkat dari latar, bayangan lembut
       jatuh ke bawah + halo cahaya kartu berwarna ungu muda */
    if (state.glow > 0) {
      c.save();
      c.shadowColor = 'rgba(196,181,253,' + (state.glow / 200) + ')';
      c.shadowBlur = state.glow * .65;
      rr(c, 0, 0, cw, ch, 34);
      c.fillStyle = 'rgba(196,181,253,.06)'; c.fill();
      c.restore();
    }
    /* sisi ketebalan kaca 3D: lapisan kartu diekstrusi ke belakang
       menjauhi arah hadap, makin gelap makin dalam */
    var ex = -face * state.thick / 2.2;
    var ey = state.thick / 1.9;
    if (state.thick > 0) {
      var steps = 7;
      for (var sIdx = steps; sIdx >= 1; sIdx--) {
        var f = sIdx / steps;
        rr(c, ex * f, ey * f, cw, ch, 34);
        c.fillStyle = 'rgba(' + Math.round(70 - f * 34) + ',' +
          Math.round(58 - f * 26) + ',' + Math.round(140 - f * 62) + ',' +
          (0.34 + f * 0.30) + ')';
        c.fill();
      }
      rr(c, ex, ey, cw, ch, 34);
      c.strokeStyle = 'rgba(255,255,255,.30)'; c.lineWidth = 2; c.stroke();
    }
    /* bayangan kartu lembut saja, jangan sampai jadi area buram
       gelap besar di samping kartu seperti bug garis hijau Kholi */
    c.shadowColor = 'rgba(5,5,25,.34)';
    c.shadowBlur = 26;
    c.shadowOffsetY = 16;
    rr(c, 0, 0, cw, ch, 34);
    if (state.cardStyle === 'terang') c.fillStyle = 'rgba(255,255,255,.92)';
    else if (state.cardStyle === 'gelap') c.fillStyle = 'rgba(10,10,24,.88)';
    else c.fillStyle = 'rgba(18,18,38,' + (0.10 + state.frost / 100 * 0.22) + ')'; /* kaca asap transparan */
    c.fill();
    c.shadowBlur = 0;
    c.shadowOffsetY = 0;
    c.strokeStyle = state.cardStyle === 'terang' ? 'rgba(23,22,56,.15)' : 'rgba(255,255,255,.55)';
    c.lineWidth = 2.5; c.stroke();
    /* bibir atas kaca menangkap cahaya */
    c.save();
    rr(c, 1, 1, cw - 2, ch - 2, 33); c.clip();
    var lip = c.createLinearGradient(0, 0, 0, 46);
    lip.addColorStop(0, 'rgba(255,255,255,.55)');
    lip.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = lip; c.fillRect(0, 0, cw, 46);
    c.restore();
    /* kilau kaca diagonal */
    c.save(); rr(c, 0, 0, cw, ch, 34); c.clip();
    var shine = c.createLinearGradient(0, 0, cw, ch);
    shine.addColorStop(0, 'rgba(255,255,255,.28)');
    shine.addColorStop(.45, 'rgba(255,255,255,0)');
    c.fillStyle = shine; c.fillRect(0, 0, cw, ch);
    c.restore();

    var ink = state.cardStyle === 'terang' ? '#171638' : '#FFFFFF';
    var sub = state.cardStyle === 'terang' ? 'rgba(23,22,56,.62)' : 'rgba(255,255,255,.72)';
    /* poster/sampul lagu */
    var px = 18, py = 18, pw = cw - 36, ph = 262; /* sampul besar */
    c.save(); rr(c, px, py, pw, ph, 22); c.clip();
    if (song.cover) coverDraw(c, song.cover, px, py, pw, ph);
    else {
      var g = c.createLinearGradient(px, py, px + pw, py + ph);
      g.addColorStop(0, GRADS[i][0]); g.addColorStop(1, GRADS[i][1]);
      c.fillStyle = g; c.fillRect(px, py, pw, ph);
      c.fillStyle = 'rgba(255,255,255,.9)';
      c.font = '120px "Plus Jakarta Sans", sans-serif';
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText('♪', px + pw / 2, py + ph / 2 + 6);
    }
    c.restore();
    rr(c, px, py, pw, ph, 22);
    c.strokeStyle = 'rgba(255,255,255,.35)'; c.lineWidth = 2; c.stroke();

    /* judul + artis + hati (seperti kartu pemutar referensi) */
    c.textAlign = 'left'; c.textBaseline = 'alphabetic';
    c.fillStyle = ink;
    c.font = '800 28px "Plus Jakarta Sans", sans-serif';
    c.fillText(trunc(c, song.title || 'Judul lagu', cw - 96), 24, py + ph + 36);
    c.fillStyle = sub; c.font = '27px "Plus Jakarta Sans", sans-serif'; c.textAlign = 'right';
    c.fillText('♡', cw - 22, py + ph + 36); c.textAlign = 'left';
    c.fillStyle = sub;
    c.font = '600 24px "Plus Jakarta Sans", sans-serif';
    c.fillText(trunc(c, song.artist || 'Penyanyi', cw - 48), 24, py + ph + 64);

    /* progress bar + waktu berjalan & sisa waktu */
    var bx = 24, bw = cw - 48, by = py + ph + 78;
    rr(c, bx, by, bw, 7, 4);
    c.fillStyle = state.cardStyle === 'terang' ? 'rgba(23,22,56,.18)' : 'rgba(255,255,255,.32)';
    c.fill();
    rr(c, bx, by, bw * song.prog, 7, 4);
    c.fillStyle = ink; c.fill();
    c.beginPath(); c.arc(bx + bw * song.prog, by + 3.5, 9, 0, 7);
    c.fillStyle = '#FFFFFF'; c.fill();
    c.strokeStyle = 'rgba(23,22,56,.25)'; c.lineWidth = 2; c.stroke();
    c.fillStyle = sub; c.font = '600 18px "Plus Jakarta Sans", sans-serif';
    c.fillText('1:2' + i, bx, by + 26);
    c.textAlign = 'right'; c.fillText('-2:0' + (9 - i), bx + bw, by + 26);
    c.textAlign = 'left';

    /* tombol skip + pause di tengah */
    var cy = by + 58;
    c.fillStyle = ink;
    /* skip mundur: palang + segitiga kiri */
    c.fillRect(cw / 2 - 92, cy - 13, 5, 26);
    c.beginPath();
    c.moveTo(cw / 2 - 58, cy - 14); c.lineTo(cw / 2 - 84, cy); c.lineTo(cw / 2 - 58, cy + 14);
    c.closePath(); c.fill();
    /* skip maju: segitiga kanan + palang */
    c.beginPath();
    c.moveTo(cw / 2 + 58, cy - 14); c.lineTo(cw / 2 + 84, cy); c.lineTo(cw / 2 + 58, cy + 14);
    c.closePath(); c.fill();
    c.fillRect(cw / 2 + 87, cy - 13, 5, 26);
    /* pause */
    c.beginPath(); c.arc(cw / 2, cy, 27, 0, 7);
    c.fillStyle = ink; c.fill();
    c.fillStyle = state.cardStyle === 'terang' ? '#FFFFFF' : '#171638';
    c.fillRect(cw / 2 - 11, cy - 12, 7, 24);
    c.fillRect(cw / 2 + 4, cy - 12, 7, 24);

    /* volume bar di bawah: speaker kecil — bar — speaker besar */
    var vy = ch - 24;
    c.fillStyle = sub; c.font = '19px "Plus Jakarta Sans", sans-serif';
    c.textAlign = 'left'; c.fillText('🔈', 22, vy + 6);
    c.textAlign = 'right'; c.fillText('🔊', cw - 22, vy + 6);
    c.textAlign = 'left';
    var vx = 58, vw = cw - 116;
    rr(c, vx, vy - 3, vw, 6, 3);
    c.fillStyle = state.cardStyle === 'terang' ? 'rgba(23,22,56,.18)' : 'rgba(255,255,255,.30)';
    c.fill();
    rr(c, vx, vy - 3, vw * .62, 6, 3);
    c.fillStyle = ink; c.fill();
    c.beginPath(); c.arc(vx + vw * .62, vy, 8, 0, 7);
    c.fillStyle = '#FFFFFF'; c.fill();
    c.strokeStyle = 'rgba(23,22,56,.25)'; c.lineWidth = 2; c.stroke();
    sparkle(c, cw - 16, 16, 20, .98); /* kilau sudut */
    sparkle(c, 22, ch - 58, 12, .8);
  }

  /* Kotak gambar foto di poster (cover 9:16 + zoom/geser pengguna).
     Foto asli dan orang terpotong digambar di kotak yang SAMA PERSIS,
     jadi orangnya menimpa posisi aslinya di foto — itulah yang membuat
     kartu belakang tertutup badannya (efek nembus 3D). */
  function photoRect(img) {
    var s = Math.max(W / imgW(img), H / imgH(img)) * state.zoom / 100;
    var dw = imgW(img) * s, dh = imgH(img) * s;
    return { x: (W - dw) / 2 + state.pan / 100 * W, y: (H - dh) / 2, w: dw, h: dh };
  }
  function drawInRect(c, img, rect) {
    c.save();
    if (state.mirror) { c.translate(W, 0); c.scale(-1, 1); }
    c.drawImage(img, state.mirror ? W - rect.x - rect.w : rect.x, rect.y, rect.w, rect.h);
    c.restore();
  }

  /* Filter efek warna: filter sungguhan (grayscale/sepia/dll)
     diterapkan ke foto asli DAN orang terpotongnya sekaligus agar
     warnanya menyatu, ditambah lapisan tint lembut. Kartu lagu
     digambar sesudahnya jadi tetap jernih tidak ikut terfilter.
     PENTING anti frame drop: filter canvas (apalagi blur) di
     1080x1920 itu mahal sekali bila diulang tiap frame, jadi
     foto+filter dan orang+filter di-render SEKALI jadi layer
     (lihat getLayers), per frame tinggal drawImage layer-nya. */
  var FX_FILTER = {
    hangat: 'sepia(.25) saturate(1.3) hue-rotate(-8deg)',
    sejuk: 'saturate(1.1) hue-rotate(12deg) brightness(1.03)',
    neon: 'saturate(1.7) contrast(1.12)',
    film: 'sepia(.35) contrast(1.08) brightness(.97)',
    mono: 'grayscale(1) contrast(1.08)',
    sepia: 'sepia(.75) contrast(1.02)',
    pastel: 'saturate(.72) brightness(1.12) contrast(.92)',
    ungu: 'hue-rotate(18deg) saturate(1.25)',
    emas: 'sepia(.45) saturate(1.45) brightness(1.05)',
    mawar: 'hue-rotate(-14deg) saturate(1.3) brightness(1.05)',
    hutan: 'hue-rotate(28deg) saturate(1.2)',
    malam: 'brightness(.82) saturate(1.15) hue-rotate(10deg) contrast(1.08)',
    vivid: 'saturate(1.55) contrast(1.1) brightness(1.04)'
  };
  var FXC = { hangat: 'rgba(249,115,22,.20)', sejuk: 'rgba(56,189,248,.20)',
    neon: 'rgba(217,70,239,.22)', film: 'rgba(120,90,40,.26)',
    sepia: 'rgba(146,96,32,.16)', pastel: 'rgba(255,214,232,.20)',
    ungu: 'rgba(124,58,237,.20)', emas: 'rgba(245,197,66,.18)',
    mawar: 'rgba(244,114,182,.18)', hutan: 'rgba(34,197,94,.16)',
    malam: 'rgba(30,27,75,.28)', vivid: 'rgba(217,70,239,.10)' };

  /* Layer statis anti frame drop: latar (gradasi + foto asli +
     redup/tint/pendar) dan orang terpotong di-render sekali pada
     resolusi ekspor, dengan overscan 56px di sekelilingnya agar
     geseran paralaks saat video tidak membuka tepi kosong.
     Per frame ekspor tinggal 2x drawImage layer + sprite kartu,
     bukan foto full-res + filter + gradasi berulang-ulang.
     Foto live (video) tidak di-cache: frame-nya memang berubah. */
  var imgIds = typeof WeakMap !== 'undefined' ? new WeakMap() : null;
  var imgIdSeq = 0;
  function imgId(img) {
    if (!img) return 0;
    if (!imgIds) return 1;
    if (!imgIds.has(img)) imgIds.set(img, ++imgIdSeq);
    return imgIds.get(img);
  }
  var layerCache = null;
  function getLayers(person, nembus, rect, fxFilter) {
    var scale = canvas.width / W, M = 56;
    var key = [canvas.width, canvas.height, imgId(state.bgImg),
      imgId(state.cutImg), state.cutout ? 1 : 0, state.bgStyle,
      state.dim, state.blur, state.fx, state.pendar, state.zoom,
      state.pan, state.mirror ? 1 : 0].join('|');
    if (layerCache && layerCache.key === key) return layerCache;
    function makeLayer() {
      var cv = document.createElement('canvas');
      cv.width = Math.round((W + M * 2) * scale);
      cv.height = Math.round((H + M * 2) * scale);
      var lc = cv.getContext('2d');
      lc.scale(scale, scale);
      lc.translate(M, M);
      return { canvas: cv, ctx: lc };
    }
    var backL = makeLayer();
    var c = backL.ctx;
    var g = c.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, BG[state.bgStyle][0]); g.addColorStop(1, BG[state.bgStyle][1]);
    c.fillStyle = g; c.fillRect(-M, -M, W + M * 2, H + M * 2);
    /* 1) foto asli tetap utuh, latarnya TIDAK diganti gradasi */
    if (state.bgImg) {
      c.save();
      var filterParts = [];
      if (state.blur > 0) filterParts.push('blur(' + state.blur + 'px)');
      if (fxFilter) filterParts.push(fxFilter);
      if (filterParts.length) c.filter = filterParts.join(' ');
      drawInRect(c, state.bgImg, rect);
      c.restore();
    }
    if (state.dim > 0) {
      c.fillStyle = 'rgba(5,5,18,' + state.dim / 100 + ')';
      c.fillRect(-M, -M, W + M * 2, H + M * 2);
    }
    if (FXC[state.fx]) { c.fillStyle = FXC[state.fx]; c.fillRect(-M, -M, W + M * 2, H + M * 2); }
    if (state.pendar > 0) {
      var pg = c.createRadialGradient(W/2, H*.38, 60, W/2, H*.38, W*.85);
      pg.addColorStop(0, 'rgba(255,244,200,' + state.pendar / 220 + ')');
      pg.addColorStop(1, 'rgba(255,244,200,0)');
      c.fillStyle = pg; c.fillRect(-M, -M, W + M * 2, H + M * 2);
    }
    var personL = null;
    if (nembus) {
      personL = makeLayer();
      c = personL.ctx;
      /* tanpa bayangan: orangnya menimpa posisi aslinya di foto,
         bayangan siluet hanya jadi area buram gelap di kanan badan.
         Filter warna yang sama dengan foto agar menyatu. */
      c.save();
      if (fxFilter) c.filter = fxFilter;
      drawInRect(c, state.cutImg, rect);
      c.restore();
    } else if (person) {
      personL = makeLayer();
      c = personL.ctx;
      var pimg = state.cutImg;
      var maxH = H * .66 * state.zoom / 100;
      var maxW = W * .80 * state.zoom / 100;
      var ps = Math.min(maxW / pimg.width, maxH / pimg.height);
      var pw2 = pimg.width * ps, ph2 = pimg.height * ps;
      var px2 = (W - pw2) / 2 + state.pan / 100 * W;
      var py2 = H * .975 - ph2;
      c.save();
      if (fxFilter) c.filter = fxFilter;
      c.shadowColor = 'rgba(5,5,25,.55)';
      c.shadowBlur = 46;
      c.shadowOffsetY = 22;
      if (state.mirror) { c.translate(W, 0); c.scale(-1, 1); px2 = W - px2 - pw2; }
      c.drawImage(pimg, px2, py2, pw2, ph2);
      c.restore();
    }
    layerCache = { key: key, back: backL.canvas,
      person: personL ? personL.canvas : null, margin: M };
    return layerCache;
  }
  function drawLayer(c, layer, margin, swayX, swayY, breathe) {
    c.drawImage(layer,
      W / 2 - (W / 2 + margin) * breathe + swayX,
      H / 2 - (H / 2 + margin) * breathe + swayY,
      (W + margin * 2) * breathe, (H + margin * 2) * breathe);
  }
  /* teks judul + watermark juga sprite sekali render (shadowBlur
     teks per frame ikut mahal) */
  var judulSprite = null, judulSpriteKey = '';
  var watermarkSprite = null;
  var glyphSprites = {};
  function glyphSprite(ch, color) {
    var key = ch + color;
    if (!glyphSprites[key]) {
      var cv = document.createElement('canvas');
      cv.width = cv.height = 128;
      var gc = cv.getContext('2d');
      gc.font = '96px "Plus Jakarta Sans", sans-serif';
      gc.textAlign = 'center'; gc.textBaseline = 'middle';
      gc.fillStyle = color; gc.fillText(ch, 64, 68);
      glyphSprites[key] = cv;
    }
    return glyphSprites[key];
  }

  function draw(t) {
    var c = ctx;
    c.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
    var person = state.cutout && state.cutImg;
    /* nembus 3D aktif bila ada foto asli + hasil potong latarnya */
    var nembus = person && state.bgImg;
    var rect = state.bgImg ? photoRect(state.bgImg) : null;
    var swayX = 0, swayY = 0, breathe = 1;
    /* saat ekspor video/foto bergerak: foto + orangnya ikut bergerak
       halus mengikuti poster (paralaks kamera), kartu bergerak lebih
       banyak. Foto asli & orangnya digeser SAMA PERSIS jadi tidak ada
       bayangan ganda. Pratinjau diam tidak bergerak. */
    if (rect && state.exporting) {
      /* objek/orangnya gerak dikit mengikuti poster: geser halus
         searah ayunan kartu + napas skala sangat kecil. Foto asli &
         orang terpotong tetap kotak sama persis (tanpa bayangan
         ganda), kartu bergerak lebih banyak jadi kedalamannya terasa. */
      swayX = Math.sin(t / 1200) * 12 * state.gerak / 100;
      swayY = Math.cos(t / 1500) * 9 * state.gerak / 100;
      breathe = 1 + Math.sin(t / 1800) * .004 * state.gerak / 100;
    }
    var fxFilter = FX_FILTER[state.fx] || '';
    /* Foto live (video) frame-nya berubah, digambar langsung.
       Selain itu latar+orang dari layer statis sekali render
       (anti frame drop: tanpa filter/gradasi/foto full-res
       berulang tiap frame ekspor). */
    var liveBg = !!(state.bgImg && state.bgImg.tagName === 'VIDEO');
    var layers = null;
    if (liveBg) {
      var g = c.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, BG[state.bgStyle][0]); g.addColorStop(1, BG[state.bgStyle][1]);
      c.fillStyle = g; c.fillRect(0, 0, W, H);
      rect = { x: rect.x + swayX - rect.w * (breathe - 1) / 2,
               y: rect.y + swayY - rect.h * (breathe - 1) / 2,
               w: rect.w * breathe, h: rect.h * breathe };
      c.save();
      var filterParts = [];
      if (state.blur > 0) filterParts.push('blur(' + state.blur + 'px)');
      if (fxFilter) filterParts.push(fxFilter);
      if (filterParts.length) c.filter = filterParts.join(' ');
      drawInRect(c, state.bgImg, rect);
      c.restore();
      if (state.dim > 0) {
        c.fillStyle = 'rgba(5,5,18,' + state.dim / 100 + ')';
        c.fillRect(0, 0, W, H);
      }
      if (FXC[state.fx]) { c.fillStyle = FXC[state.fx]; c.fillRect(0, 0, W, H); }
      if (state.pendar > 0) {
        var pg = c.createRadialGradient(W/2, H*.38, 60, W/2, H*.38, W*.85);
        pg.addColorStop(0, 'rgba(255,244,200,' + state.pendar / 220 + ')');
        pg.addColorStop(1, 'rgba(255,244,200,0)');
        c.fillStyle = pg; c.fillRect(0, 0, W, H);
      }
    } else {
      layers = getLayers(person, nembus, rect, fxFilter);
      drawLayer(c, layers.back, layers.margin,
        state.bgImg ? swayX : 0, state.bgImg ? swayY : 0,
        state.bgImg ? breathe : 1);
    }
    /* hanya poster yang dicentang yang digambar; posisinya
       menyesuaikan jumlahnya (1–5) */
    var aktif = activeSongs();
    state._activeCount = aktif.length;
    var layout = layoutPositions(state.layout, aktif.length);
    /* Tanpa potongan (nembus belum aktif) kartu rapat di zona badan
       akan menutupi orangnya dari depan, jadi disebar keluar ke tepi
       atas/samping. Saat nembus aktif kartu tetap rapat masuk zona
       siluet agar sebagian tertutup badan (efek nembusnya kelihatan). */
    function layoutPos(pos) {
      if (nembus) return pos;
      return { x: Math.max(-.04, Math.min(.76, .5 + (pos.x - .5) * 1.45)),
               y: pos.y * .68, r: pos.r, d: pos.d, belakang: pos.belakang };
    }
    /* 2) kartu BELAKANG: digambar di atas foto asli, sebelum orangnya,
       jadi nanti tertutup badan orangnya */
    if (nembus) {
      aktif.forEach(function (entry, k) {
        if (layout[k].belakang) drawCard(c, entry.song, entry.i, layoutPos(layout[k]), t);
      });
    }
    /* 3) orang terpotong menimpa posisi aslinya di foto (kotak sama
       persis), menutup kartu belakang yang ada di balik badannya.
       Urutan ini (kartu belakang -> orang) berlaku di pratinjau,
       gambar, video, dan foto bergerak: nembus tertutup objek
       terlihat juga di hasil video. Layer orang digeser SAMA
       PERSIS dengan layer foto (sway/breathe yang sama). */
    if (nembus) {
      if (liveBg) {
        c.save();
        if (fxFilter) c.filter = fxFilter;
        drawInRect(c, state.cutImg, rect);
        c.restore();
      } else {
        drawLayer(c, layers.person, layers.margin, swayX, swayY, breathe);
      }
    } else if (person) {
      /* potongan ada tapi foto asli tidak ada: orangnya di tengah
         di atas gradasi (layer statis, tanpa geseran) */
      drawLayer(c, layers.person, layers.margin, 0, 0, 1);
    }
    /* kilau bintang latar */
    for (var k = 0; state.kilau && k < 26; k++) {
      var sx = ((k * 397 + state.seed * 131) % W);
      var sy = ((k * 613 + state.seed * 57) % H);
      var tw = .35 + .65 * Math.abs(Math.sin(t / 700 + k * 1.3));
      sparkle(c, sx, sy, 7 + (k % 3) * 4, tw * .8);
    }
    /* stiker hiasan: burung / hati / bintang */
    if (state.stBurung) {
      c.save(); c.strokeStyle = 'rgba(255,255,255,.9)'; c.lineWidth = 7; c.lineCap = 'round';
      for (var bIdx = 0; bIdx < 6; bIdx++) {
        var bx2 = ((bIdx * 173 + state.seed * 41) % (W - 160)) + 80;
        var by2 = 180 + (bIdx % 3) * 260 + Math.sin(t / 600 + bIdx) * 10 * state.gerak / 100;
        var flap = Math.sin(t / 220 + bIdx * 1.4) * 14 * state.gerak / 100;
        c.beginPath();
        c.moveTo(bx2 - 42, by2 + flap); c.quadraticCurveTo(bx2 - 14, by2 - 22, bx2, by2);
        c.quadraticCurveTo(bx2 + 14, by2 - 22, bx2 + 42, by2 + flap);
        c.stroke();
      }
      c.restore();
    }
    if (state.stHati || state.stBintang) {
      c.save();
      for (var hIdx = 0; hIdx < 10; hIdx++) {
        var hx = ((hIdx * 211 + state.seed * 67) % (W - 120)) + 60;
        var hy = ((hIdx * 337 + state.seed * 29) % (H - 240)) + 120;
        var gs = (34 + (hIdx % 3) * 14) * 1.35;
        c.globalAlpha = .55 + .45 * Math.abs(Math.sin(t / 800 + hIdx));
        if (state.stHati) c.drawImage(glyphSprite('♥', '#F9A8D4'), hx - gs / 2, hy - gs / 2, gs, gs);
        if (state.stBintang) c.drawImage(glyphSprite('★', '#FDE68A'), hx + 46 - gs / 2, hy + 54 - gs / 2, gs, gs);
      }
      c.restore();
    }
    /* 4) kartu DEPAN: hanya bila TANPA nembus (belum ada potongan),
       semua kartu di depan foto tapi di tepi atas/samping jadi tidak
       menutupi tengah orangnya. Saat nembus aktif tidak ada kartu
       depan sama sekali. Urutan ini sama untuk pratinjau diam,
       ekspor gambar, video, dan foto bergerak — jadi versi videonya
       juga kartu melayang di belakang orangnya. */
    aktif.forEach(function (entry, k) {
      if (!nembus || !layout[k].belakang) drawCard(c, entry.song, entry.i, layoutPos(layout[k]), t);
    });
    if (state.judul) {
      if (!judulSprite || judulSpriteKey !== state.judul) {
        judulSpriteKey = state.judul;
        judulSprite = document.createElement('canvas');
        judulSprite.width = W; judulSprite.height = 170;
        var jc = judulSprite.getContext('2d');
        jc.fillStyle = '#FFFFFF'; jc.font = '800 54px "Plus Jakarta Sans", sans-serif';
        jc.textAlign = 'center'; jc.shadowColor = 'rgba(0,0,0,.55)'; jc.shadowBlur = 18;
        jc.fillText(trunc(jc, state.judul, W - 120), W / 2, 108);
      }
      c.drawImage(judulSprite, 0, 0, W, 170);
    }
    if (!watermarkSprite) {
      watermarkSprite = document.createElement('canvas');
      watermarkSprite.width = 480; watermarkSprite.height = 96;
      var wc = watermarkSprite.getContext('2d');
      wc.fillStyle = 'rgba(255,255,255,.85)';
      wc.font = '700 26px "Plus Jakarta Sans", sans-serif';
      wc.textAlign = 'left';
      wc.shadowColor = 'rgba(0,0,0,.55)'; wc.shadowBlur = 12;
      wc.fillText('♪ stikerku.pages.dev', 36, 52);
    }
    c.drawImage(watermarkSprite, 0, H - 96, 480, 96);
  }

  /* Ringan: pratinjau DIAM (gambar sekali, digambar ulang hanya saat
     ada perubahan). Animasi kartu/foto live baru jalan saat ekspor
     video/foto bergerak, lalu berhenti lagi. */
  var raf = null, drawQueued = false, exportClock = null;
  function requestDraw() {
    if (state.exporting || drawQueued) return;
    drawQueued = true;
    requestAnimationFrame(function () { drawQueued = false; draw(1200); });
  }
  /* Pacing frame ekspor anti frame drop/judder: animasi digambar
     TEPAT sekali per interval FPS terpilih (bukan tiap rAF layar
     60/120Hz yang membuang tenaga GPU), dan waktu animasinya
     dikuantisasi ke kisi frame (idx * interval) sehingga gerakan
     kartu/orang melangkah rata walau rAF sesekali telat. Bila
     requestFrame didukung, frame diserahkan ke encoder persis
     setelah selesai digambar (captureStream(0)), jadi encoder
     tidak menyampling frame setengah jadi/duplikat. */
  function loop(t) {
    raf = requestAnimationFrame(loop);
    if (state.exporting && exportClock) {
      var interval = 1000 / state.fps;
      var idx = Math.floor(((t || 0) - exportClock.start) / interval);
      if (idx <= exportClock.last) return;
      if (idx >= state.durasi * state.fps) return;
      exportClock.last = idx;
      draw(idx * interval);
      if (exportClock.track && exportClock.track.requestFrame) {
        exportClock.track.requestFrame();
      }
      return;
    }
    draw(t || 0);
  }
  function startAnim() { if (!raf) raf = requestAnimationFrame(loop); }
  function stopAnim() {
    if (raf) { cancelAnimationFrame(raf); raf = null; }
    draw(1200);
  }

  /* ---------- daftar lagu + pencarian poster ---------- */
  var listEl = document.getElementById('pl-songs');
  function loadCover(song, url, btn, onOk) {
    /* hanya sampul yang terakhir diminta yang boleh terpasang;
       hasil muat yang basi (pengguna sudah ganti lagi) diabaikan */
    var seq = (song._coverSeq = (song._coverSeq || 0) + 1);
    var img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = function () {
      if (seq !== song._coverSeq) return;
      if (!img.width || !img.height) { img.onerror(); return; }
      song.cover = img; song.coverUrl = url; requestDraw();
      if (btn) btn.innerHTML = '<img alt="" src="' + url + '">';
      if (onOk) onOk();
    };
    img.onerror = function () {
      if (seq !== song._coverSeq) return;
      /* sampul lama JANGAN dihapus diam-diam: tetap dipakai,
         pengguna diberi tahu sampul barunya gagal dimuat */
      toast('error', 'Sampul lagu "' + (song.title || 'ini') +
        '" gagal dimuat — sampul sebelumnya tetap dipakai. Coba unggah/cari lagi ya.');
      requestDraw();
    };
    img.src = url;
  }
  function searchSong(q) {
    return fetch('https://itunes.apple.com/search?term=' + encodeURIComponent(q) +
      '&entity=song&limit=6&country=ID')
      .then(function (r) { return r.json(); })
      .then(function (d) { return d.results || []; });
  }
  var songRows = [];
  state.songs.forEach(function (song, i) {
    var row = document.createElement('div');
    row.className = 'pl-song';
    row.innerHTML =
      '<button type="button" class="pl-cover" title="Poster lagu ' + (i + 1) + ' — ketuk untuk unggah sendiri">🎵</button>' +
      '<div>' +
      '<label class="pl-aktif-label"><input type="checkbox" class="pl-aktif" checked> ' +
      '<span>Masukkan poster ini</span></label>' +
      '<input type="text" class="pl-q" placeholder="Cari lagu… mis. Hindia Evaluasi" value="' +
        song.artist + ' ' + song.title + '">' +
      '<div class="pl-results"></div>' +
      '<input type="text" class="pl-title" placeholder="Judul lagu" value="' + song.title + '">' +
      '<input type="text" class="pl-artist" placeholder="Penyanyi" value="' + song.artist + '">' +
      '</div>' +
      '<input type="file" accept="image/*" hidden>';
    listEl.appendChild(row);
    var coverBtn = row.querySelector('.pl-cover');
    var fileIn = row.querySelector('input[type=file]');
    var qIn = row.querySelector('.pl-q');
    var resEl = row.querySelector('.pl-results');
    var titleIn = row.querySelector('.pl-title');
    var artistIn = row.querySelector('.pl-artist');
    var aktifBox = row.querySelector('.pl-aktif');
    aktifBox.checked = song.aktif !== false;
    function songAt() { return state.songs[i]; }
    songRows.push({ coverBtn: coverBtn, qIn: qIn, titleIn: titleIn, artistIn: artistIn, aktifBox: aktifBox, row: row });
    /* centang jumlah poster: lepas centang = poster lagu ini tidak
       dimasukkan; minimal 1 poster harus tetap dicentang */
    aktifBox.addEventListener('change', function () {
      if (!aktifBox.checked && activeCount() <= 1) {
        aktifBox.checked = true;
        toast('error', 'Minimal 1 poster ya — centang lagu lain dulu baru lepas yang ini.');
        return;
      }
      songAt().aktif = aktifBox.checked;
      if (!songAt().aktif && state.selected === i) state.selected = -1;
      syncJumlah(); syncSongSelect(); requestDraw();
      toast('success', activeCount() + ' poster dimasukkan.');
    });
    coverBtn.addEventListener('click', function () { fileIn.click(); });
    fileIn.addEventListener('change', function () {
      var f = fileIn.files[0]; if (!f) return;
      fileIn.value = ''; /* berkas sama bisa dipilih lagi bila gagal */
      /* toast sukses hanya setelah sampulnya benar-benar termuat */
      loadCover(songAt(), URL.createObjectURL(f), coverBtn, function () {
        toast('success', 'Poster lagu ' + (i + 1) + ' terpasang.');
      });
    });
    titleIn.addEventListener('input', function () { songAt().title = titleIn.value; syncSongSelect(); requestDraw(); });
    artistIn.addEventListener('input', function () { songAt().artist = artistIn.value; syncSongSelect(); requestDraw(); });
    var timer = null;
    qIn.addEventListener('input', function () {
      clearTimeout(timer);
      var q = qIn.value.trim();
      if (q.length < 3) { resEl.innerHTML = ''; return; }
      timer = setTimeout(function () {
        searchSong(q).then(function (results) {
          resEl.innerHTML = '';
          results.forEach(function (r) {
            var b = document.createElement('button');
            b.type = 'button'; b.className = 'pl-result';
            var art = (r.artworkUrl100 || '').replace('100x100', '600x600');
            b.innerHTML = '<img alt="" src="' + (r.artworkUrl100 || '') + '"><span><strong></strong><small></small></span>';
            b.querySelector('strong').textContent = r.trackName;
            b.querySelector('small').textContent = r.artistName;
            b.addEventListener('click', function () {
              songAt().title = r.trackName; songAt().artist = r.artistName;
              titleIn.value = r.trackName; artistIn.value = r.artistName;
              songAt().preview = r.previewUrl || ''; if (art) loadCover(songAt(), art, coverBtn); syncSongSelect(); requestDraw();
              resEl.innerHTML = '';
              toast('success', 'Poster "' + r.trackName + '" terpasang.');
            });
            resEl.appendChild(b);
          });
          if (!results.length) resEl.innerHTML = '<small>Lagu tidak ketemu — isi manual lalu unggah posternya.</small>';
        }).catch(function () {
          resEl.innerHTML = '<small>Pencarian gagal (jaringan) — isi manual lalu unggah posternya.</small>';
        });
      }, 450);
    });
    /* poster bawaan langsung dicarikan, tapi JANGAN menimpa lagu
       yang sudah diganti pengguna selagi pencarian awal berjalan
       (diganti manual / dari hasil pencarian / impor Spotify /
       sampul unggahan sendiri / urutan diacak) */
    var awalTitle = song.title, awalArtist = song.artist;
    searchSong(song.artist + ' ' + song.title).then(function (results) {
      if (state.songs[i] !== song || song.title !== awalTitle ||
          song.artist !== awalArtist || song.cover || song.preview) return;
      if (results[0] && results[0].artworkUrl100) {
        song.preview = results[0].previewUrl || '';
        loadCover(song, results[0].artworkUrl100.replace('100x100', '600x600'), coverBtn);
      }
    }).catch(function () {});
  });

  /* ---------- impor Spotify ----------
     Tempel tautan playlist/album/lagu (boleh beberapa tautan lagu).
     Daftar lagu dibaca lewat /api/spotify (tepi Cloudflare membaca
     embed publik Spotify). Pengguna mencentang maks 5 lagu; poster
     tiap lagu diambil dari sampul asli Spotify per lagu. */
  var SP_API = (/github\.io$/.test(location.hostname)
    ? 'https://stikerku.pages.dev' : '') + '/api/spotify?url=';
  function fetchSpotify(url) {
    return fetch(SP_API + encodeURIComponent(url)).then(function (r) {
      return r.json().catch(function () { return null; }).then(function (d) {
        if (!r.ok || !d || !d.ok) {
          throw new Error((d && d.error) || 'Gagal membaca tautan Spotify. Coba lagi ya.');
        }
        return d;
      });
    });
  }
  function applySpotifyTrack(slot, track) {
    var song = state.songs[slot];
    var row = songRows[slot];
    song.title = track.title; song.artist = track.artist;
    song.preview = track.preview || '';
    row.titleIn.value = track.title;
    row.artistIn.value = track.artist;
    row.qIn.value = track.artist + ' ' + track.title; syncSongSelect(); requestDraw();
    if (track.cover) { loadCover(song, track.cover, row.coverBtn); return Promise.resolve(); }
    if (!track.id) return Promise.resolve();
    /* Sampul asli per lagu dari Spotify; gagal -> cari katalog iTunes. */
    return fetchSpotify('https://open.spotify.com/track/' + track.id)
      .then(function (d) {
        var t = d.tracks[0];
        if (t.preview) song.preview = t.preview;
        if (t.cover) loadCover(song, t.cover, row.coverBtn);
      })
      .catch(function () {
        return searchSong(track.artist + ' ' + track.title).then(function (results) {
          if (results[0] && results[0].artworkUrl100) {
            if (!song.preview) song.preview = results[0].previewUrl || '';
            loadCover(song, results[0].artworkUrl100.replace('100x100', '600x600'), row.coverBtn);
          }
        }).catch(function () {});
      });
  }
  var spUrlIn = document.getElementById('pl-sp-url');
  var spBtn = document.getElementById('pl-sp-import');
  var spResult = document.getElementById('pl-sp-result');
  spBtn.addEventListener('click', function () {
    var links = spUrlIn.value.match(/https?:\/\/[^\s]+|spotify:(?:playlist|album|track):[A-Za-z0-9]+/g) || [];
    if (!links.length) {
      toast('error', 'Tempel dulu tautan Spotify-nya ya.');
      spUrlIn.focus();
      return;
    }
    spBtn.disabled = true;
    spBtn.textContent = '⏳ Membaca Spotify…';
    spResult.innerHTML = '';
    Promise.all(links.slice(0, 10).map(function (link) {
      return fetchSpotify(link).catch(function (e) { return { error: e.message }; });
    })).then(function (results) {
      var ok = results.filter(function (r) { return !r.error; });
      var bad = results.filter(function (r) { return r.error; });
      if (!ok.length) throw new Error(bad[0].error);
      var tracks = [];
      ok.forEach(function (r) { tracks = tracks.concat(r.tracks); });
      var head = ok.length === 1 ? ok[0] : { name: tracks.length + ' lagu dari ' + ok.length + ' tautan', cover: '' };
      renderSpotifyList(head, tracks);
      if (bad.length) toast('error', bad.length + ' tautan gagal dibaca: ' + bad[0].error);
    }).catch(function (e) {
      toast('error', e.message || 'Gagal membaca tautan Spotify. Coba lagi ya.');
    }).then(function () {
      spBtn.disabled = false;
      spBtn.textContent = '🎧 Impor lagu Spotify';
    });
  });
  function renderSpotifyList(head, tracks) {
    spResult.innerHTML = '';
    var headEl = document.createElement('div');
    headEl.className = 'pl-sp-head';
    if (head.cover) {
      var im = document.createElement('img');
      im.alt = ''; im.src = head.cover;
      headEl.appendChild(im);
    }
    var headText = document.createElement('div');
    var strong = document.createElement('strong');
    strong.textContent = head.name || 'Spotify';
    var small = document.createElement('small');
    small.textContent = tracks.length + ' lagu terbaca — centang 1–5 lagu, sebanyak itu poster yang dimasukkan.';
    headText.appendChild(strong); headText.appendChild(small);
    headEl.appendChild(headText);
    spResult.appendChild(headEl);

    var list = document.createElement('div');
    list.className = 'pl-sp-list';
    var boxes = [];
    tracks.forEach(function (track, idx) {
      var label = document.createElement('label');
      label.className = 'pl-sp-track';
      var box = document.createElement('input');
      box.type = 'checkbox';
      box.checked = idx < 5;
      boxes.push(box);
      var num = document.createElement('span');
      num.className = 'pl-sp-num';
      num.textContent = idx + 1;
      var text = document.createElement('span');
      var t = document.createElement('strong');
      t.textContent = track.title;
      var a = document.createElement('small');
      a.textContent = track.artist;
      text.appendChild(t); text.appendChild(a);
      label.appendChild(box); label.appendChild(num); label.appendChild(text);
      list.appendChild(label);
      box.addEventListener('change', function () {
        var n = boxes.filter(function (b) { return b.checked; }).length;
        if (n > 5) {
          box.checked = false;
          toast('error', 'Maksimal 5 poster — lepas centang satu dulu ya.');
          return;
        }
        syncApply();
      });
    });
    spResult.appendChild(list);

    var applyBtn = document.createElement('button');
    applyBtn.type = 'button';
    applyBtn.className = 'btn btn-primary btn-block';
    spResult.appendChild(applyBtn);
    function syncApply() {
      var n = boxes.filter(function (b) { return b.checked; }).length;
      applyBtn.textContent = n
        ? '✅ Pakai ' + n + ' lagu terpilih + posternya'
        : 'Centang dulu lagunya';
      applyBtn.disabled = !n;
    }
    syncApply();
    applyBtn.addEventListener('click', function () {
      var chosen = tracks.filter(function (_, idx) { return boxes[idx].checked; });
      if (!chosen.length) return;
      /* sebanyak lagu yang dicentang, sebanyak itu posternya:
         slot selebihnya tidak dimasukkan (centangnya dilepas) */
      state.songs.forEach(function (song, idx) { song.aktif = idx < chosen.length; });
      syncJumlah(); syncSongSelect(); requestDraw();
      applyBtn.disabled = true;
      applyBtn.textContent = '⏳ Memasang poster tiap lagu…';
      Promise.all(chosen.map(function (track, slot) {
        return applySpotifyTrack(slot, track);
      })).then(function () {
        toast('success', chosen.length + ' lagu Spotify terpasang dengan posternya! Tinggal atur foto & ekspor.');
        document.getElementById('pl-canvas').scrollIntoView({ behavior: 'smooth', block: 'center' });
      }).then(function () { syncApply(); });
    });
  }

  /* ---------- jumlah poster (centang) ----------
     Dua cara memilih berapa poster yang dimasukkan, selalu sinkron:
     centang per lagu di tab Lagu, dan chip jumlah 1–5 di tab Kartu
     (chip terpilih ada tanda ✓-nya). */
  function syncJumlah() {
    state._cardCenters = [];
    var n = activeCount();
    var teks = '☑ Poster dimasukkan: ' + n + ' dari 5';
    var infoKartu = document.getElementById('pl-jumlah-info');
    if (infoKartu) infoKartu.textContent = teks;
    var infoLagu = document.getElementById('pl-jumlah-info-lagu');
    if (infoLagu) infoLagu.textContent = teks +
      ' — centang lagu yang mau tampil, lepas centang yang tidak.';
    document.querySelectorAll('#pl-jumlah .pl-chip').forEach(function (b) {
      var dipilih = +b.dataset.jumlah === n;
      b.classList.toggle('active', dipilih);
      b.textContent = (dipilih ? '✓ ' : '') + b.dataset.jumlah;
      b.setAttribute && b.setAttribute('aria-checked', dipilih ? 'true' : 'false');
    });
    songRows.forEach(function (row, i) {
      if (row.aktifBox) row.aktifBox.checked = state.songs[i].aktif !== false;
      if (row.row && row.row.classList) {
        row.row.classList.toggle('pl-off', state.songs[i].aktif === false);
      }
    });
  }
  document.querySelectorAll('#pl-jumlah .pl-chip').forEach(function (b) {
    b.addEventListener('click', function () {
      var n = +b.dataset.jumlah;
      state.songs.forEach(function (song, i) { song.aktif = i < n; });
      if (state.selected >= n) state.selected = -1;
      syncJumlah(); syncSongSelect(); requestDraw();
      toast('success', n + ' poster dimasukkan.');
    });
  });

  /* ---------- kontrol ---------- */
  function bindRange(id, key) {
    var el = document.getElementById(id);
    var out = document.getElementById(id + '-out');
    el.addEventListener('input', function () {
      state[key] = +el.value; out.textContent = el.value + '%'; requestDraw();
    });
  }
  bindRange('pl-dim', 'dim'); bindRange('pl-blur', 'blur');
  bindRange('pl-glow', 'glow'); bindRange('pl-zoom', 'zoom');
  bindRange('pl-pan', 'pan'); bindRange('pl-gerak', 'gerak');
  bindRange('pl-persp', 'persp'); bindRange('pl-thick', 'thick');
  bindRange('pl-frost', 'frost'); bindRange('pl-pendar', 'pendar');
  document.querySelectorAll('#pl-fx .pl-chip').forEach(function (b) {
    b.addEventListener('click', function () { state.fx = b.dataset.fx; syncChips('pl-fx', 'fx', state.fx); requestDraw(); });
  });
  document.querySelectorAll('#pl-format .pl-chip').forEach(function (b) {
    b.addEventListener('click', function () { state.format = b.dataset.format; syncChips('pl-format', 'format', state.format); });
  });
  document.querySelectorAll('#pl-durasi .pl-chip').forEach(function (b) {
    b.addEventListener('click', function () { state.durasi = +b.dataset.durasi; syncChips('pl-durasi', 'durasi', b.dataset.durasi); syncMulai(); });
  });
  var kilauBtn = document.getElementById('pl-kilau');
  kilauBtn.addEventListener('click', function () {
    state.kilau = !state.kilau; kilauBtn.classList.toggle('active', state.kilau); requestDraw();
  });
  var judulBtn = document.getElementById('pl-judul');
  var judulIn = document.getElementById('pl-judul-text');
  judulBtn.addEventListener('click', function () {
    judulIn.hidden = !judulIn.hidden;
    judulBtn.classList.toggle('active', !judulIn.hidden);
    if (judulIn.hidden) { state.judul = ''; requestDraw(); } else judulIn.focus();
  });
  judulIn.addEventListener('input', function () { state.judul = judulIn.value.trim(); requestDraw(); });

  var bgFile = document.getElementById('pl-bg-file');
  var cutBtn = document.getElementById('pl-cutout');
  document.getElementById('pl-bg-photo').addEventListener('click', function () { bgFile.click(); });
  /* Potong latar otomatis: server yang sama dengan fitur Hapus Latar
     (⭐ Premium). Hasil potongannya dipakai untuk efek nembus 3D:
     foto asli tetap utuh, kartu belakang tertutup badan orangnya. */
  /* Status nembus yang kelihatan di tab Foto, agar jelas kartu
     benar di belakang objek atau belum (mis. potongan belum jadi).
     Tanpa potongan, kartu disebar ke tepi di depan foto — itu yang
     membuat hasil video terasa "tidak nembus". */
  function setNembusStatus() {
    var el = document.getElementById('pl-nembus-status');
    if (!el) return;
    if (!state.cutout) {
      el.textContent = '✂️ Nembus 3D mati — kartu di depan foto. Nyalakan chip Nembus 3D agar kartu di belakangmu.';
    } else if (state.cutting) {
      el.textContent = '✂️ Sedang memotong latar… tunggu sampai selesai agar kartunya nembus di belakangmu, termasuk di video.';
    } else if (state.cutImg && state.bgImg) {
      el.textContent = '✅ Nembus 3D aktif — kartu lagu di belakangmu tertutup badanmu, termasuk di hasil video/foto bergerak.';
    } else if (state.bgImg) {
      el.textContent = '⚠️ Nembus 3D belum aktif — latar belum terpotong, kartu masih di depan foto. Ketuk chip Nembus 3D untuk memotong lagi.';
    } else {
      el.textContent = '✂️ Nembus 3D: pilih fotomu dulu — latarnya dipotong otomatis, kartu ada di belakangmu tertutup badanmu, termasuk di hasil video.';
    }
  }
  /* ---------- potong latar CEPAT ----------
     Dulu foto asli full-size (3-8 MB, 3000x4000) dikirim apa adanya:
     unggah lama, server lama memproses, hasil PNG-nya pun besar
     diunduh balik. Sekarang:
     1) foto DIKECILKAN dulu di HP sebelum kirim (sisi terpanjang
        maks 1600px, JPEG) — poster cuma 1080px lebar, jadi hasil
        potongannya tetap tajam, tapi yang dikirim/diunduh jauh
        lebih kecil dan server jauh lebih cepat selesai.
     2) HASIL DISIMPAN (memori + IndexedDB di HP pengguna): foto
        yang sama dipilih lagi / halaman dibuka lagi = potongan
        langsung terpasang, tanpa kirim ke server sama sekali.
     3) potong dimulai SEGERA saat foto dipilih, sejajar dengan
        pratinjau dimuat, tidak menunggu pratinjau selesai. */
  var CUT_MAX = 1600;
  var cutSeq = 0;
  var cutMemCache = {};
  function cutKey(file) {
    return (file.name || 'foto') + '|' + file.size + '|' + (file.lastModified || 0);
  }
  function cutDb(cb) {
    if (typeof indexedDB === 'undefined') { cb(null); return; }
    try {
      var req = indexedDB.open('stikerku-poster-lagu', 1);
      req.onupgradeneeded = function () { req.result.createObjectStore('potongan'); };
      req.onsuccess = function () { cb(req.result); };
      req.onerror = function () { cb(null); };
    } catch (e) { cb(null); }
  }
  function cutCacheGet(key, cb) {
    if (cutMemCache[key]) { cb(cutMemCache[key]); return; }
    cutDb(function (db) {
      if (!db) { cb(null); return; }
      try {
        var rq = db.transaction('potongan').objectStore('potongan').get(key);
        rq.onsuccess = function () {
          var v = rq.result;
          cb(v && v.blob ? v.blob : null);
        };
        rq.onerror = function () { cb(null); };
      } catch (e) { cb(null); }
    });
  }
  function cutCacheDelete(key) {
    delete cutMemCache[key];
    cutDb(function (db) {
      if (!db) return;
      try { db.transaction('potongan', 'readwrite').objectStore('potongan').delete(key); }
      catch (e) {}
    });
  }
  function cutCachePut(key, blob) {
    cutMemCache[key] = blob;
    cutDb(function (db) {
      if (!db) return;
      try {
        var store = db.transaction('potongan', 'readwrite').objectStore('potongan');
        store.put({ blob: blob, ts: Date.now() }, key);
        /* simpan 6 potongan terakhir saja agar penyimpanan HP
           tidak membengkak */
        var all = store.getAllKeys();
        all.onsuccess = function () {
          var keys = all.result || [];
          if (keys.length <= 6) return;
          var vals = store.getAll();
          vals.onsuccess = function () {
            var rows = keys.map(function (k, i) {
              return { k: k, ts: (vals.result[i] && vals.result[i].ts) || 0 };
            }).sort(function (a, b) { return a.ts - b.ts; });
            rows.slice(0, rows.length - 6).forEach(function (r) {
              try { store.delete(r.k); } catch (e) {}
              delete cutMemCache[r.k];
            });
          };
        };
      } catch (e) {}
    });
  }
  /* Kecilkan foto sebelum kirim. cb(blobKecil) atau cb(null) bila
     foto sudah kecil / gagal dikecilkan (kirim aslinya saja). */
  function shrinkForCut(file, cb) {
    function fromBitmap(bmp, w, h) {
      var maxDim = Math.max(w, h);
      /* sisi terpanjang maks 1600px, tapi lebar jangan di bawah
         1080px (lebar poster) agar orangnya tetap tajam; foto
         WhatsApp pun bisa 2340x4160 walau berkasnya kecil, dan
         dimensi sebesar itu yang membuat server + hasil PNG lama */
      var s = Math.min(1, Math.max(CUT_MAX / maxDim, Math.min(1080 / w, 1)));
      if (s >= 1 && file.size < 900 * 1024) { cb(null); return; }
      var cv = document.createElement('canvas');
      cv.width = Math.max(1, Math.round(w * s));
      cv.height = Math.max(1, Math.round(h * s));
      try { cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height); }
      catch (e) { cb(null); return; }
      if (bmp.close) { try { bmp.close(); } catch (e) {} }
      cv.toBlob(function (blob) {
        /* hanya pakai hasil kecil bila memang lebih kecil */
        cb(blob && blob.size < file.size ? blob : null);
      }, 'image/jpeg', 0.87);
    }
    if (typeof createImageBitmap !== 'undefined') {
      createImageBitmap(file, { imageOrientation: 'from-image' })
        .then(function (bmp) { fromBitmap(bmp, bmp.width, bmp.height); })
        .catch(function () { cb(null); });
    } else {
      var img = new Image();
      img.onload = function () { fromBitmap(img, img.width, img.height); };
      img.onerror = function () { cb(null); };
      img.src = URL.createObjectURL(file);
    }
  }
  function cutBackground(fileOverride) {
    var srcFile = fileOverride || state.bgFile;
    if (!srcFile || state.cutting || state.cutImg) return;
    var prem = window.StikerApi && window.StikerApi.isPremiumLocal();
    if (!prem) {
      toast('info', 'Foto terpasang utuh. Efek nembus 3D (kartu di belakangmu, tidak menutupi orangnya) khusus Premium ⭐.');
      setNembusStatus(); return;
    }
    var seq = ++cutSeq;
    state.cutting = true;
    setNembusStatus();
    cutBtn.textContent = '✂️ Sedang memotong latar…';
    /* Persen + animasi loading infinity agar prosesnya kelihatan:
       overlay global (maskot + loader infinity + persen + bar).
       Tahap terukur: kecilkan foto 5%, kirim 15%, server menjawab
       80%, hasil diterima 95%, 100% hanya saat potongan benar
       terpasang. Di antaranya persen estimasi halus (mentok 92%). */
    var UI = window.StikerUI;
    if (UI && UI.showLoading) {
      UI.showLoading('✂️ Memotong latar belakang…');
      if (UI.setLoadingProgress) UI.setLoadingProgress(5);
    }
    function cutDone() {
      if (seq !== cutSeq) return;
      state.cutting = false;
      cutBtn.textContent = '✂️ Nembus 3D · potong latar ⭐';
      setNembusStatus();
      if (UI && UI.hideLoading) UI.hideLoading();
    }
    function pasangPotongan(blob, dariSimpanan) {
      if (seq !== cutSeq) return;
      if (UI && UI.setLoadingProgress) UI.setLoadingProgress(95);
      /* hasil potongan DIVALIDASI sebagai gambar dulu (benar-benar
         bisa didekode), baru disimpan ke IndexedDB — respons rusak
         (mis. halaman error) tidak boleh mengotori cache dan
         terpasang berulang-ulang tiap foto ini dipilih lagi */
      var img = new Image();
      var objUrl = URL.createObjectURL(blob);
      img.onload = function () {
        if (seq !== cutSeq) return;
        if (!img.width || !img.height) { img.onerror(); return; }
        if (!dariSimpanan) cutCachePut(key, blob);
        state.cutImg = img; requestDraw();
        cutDone();
        toast('success', dariSimpanan
          ? '✂️ Efek nembus 3D aktif! Potongan foto ini sudah tersimpan, jadi langsung terpasang tanpa menunggu.'
          : '✂️ Efek nembus 3D aktif! Foto aslimu tetap utuh, kartu lagu ada di belakangmu, tidak menutupi orangnya.');
      };
      img.onerror = function () {
        /* potongan rusak: buang dari cache agar tidak dicoba lagi */
        cutCacheDelete(key);
        try { URL.revokeObjectURL(objUrl); } catch (e) {}
        if (seq !== cutSeq) return;
        cutDone();
        toast('error', 'Hasil potongan tidak bisa dibaca. Foto penuh tetap terpasang.');
      };
      img.src = objUrl;
    }
    var key = cutKey(srcFile);
    /* hasil tersimpan? langsung pasang, tanpa server */
    cutCacheGet(key, function (cached) {
      if (seq !== cutSeq) return;
      if (cached) { pasangPotongan(cached, true); return; }
      if (UI && UI.setLoadingText) UI.setLoadingText('✂️ Mengecilkan foto biar cepat…');
      shrinkForCut(srcFile, function (small) {
        if (seq !== cutSeq) return;
        var sendFile = small || srcFile;
        if (sendFile.size > 10 * 1024 * 1024) {
          cutDone();
          toast('error', 'Foto terlalu besar untuk dipotong (maks 10 MB). Foto penuh tetap terpasang.');
          return;
        }
        if (UI && UI.setLoadingProgress) UI.setLoadingProgress(15);
        if (UI && UI.setLoadingText) UI.setLoadingText('✂️ Memotong latar belakang…');
        var form = new FormData();
        form.append('media', sendFile, 'foto.jpg');
        try {
          var code = window.localStorage.getItem('stikerku_premium_code') || '';
          if (code) form.append('premiumCode', code);
        } catch (e) {}
        if (window.StikerApi && window.StikerApi.premiumFields) {
          var pf = window.StikerApi.premiumFields();
          if (pf.premiumToken) form.append('premiumToken', pf.premiumToken);
        }
        /* timeout ~90 dtk: server macet tidak boleh membuat overlay
           loading menggantung selamanya */
        var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
        var cutTimer = ctrl ? setTimeout(function () { ctrl.abort(); }, 90000) : null;
        function clearCutTimer() { if (cutTimer) { clearTimeout(cutTimer); cutTimer = null; } }
        fetch('https://stikerku.pages.dev/api/removebg',
          { method: 'POST', body: form, signal: ctrl ? ctrl.signal : undefined })
          .then(function (r) {
            if (UI && UI.setLoadingProgress) UI.setLoadingProgress(80);
            if (UI && UI.setLoadingText) UI.setLoadingText('✂️ Hampir selesai, mengambil hasil potongan…');
            if (!r.ok) {
              return r.json().catch(function () { return {}; }).then(function (j) {
                throw new Error(j.error || 'Pemotong latar gagal. Foto penuh tetap terpasang.');
              });
            }
            return r.blob();
          })
          .then(function (blob) {
            clearCutTimer();
            /* simpan ke cache nanti di pasangPotongan, setelah
               blob terbukti gambar yang bisa didekode */
            pasangPotongan(blob, false);
          })
          .catch(function (e) {
            clearCutTimer();
            if (seq !== cutSeq) return;
            cutDone();
            toast('error', e && e.name === 'AbortError'
              ? 'Memotong latar terlalu lama (lebih dari 90 detik) jadi dibatalkan. Foto penuh tetap terpasang — coba lagi ya.'
              : (e.message || 'Gagal memotong latar. Foto penuh tetap terpasang.'));
          });
      });
    });
  }
  bgFile.addEventListener('change', function () {
    var f = bgFile.files[0]; if (!f) return;
    state.bgFile = f;
    state.cutImg = null;
    state.cutting = false;
    cutSeq++;
    clearLive();
    /* potong latar dimulai SEGERA, sejajar pratinjau dimuat —
       tidak menunggu foto selesai tampil dulu */
    if (state.cutout) cutBackground();
    var img = new Image();
    img.onload = function () {
      state.bgImg = img;
      requestDraw();
      if (!state.cutout) toast('success', 'Foto latar terpasang.');
      else if (!state.cutImg && !state.cutting &&
        window.StikerApi && window.StikerApi.isPremiumLocal()) cutBackground();
    };
    img.onerror = function () {
      /* berkas bukan gambar / rusak: beri pesan, hentikan potong
         latar yang terlanjur jalan untuk berkas ini */
      cutSeq++; state.cutting = false; state.bgFile = null; bgFile.value = '';
      cutBtn.textContent = '✂️ Nembus 3D · potong latar ⭐';
      if (window.StikerUI && window.StikerUI.hideLoading) window.StikerUI.hideLoading();
      setNembusStatus(); requestDraw();
      toast('error', 'Foto latar itu tidak bisa dibaca — pilih berkas gambar lain ya (JPG/PNG).');
    };
    img.src = URL.createObjectURL(f);
  });
  document.getElementById('pl-bg-clear').addEventListener('click', function () {
    state.bgImg = null; state.bgFile = null; state.cutImg = null; state.cutting = false; cutSeq++; bgFile.value = ''; clearLive(); setNembusStatus(); requestDraw();
  });
  cutBtn.addEventListener('click', function () {
    state.cutout = !state.cutout;
    cutBtn.classList.toggle('active', state.cutout); setNembusStatus(); requestDraw();
    if (state.cutout && state.bgFile && !state.cutImg) cutBackground();
    else if (state.cutout && !state.bgFile) toast('info', 'Pilih fotomu dulu — latarnya langsung kupotong otomatis.');
  });
  var mirrorBtn = document.getElementById('pl-mirror');
  mirrorBtn.addEventListener('click', function () {
    state.mirror = !state.mirror;
    mirrorBtn.classList.toggle('active', state.mirror); requestDraw();
  });
  document.getElementById('pl-shuffle').addEventListener('click', function () {
    state.layout = (state.layout + 1 + Math.floor(Math.random() * 2)) % LAYOUTS.length;
    state.seed = Math.floor(Math.random() * 999);
    var bgs = Object.keys(BG);
    state.bgStyle = bgs[Math.floor(Math.random() * bgs.length)];
    syncChips('pl-bg-styles', 'bg', state.bgStyle);
    state.songs.forEach(function (s) { s.prog = .15 + Math.random() * .7; });
    state.cardAdj.forEach(function (a) { a.dx = 0; a.dy = 0; });
    requestDraw(); toast('success', 'Desain diacak!');
  });
  function syncChips(id, attr, val) {
    document.querySelectorAll('#' + id + ' .pl-chip').forEach(function (b) {
      b.classList.toggle('active', b.dataset[attr] === val);
    });
  }
  document.querySelectorAll('#pl-bg-styles .pl-chip').forEach(function (b) {
    b.addEventListener('click', function () {
      state.bgStyle = b.dataset.bg; syncChips('pl-bg-styles', 'bg', state.bgStyle); requestDraw();
    });
  });
  document.querySelectorAll('#pl-card-styles .pl-chip').forEach(function (b) {
    b.addEventListener('click', function () {
      state.cardStyle = b.dataset.card; syncChips('pl-card-styles', 'card', state.cardStyle); requestDraw();
    });
  });

  /* ---------- tab editor: Foto/Kartu/Gaya kartu/Gaya latar/Efek/Teks/Stiker/Lagu/Ekspor ---------- */
  document.querySelectorAll('#pl-editor-tabs .pl-chip').forEach(function (b) {
    b.addEventListener('click', function () {
      syncChips('pl-editor-tabs', 'etab', b.dataset.etab);
      document.querySelectorAll('.pl-tab-panel').forEach(function (panel) {
        panel.hidden = panel.id !== 'pl-etab-' + b.dataset.etab;
      });
    });
  });
  document.querySelectorAll('#pl-layouts .pl-chip').forEach(function (b) {
    b.addEventListener('click', function () {
      state.layout = +b.dataset.layout;
      /* ganti susunan: geseran drag direset agar kartu rapi lagi */
      state.cardAdj.forEach(function (a) { a.dx = 0; a.dy = 0; });
      syncChips('pl-layouts', 'layout', b.dataset.layout);
      requestDraw();
    });
  });
  /* Ketuk kartu di poster untuk mengubahnya (tab Kartu) */
  var kartuLabel = document.getElementById('pl-kartu-terpilih');
  function selectCard(i) {
    state.selected = i;
    if (kartuLabel) kartuLabel.textContent = '🃏 Kartu terpilih: ' +
      (state.songs[i].title || 'Lagu ' + (i + 1)) + ' — putar/besarkan di bawah, atau ubah lagunya.';
    requestDraw();
    toast('info', 'Kartu "' + (state.songs[i].title || 'Lagu ' + (i + 1)) + '" dipilih. Atur di tab Kartu ya.');
  }
  /* titik sentuh/klik di pratinjau -> koordinat poster 1080×1920 */
  function posterPoint(e) {
    var box = canvas.getBoundingClientRect && canvas.getBoundingClientRect();
    if (!box || !box.width || e.clientX == null) return null;
    return { x: (e.clientX - box.left) / box.width * W,
             y: (e.clientY - box.top) / box.height * H };
  }
  /* kartu (yang dicentang) di titik itu, -1 bila tidak ada */
  function cardAt(px, py) {
    var aktif = activeSongs();
    var layout = layoutPositions(state.layout, aktif.length);
    for (var k = aktif.length - 1; k >= 0; k--) {
      var i = aktif[k].i, pos = layout[k], adj = state.cardAdj[i];
      var drawn = state._cardCenters && state._cardCenters[i];
      var cx = drawn ? drawn.x : pos.x * W + 165 + (adj.dx || 0);
      var cy = drawn ? drawn.y : pos.y * H + 226 + (adj.dy || 0);
      if (Math.abs(px - cx) <= 175 * pos.d * adj.d &&
          Math.abs(py - cy) <= 236 * pos.d * adj.d) return i;
    }
    return -1;
  }
  canvas.addEventListener('click', function (e) {
    var pt = posterPoint(e); if (!pt) return;
    var i = cardAt(pt.x, pt.y);
    if (i >= 0) selectCard(i);
  });
  /* Geser (drag) kartu di pratinjau dengan kemauan sendiri:
     sentuh/tekan kartu lalu seret — kartunya mengikuti jari/mouse,
     tetap dijepit utuh di dalam poster (anti-kepotong). Posisi
     hasil geser ikut ekspor gambar/video/foto bergerak. Ketuk
     tanpa geser tetap memilih kartu. Pratinjau tetap ringan:
     hanya digambar ulang selama menggeser. */
  var drag = null;
  canvas.addEventListener('pointerdown', function (e) {
    if (state.exporting) return;
    var pt = posterPoint(e); if (!pt) return;
    var i = cardAt(pt.x, pt.y);
    if (i < 0) return;
    var adj = state.cardAdj[i];
    drag = { i: i, startX: pt.x, startY: pt.y,
             dx: adj.dx || 0, dy: adj.dy || 0, moved: false };
    state.selected = i;
    if (kartuLabel) kartuLabel.textContent = '🃏 Kartu terpilih: ' +
      (state.songs[i].title || 'Lagu ' + (i + 1)) +
      ' — geser untuk memindahkan, putar/besarkan di tab Kartu.';
    if (canvas.setPointerCapture && e.pointerId != null) {
      try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
    }
    if (e.preventDefault) e.preventDefault();
    requestDraw();
  });
  canvas.addEventListener('pointermove', function (e) {
    if (!drag) return;
    var pt = posterPoint(e); if (!pt) return;
    var adj = state.cardAdj[drag.i];
    adj.dx = drag.dx + (pt.x - drag.startX);
    adj.dy = drag.dy + (pt.y - drag.startY);
    if (Math.abs(pt.x - drag.startX) + Math.abs(pt.y - drag.startY) > 6) drag.moved = true;
    if (e.preventDefault) e.preventDefault();
    requestDraw();
  });
  function endDrag() {
    if (!drag) return;
    var wasMoved = drag.moved, i = drag.i;
    drag = null;
    requestDraw();
    if (wasMoved) toast('success', 'Kartu "' +
      (state.songs[i].title || 'Lagu ' + (i + 1)) + '" digeser. Reset di tab Kartu bila mau kembali.');
  }
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  function adjSelected(fn) {
    if (state.selected < 0) { toast('info', 'Ketuk dulu kartunya di poster ya.'); return; }
    fn(state.cardAdj[state.selected]); requestDraw();
  }
  document.getElementById('pl-kartu-putar-kiri').addEventListener('click', function () {
    adjSelected(function (a) { a.r = Math.max(-30, a.r - 4); });
  });
  document.getElementById('pl-kartu-putar-kanan').addEventListener('click', function () {
    adjSelected(function (a) { a.r = Math.min(30, a.r + 4); });
  });
  document.getElementById('pl-kartu-besar').addEventListener('click', function () {
    adjSelected(function (a) { a.d = Math.min(1.45, a.d * 1.08); });
  });
  document.getElementById('pl-kartu-kecil').addEventListener('click', function () {
    adjSelected(function (a) { a.d = Math.max(.55, a.d / 1.08); });
  });
  document.getElementById('pl-kartu-reset').addEventListener('click', function () {
    adjSelected(function (a) { a.r = 0; a.d = 1; a.dx = 0; a.dy = 0; });
  });
  document.getElementById('pl-kartu-ubah-lagu').addEventListener('click', function () {
    if (state.selected < 0) { toast('info', 'Ketuk dulu kartunya di poster ya.'); return; }
    document.querySelectorAll('#pl-editor-tabs .pl-chip').forEach(function (b) {
      if (b.dataset.etab === 'lagu') b.click();
    });
    if (songRows[state.selected]) songRows[state.selected].titleIn.focus();
  });
  /* Susun ulang: urutan lagu diacak ulang di susunan yang sama */
  document.getElementById('pl-susun-ulang').addEventListener('click', function () {
    var before = state.songs.map(function (s) { return s.title; }).join('|');
    for (var tries = 0; tries < 12; tries++) {
      for (var i = state.songs.length - 1; i > 0; i--) {
        var j = Math.floor(Math.random() * (i + 1));
        var tmp = state.songs[i]; state.songs[i] = state.songs[j]; state.songs[j] = tmp;
      }
      if (state.songs.map(function (s) { return s.title; }).join('|') !== before) break;
    }
    state.songs.forEach(function (song, i) {
      var row = songRows[i]; if (!row) return;
      row.titleIn.value = song.title; row.artistIn.value = song.artist;
      row.qIn.value = song.artist + ' ' + song.title;
      row.coverBtn.innerHTML = song.coverUrl ? '<img alt="" src="' + song.coverUrl + '">' : '🎵';
    });
    state.seed = Math.floor(Math.random() * 999);
    if (state.selected >= 0 && state.songs[state.selected].aktif) selectCard(state.selected);
    syncJumlah(); syncSongSelect(); requestDraw();
    toast('success', 'Susunan lagu diacak ulang!');
  });
  [['pl-st-burung', 'stBurung'], ['pl-st-hati', 'stHati'], ['pl-st-bintang', 'stBintang']]
    .forEach(function (pair) {
      var btn = document.getElementById(pair[0]);
      btn.addEventListener('click', function () {
        state[pair[1]] = !state[pair[1]];
        btn.classList.toggle('active', state[pair[1]]);
        requestDraw();
      });
    });
  /* Acak desain ikut menyelaraskan chip tata letak */
  var shuffleBtn = document.getElementById('pl-shuffle');
  shuffleBtn.addEventListener('click', function () {
    syncChips('pl-layouts', 'layout', String(state.layout));
  });

  /* ---------- foto live ----------
     Video pendek dari galeri (live photo) jadi foto latar bergerak.
     Pratinjau diam menampilkan frame pertamanya (ringan); videonya
     baru diputar loop saat ekspor video/foto bergerak. Bila potong
     latar menyala, frame pertama dipotong latarnya lebih dulu. */
  var liveFile = document.getElementById('pl-live-file');
  function clearLive() {
    if (state.liveVideo) { try { state.liveVideo.pause(); } catch (e) {} }
    if (state.liveUrl) { try { URL.revokeObjectURL(state.liveUrl); } catch (e) {} }
    state.liveVideo = null; state.liveUrl = '';
    if (liveFile) liveFile.value = '';
  }
  document.getElementById('pl-live-photo').addEventListener('click', function () { liveFile.click(); });
  liveFile.addEventListener('change', function () {
    var f = liveFile.files[0]; if (!f) return;
    clearLive();
    state.bgFile = null; state.cutImg = null; state.cutting = false; cutSeq++; bgFile.value = '';
    var v = document.createElement('video');
    v.muted = true; v.loop = true; v.playsInline = true; v.preload = 'auto';
    state.liveUrl = URL.createObjectURL(f);
    v.src = state.liveUrl;
    state.liveVideo = v;
    var shown = false;
    function gagalLive() {
      if (shown || state.liveVideo !== v) return;
      shown = true;
      clearLive(); setNembusStatus(); requestDraw();
      toast('error', 'Video foto live itu tidak bisa dibaca — pilih video lain ya (MP4/MOV dari galeri).');
    }
    function showFrame() {
      if (shown) return;
      /* belum ada frame yang benar-benar terbaca = belum terpasang,
         jangan toast sukses palsu */
      if (!v.videoWidth || !v.videoHeight) { gagalLive(); return; }
      shown = true;
      state.bgImg = v;
      requestDraw();
      toast('success', '📸 Foto live terpasang. Pratinjau diam biar ringan — geraknya jalan saat ekspor video/foto bergerak.');
      if (state.cutout) {
        try {
          var fc = document.createElement('canvas');
          fc.width = v.videoWidth || 720; fc.height = v.videoHeight || 1280;
          fc.getContext('2d').drawImage(v, 0, 0, fc.width, fc.height);
          fc.toBlob(function (blob) {
            if (blob) cutBackground(new File([blob], 'foto-live.jpg', { type: 'image/jpeg' }));
          }, 'image/jpeg', 0.92);
        } catch (e) {}
      }
    }
    v.addEventListener('error', gagalLive);
    v.addEventListener('loadeddata', function () {
      try { v.currentTime = Math.min(0.1, (v.duration || 1) / 2); } catch (e) { showFrame(); }
    });
    v.addEventListener('seeked', showFrame);
    setTimeout(function () {
      if (shown) return;
      if (v.videoWidth && v.videoHeight) showFrame(); else gagalLive();
    }, 2500);
  });

  /* ---------- panel Bagikan (tab Video / Foto bergerak / Gambar) ---------- */
  var laguSelect = document.getElementById('pl-lagu-select');
  function syncSongSelect() {
    if (!laguSelect) return;
    var cur = laguSelect.value;
    laguSelect.innerHTML = '';
    /* pilihan lagu suara hanya poster yang dicentang/dimasukkan */
    activeSongs().forEach(function (entry) {
      var o = document.createElement('option');
      o.value = entry.i;
      o.textContent = (entry.i + 1) + '. ' + (entry.song.title || 'Judul lagu') + ' — ' + (entry.song.artist || 'Penyanyi');
      laguSelect.appendChild(o);
    });
    var curAktif = cur !== '' && state.songs[+cur] && state.songs[+cur].aktif;
    laguSelect.value = curAktif ? cur : activeSongs()[0].i;
    state.laguIdx = +laguSelect.value || 0;
  }
  laguSelect.addEventListener('change', function () {
    state.laguIdx = +laguSelect.value || 0; stopMulaiPreview();
  });
  /* Slider "Mulai dari": memilih lagu dimulai dari detik ke berapa.
     Cuplikan lagu 30 detik, jadi titik mulai paling akhir =
     30 - durasi video; slider menyesuaikan saat durasi diganti.
     Tombol dengarkan memutar cuplikan tepat dari titik itu agar
     bisa dicek sebelum ekspor. */
  var mulaiIn = document.getElementById('pl-mulai');
  var mulaiOut = document.getElementById('pl-mulai-out');
  function mulaiMax() { return Math.max(0, 30 - state.durasi); }
  function syncMulai() {
    state.mulai = Math.min(Math.max(0, state.mulai || 0), mulaiMax());
    mulaiIn.max = mulaiMax();
    mulaiIn.value = state.mulai;
    mulaiOut.textContent = state.mulai + ' dtk';
  }
  mulaiIn.addEventListener('input', function () {
    state.mulai = +mulaiIn.value;
    mulaiOut.textContent = state.mulai + ' dtk';
    if (mulaiPreview) mulaiPreview.currentTime = state.mulai;
  });
  var mulaiPreview = null, mulaiPreviewTimer = null;
  var dengarBtn = document.getElementById('pl-mulai-dengar');
  function stopMulaiPreview() {
    if (mulaiPreviewTimer) { clearTimeout(mulaiPreviewTimer); mulaiPreviewTimer = null; }
    if (mulaiPreview) { try { mulaiPreview.pause(); } catch (e) {} mulaiPreview = null; }
    if (dengarBtn) dengarBtn.textContent = '▶ Dengarkan dari sini';
  }
  if (dengarBtn) dengarBtn.addEventListener('click', function () {
    if (mulaiPreview) { stopMulaiPreview(); return; }
    var song = state.songs[state.laguIdx];
    if (!song || !song.preview || typeof Audio === 'undefined') {
      toast('info', 'Lagu terpilih belum ada cuplikan suaranya — cari/impor lagunya dulu ya.');
      return;
    }
    mulaiPreview = new Audio(song.preview);
    mulaiPreview.crossOrigin = 'anonymous';
    var mulaiDari = state.mulai;
    mulaiPreview.addEventListener('loadedmetadata', function () {
      try { mulaiPreview.currentTime = mulaiDari; } catch (e) {}
    });
    mulaiPreview.addEventListener('seeked', function () {
      if (mulaiPreview) mulaiPreview.play().catch(function () {});
    });
    mulaiPreview.load();
    dengarBtn.textContent = '⏸ Berhenti dengarkan';
    toast('success', '▶ Lagu dimulai dari detik ' + mulaiDari + ' selama ' + state.durasi + ' dtk.');
    mulaiPreviewTimer = setTimeout(stopMulaiPreview, state.durasi * 1000);
  });
  syncMulai();
  function bindChips(id, attr, apply) {
    document.querySelectorAll('#' + id + ' .pl-chip').forEach(function (b) {
      b.addEventListener('click', function () { apply(b.dataset[attr]); syncChips(id, attr, b.dataset[attr]); });
    });
  }
  bindChips('pl-kualitas', 'kualitas', function (v) { state.kualitas = +v; });
  bindChips('pl-fps', 'fps', function (v) { state.fps = +v; });
  document.querySelectorAll('#pl-suara-chips .pl-chip').forEach(function (b) {
    b.addEventListener('click', function () {
      state.suara = b.dataset.suara === 'lagu';
      syncChips('pl-suara-chips', 'suara', b.dataset.suara);
    });
  });
  var buatBtn = document.getElementById('pl-buat-video');
  var downloadPngBtn = document.getElementById('pl-download-png');
  var exportTabBtns = document.querySelectorAll('#pl-tabs .pl-chip');
  /* Selama ekspor video berjalan (termasuk finalisasi MP4), tab
     Video/Foto bergerak/Gambar dan tombol unduh gambar dikunci:
     canvas sedang dipakai merekam pada ukuran ekspor, mengganti
     tab / mengunduh gambar di tengah jalan merusak hasil. */
  function setExportLock(locked) {
    buatBtn.disabled = locked;
    if (downloadPngBtn) downloadPngBtn.disabled = locked;
    exportTabBtns.forEach(function (b) { b.disabled = locked; });
  }
  exportTabBtns.forEach(function (b) {
    b.addEventListener('click', function () {
      if (state.exporting) return;
      state.tab = b.dataset.tab;
      syncChips('pl-tabs', 'tab', state.tab);
      document.getElementById('pl-panel-video').hidden = state.tab === 'gambar';
      document.getElementById('pl-panel-gambar').hidden = state.tab !== 'gambar';
      buatBtn.textContent = state.tab === 'bergerak'
        ? '📸 Buat foto bergerak ⭐ Premium' : '🎬 Buat video ⭐ Premium';
    });
  });
  syncSongSelect();

  /* ---------- ekspor ---------- */
  function download(blob, name) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click();
    /* JANGAN revoke cepat: video beberapa MB di Chrome Android
       masih disalin ke folder Unduhan setelah klik; revoke 4 detik
       bisa membuat unduhan batal/hilang dari galeri. Tahan 60 dtk.
       Nama file juga diberi cap waktu agar tidak tertimpa file
       lama bernama sama (galeri mengira tidak ada file baru). */
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 60000);
  }
  function stampName(base, ext) {
    var d = new Date();
    function pad(n) { return (n < 10 ? '0' : '') + n; }
    return base + '-' + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) +
      '-' + pad(d.getHours()) + pad(d.getMinutes()) + pad(d.getSeconds()) + '.' + ext;
  }
  /* Finalisasi MP4 agar terbaca galeri HP: rekaman MediaRecorder
     mentah itu MP4 terfragmentasi (atau WebM VP8/VP9+Opus) yang
     sering "tidak dapat dimuat"/tidak terindeks galeri Android.
     Dirapikan pakai ffmpeg.wasm yang sama dengan Studio menjadi
     MP4 biasa H.264 + AAC + faststart (moov di depan):
     - rekaman MP4: video di-copy (cepat, tanpa encode ulang,
       kualitas utuh), audio diencode AAC, container dirapikan.
     - rekaman WebM: transcode libx264 veryfast + AAC.
     Gagal total -> file rekaman asli tetap diunduh (tidak hilang)
     dengan peringatan jujur. */
  function finalizeMp4(blob, mime, done) {
    var isMp4 = mime && mime.indexOf('mp4') >= 0;
    var fallbackExt = isMp4 ? 'mp4' : 'webm';
    if (!window.StikerKuFF || !window.StikerKuFF.exec || !blob || !blob.size) {
      done(blob, fallbackExt, false);
      return;
    }
    var UI = window.StikerUI;
    if (UI && UI.showLoading) {
      UI.showLoading('🎬 Menyiapkan MP4 agar terbaca galeri…');
      if (UI.setLoadingProgress) UI.setLoadingProgress(5);
    }
    function progress(p) {
      if (UI && UI.setLoadingProgress) {
        UI.setLoadingProgress(Math.max(5, Math.min(99, Math.round((p || 0) * 100))));
      }
      if (UI && UI.setLoadingText) UI.setLoadingText('🎬 Menyiapkan MP4 agar terbaca galeri…');
    }
    function hide() { if (UI && UI.hideLoading) UI.hideLoading(); }
    var inputName = 'poster-rekaman.' + fallbackExt;
    function run(args) {
      return window.StikerKuFF.exec({
        inputs: [{ name: inputName, file: blob }],
        args: args, outputName: 'poster-lagu.mp4', mime: 'video/mp4',
        timeout: 300000, onProgress: progress
      });
    }
    var copyArgs = ['-i', inputName, '-map', '0:v:0', '-map', '0:a?',
      '-c:v', 'copy', '-c:a', 'aac', '-b:a', '128k',
      '-movflags', '+faststart', 'poster-lagu.mp4'];
    var transcodeArgs = ['-i', inputName, '-map', '0:v:0', '-map', '0:a?',
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20',
      '-pix_fmt', 'yuv420p', '-r', String(state.fps), '-vsync', 'cfr',
      '-c:a', 'aac', '-b:a', '128k',
      '-movflags', '+faststart', 'poster-lagu.mp4'];
    run(isMp4 ? copyArgs : transcodeArgs).then(function (mp4) {
      hide(); done(mp4, 'mp4', true);
    }).catch(function () {
      if (!isMp4) { hide(); done(blob, fallbackExt, false); return; }
      /* copy gagal (codec aneh): transcode penuh sebagai cadangan */
      run(transcodeArgs).then(function (mp4) {
        hide(); done(mp4, 'mp4', true);
      }).catch(function () { hide(); done(blob, fallbackExt, false); });
    });
  }
  downloadPngBtn.addEventListener('click', function () {
    if (state.exporting) {
      toast('info', 'Ekspor video masih berjalan — tunggu selesai dulu baru unduh gambar ya.');
      return;
    }
    draw(1200);
    var isJpeg = state.format === 'jpeg';
    canvas.toBlob(function (blob) {
      if (blob) { download(blob, 'poster-lagu-stikerku.' + (isJpeg ? 'jpg' : 'png')); toast('success', 'Poster terunduh!'); }
      else toast('error', 'Gagal membuat gambar, coba lagi ya.');
    }, isJpeg ? 'image/jpeg' : 'image/png', 0.92);
  });
  buatBtn.addEventListener('click', function () {
    var bergerak = state.tab === 'bergerak';
    var prem = window.StikerApi && window.StikerApi.isPremiumLocal();
    if (!prem) {
      toast('error', (bergerak ? 'Foto bergerak' : 'Ekspor video') + ' khusus Premium ⭐ Gambar tetap gratis.');
      setTimeout(function () { location.href = 'premium.html'; }, 1400);
      return;
    }
    if (state.exporting) return;
    /* Nembus di hasil video: jangan diam-diam mengekspor tanpa
       potongan (kartu jadi di depan foto, tidak nembus). Bila foto
       ada + Nembus 3D menyala tapi potongan belum jadi, potong dulu
       dan minta tekan lagi setelah selesai. */
    if (state.cutout && state.bgImg && !state.cutImg) {
      if (state.cutting) {
        toast('info', '✂️ Latar masih dipotong… tunggu sampai nembus 3D aktif, baru buat videonya agar kartunya di belakangmu.');
      } else if (state.bgFile) {
        toast('info', '✂️ Memotong latar dulu agar kartunya nembus di belakangmu di video. Tekan Buat video lagi setelah selesai ya.');
        cutBackground();
      } else {
        toast('info', '⚠️ Nembus 3D belum aktif untuk foto ini. Pilih ulang fotonya agar latarnya dipotong, baru buat videonya.');
      }
      setNembusStatus();
      return;
    }
    stopMulaiPreview();
    if (!canvas.captureStream || typeof MediaRecorder === 'undefined') {
      toast('error', 'Browser ini belum mendukung rekam video. Unduh gambar saja ya.');
      return;
    }
    var song = state.songs[state.laguIdx] || state.songs[0];
    var hasAudio = !!(state.suara && song && song.preview);
    /* Codec eksplisit H.264+AAC bila bisa: hasil akhirnya nanti
       dirapikan jadi MP4 faststart yang terbaca galeri (lihat
       finalizeMp4). WebM cadangan pakai VP8 (jauh lebih ringan
       diencode realtime daripada VP9 -> lebih sedikit frame drop),
       lalu ditranscode ke MP4 sesudah rekam. */
    var mimeCandidates = hasAudio
      ? ['video/mp4;codecs=avc1.640028,mp4a.40.2',
         'video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4',
         'video/webm;codecs=vp8,opus', 'video/webm;codecs=vp8', 'video/webm']
      : ['video/mp4;codecs=avc1.640028', 'video/mp4;codecs=avc1', 'video/mp4',
         'video/webm;codecs=vp8', 'video/webm'];
    var mime = mimeCandidates.filter(function (m) {
      return MediaRecorder.isTypeSupported(m);
    })[0];
    /* kualitas: 720p = 720×1280, 1080p = 1080×1920 */
    var outW = state.kualitas === 720 ? 720 : 1080;
    canvas.width = outW; canvas.height = outW * 16 / 9;
    /* pemanasan: render layer statis + sprite kartu SEKALI sebelum
       merekam, agar frame pertama rekaman tidak menanggung biaya
       render awal (sumber frame drop di awal video) */
    draw(0); draw(0);
    /* Ekspor dikunci sejak persiapan: tab + unduh gambar tidak bisa
       disentuh sampai rekaman + finalisasi selesai/gagal. */
    state.exporting = true;
    setExportLock(true);
    if (state.liveVideo) {
      try { state.liveVideo.pause(); state.liveVideo.currentTime = 0; } catch (e) {}
    }
    var audioEl = null, ac = null, audioTrack = null;
    function bersihkanAudio() {
      if (audioEl) { try { audioEl.pause(); } catch (e) {} audioEl = null; }
      if (ac) { try { ac.close(); } catch (e) {} ac = null; }
      audioTrack = null;
    }
    /* Gagal sebelum/semasa mulai merekam: pulihkan canvas 1080×1920,
       tutup AudioContext, buka kunci, beri pesan — jangan tinggalkan
       halaman dalam keadaan terkunci/ukuran ekspor. */
    function gagalMulai(pesan) {
      bersihkanAudio();
      if (state.liveVideo) { try { state.liveVideo.pause(); } catch (e) {} }
      state.exporting = false;
      exportClock = null;
      stopAnim();
      canvas.width = W; canvas.height = H;
      draw(1200);
      setExportLock(false);
      toast('error', pesan);
    }
    /* Audio DISIAPKAN + di-seek ke titik "Mulai dari" SEBELUM
       MediaRecorder dibuat/dimulai, dan baru diputar pada tick yang
       sama dengan rec.start(). Dulu recorder jalan duluan selagi
       audio masih load/seek, jadi awal video bisu dan titik
       mulainya meleset. Cuplikan gagal/lama dimuat: video tetap
       dibuat tanpa suara (diberi tahu), tidak menggantung. */
    function siapkanAudio() {
      return new Promise(function (resolve) {
        if (!hasAudio) {
          if (state.suara) toast('info', 'Lagu terpilih belum ada cuplikan suaranya — video dibuat tanpa suara.');
          resolve(false); return;
        }
        var mulai = Math.min(state.mulai, mulaiMax());
        var selesai = false;
        function siap(ok, pesan) {
          if (selesai) return; selesai = true;
          clearTimeout(timer);
          if (!ok) {
            bersihkanAudio();
            toast('info', pesan || 'Cuplikan lagu gagal dimuat — video dibuat tanpa suara.');
          }
          resolve(ok);
        }
        var timer = setTimeout(function () {
          siap(false, 'Cuplikan lagu terlalu lama dimuat — video dibuat tanpa suara agar titik mulainya tidak meleset.');
        }, 8000);
        try {
          var AC = window.AudioContext || window.webkitAudioContext;
          ac = new AC();
          if (ac.resume) ac.resume().catch(function () {});
          audioEl = new Audio(song.preview);
          audioEl.crossOrigin = 'anonymous';
          audioEl.preload = 'auto';
          var src = ac.createMediaElementSource(audioEl);
          var dest = ac.createMediaStreamDestination();
          src.connect(dest);
          audioTrack = dest.stream.getAudioTracks()[0] || null;
          function siapAudio() {
            if (ac && ac.resume && ac.state !== 'running') {
              ac.resume().then(function () { siap(true); },
                function () { siap(true); });
            } else siap(true);
          }
          audioEl.addEventListener('error', function () { siap(false); });
          audioEl.addEventListener('seeked', siapAudio);
          audioEl.addEventListener('loadedmetadata', function () {
            try { audioEl.currentTime = mulai; }
            catch (e) { siapAudio(); return; }
            /* mulai dari 0: tidak ada seek yang perlu ditunggu,
               cukup metadata terbaca */
            if (!mulai) siapAudio();
          });
          audioEl.load();
        } catch (e) { siap(false); }
      });
    }
    toast('info', 'Menyiapkan ' + (bergerak ? 'foto bergerak' : 'video') + '…');
    siapkanAudio().then(function () {
      var stream = null, videoTrack = null, rec = null;
      try {
        try {
          stream = canvas.captureStream(0);
          videoTrack = stream.getVideoTracks()[0] || null;
          if (!videoTrack || !videoTrack.requestFrame) throw new Error('no-requestFrame');
        } catch (e) {
          stream = canvas.captureStream(state.fps);
          videoTrack = null;
        }
        if (audioTrack) stream.addTrack(audioTrack);
        /* bitrate secukupnya untuk TikTok/galeri: bitrate ketinggian
           membebani encoder realtime HP dan ikut bikin frame drop.
           new MediaRecorder bisa melempar (codec tidak didukung di
           perangkat ini) — tangkap dan pulihkan keadaan. */
        rec = new MediaRecorder(stream,
          mime ? { mimeType: mime,
                   videoBitsPerSecond: state.kualitas === 720 ? 3500000 : 6000000,
                   audioBitsPerSecond: 128000 } : undefined);
      } catch (e) {
        gagalMulai('Browser ini gagal memulai perekaman video. Coba lagi ya — turunkan kualitas ke 720p bila masih gagal, atau unduh gambar saja.');
        return;
      }
      var chunks = [];
      rec.ondataavailable = function (e) { if (e.data.size) chunks.push(e.data); };
      rec.onerror = function () {
        gagalMulai('Rekaman video gagal di tengah jalan. Coba lagi ya — turunkan kualitas ke 720p bila masih gagal.');
      };
      rec.onstop = function () {
        bersihkanAudio();
        if (state.liveVideo) { try { state.liveVideo.pause(); } catch (e) {} }
        state.exporting = false;
        exportClock = null;
        stopAnim();
        canvas.width = W; canvas.height = H;
        draw(1200);
        var recorded = new Blob(chunks, { type: mime || 'video/webm' });
        if (!recorded.size) {
          setExportLock(false);
          toast('error', 'Hasil rekaman kosong, jadi tidak diunduh. Coba lagi ya.');
          return;
        }
        /* rapikan jadi MP4 H.264+AAC faststart agar terbaca galeri,
           baru diunduh dengan nama bercap waktu (tidak tertimpa).
           Kunci tab/unduh gambar baru dibuka setelah finalisasi. */
        finalizeMp4(recorded, mime, function (blob, ext, rapi) {
          setExportLock(false);
          download(blob, stampName((bergerak ? 'foto-bergerak' : 'poster-lagu') + '-stikerku', ext));
          if (rapi) {
            toast('success', (bergerak ? 'Foto bergerak' : 'Video poster') +
              ' MP4 terunduh! Cek galeri / folder Unduhan HP kamu.');
          } else {
            toast('info', (bergerak ? 'Foto bergerak' : 'Video poster') +
              ' terunduh, tapi perapian MP4 gagal — bila tidak tampil di galeri, buka dari folder Unduhan ya.');
          }
        });
      };
      /* animasi baru jalan di sini: kartu melayang + foto live diputar.
         Foto live SELALU diputar saat ekspor, termasuk saat Nembus 3D
         aktif: latar/videonya bergerak, orang dari frame pertama
         (potongan) tetap menimpa di atasnya jadi kartunya tetap
         nembus tertutup badan — bukan frame beku. */
      toast('success', 'Membuat ' + (bergerak ? 'foto bergerak' : 'video') + ' ' + state.durasi +
        ' dtk · ' + state.kualitas + 'p · ' + state.fps + ' FPS…');
      exportClock = { start: performance.now(), last: 0, track: videoTrack };
      draw(0);
      try {
        rec.start(250);
      } catch (e) {
        gagalMulai('Browser ini gagal memulai perekaman video. Coba lagi ya — turunkan kualitas ke 720p bila masih gagal.');
        return;
      }
      if (videoTrack && videoTrack.requestFrame) videoTrack.requestFrame();
      /* suara + foto live mulai pada tick yang sama dengan recorder:
         awal video tidak bisu/beku dan lagu tepat dari titik mulai */
      if (audioEl) audioEl.play().catch(function () {});
      if (state.liveVideo) {
        try { state.liveVideo.play().catch(function () {}); } catch (e) {}
      }
      startAnim();
      setTimeout(function () { if (rec.state !== 'inactive') rec.stop(); },
        state.durasi * 1000 + 120);
    });
  });

  syncJumlah(); /* centang jumlah poster + chip ✓ */
  setNembusStatus();
  draw(1200); /* pratinjau diam, ringan */
  /* Sprite kartu/judul/watermark/stiker di-render sekali: bila font
     Plus Jakarta Sans baru selesai dimuat sesudah gambar pertama,
     sprite itu terkunci font cadangan. Buang cache sprite-nya dan
     gambar ulang pratinjau begitu font siap. */
  if (document.fonts && document.fonts.ready && document.fonts.ready.then) {
    document.fonts.ready.then(function () {
      cardSpriteCache = {};
      judulSprite = null; judulSpriteKey = '';
      watermarkSprite = null;
      glyphSprites = {};
      requestDraw();
    }).catch(function () {});
  }
})();
