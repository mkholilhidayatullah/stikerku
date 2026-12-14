/* Poster Lagu — 5 kartu pemutar kaca melayang nembus 3D di foto asli:
   foto tetap utuh latarnya, semua kartu di belakang orangnya jadi
   tidak ada poster yang numpuk menutupi orangnya. Ekspor 9:16.
   Sampul/poster tiap lagu dicari otomatis dari katalog iTunes (gratis,
   tanpa kunci) atau diunggah sendiri. Semua render lokal di canvas. */
(function () {
  'use strict';
  var W = 1080, H = 1920;
  var canvas = document.getElementById('pl-canvas');
  var ctx = canvas.getContext('2d');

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
  var BG = {
    malam: ['#171638', '#050510'], ungu: ['#7C3AED', '#2E1065'],
    senja: ['#F97316', '#831843'], laut: ['#0EA5E9', '#082F49']
  };

  var state = {
    songs: DEFAULTS.map(function (d, i) {
      return { title: d.title, artist: d.artist, cover: null, coverUrl: '', preview: '', prog: .25 + i * .13 };
    }),
    bgImg: null, bgFile: null, cutImg: null, cutout: true, cutting: false,
    bgStyle: 'malam', cardStyle: 'kaca', layout: 0,
    dim: 0, blur: 0, glow: 45, zoom: 100, pan: 0, mirror: false, seed: 7,
    persp: 70, thick: 55, frost: 60, fx: 'asli', pendar: 15,
    kilau: true, stBurung: false, stHati: false, stBintang: false, gerak: 100, judul: '', format: 'png', durasi: 10, suara: true,
    tab: 'video', laguIdx: 0, mulai: 0, kualitas: 1080, fps: 30,
    liveVideo: null, liveUrl: '', exporting: false, selected: -1,
    cardAdj: [{r:0,d:1},{r:0,d:1},{r:0,d:1},{r:0,d:1},{r:0,d:1}]
  };

  function toast(type, msg) { if (window.StikerUI) window.StikerUI.toast(type, msg); }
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
  function sparkle(c, x, y, r, alpha) {
    c.save(); c.globalAlpha = alpha; c.fillStyle = '#FFF7CC';
    c.beginPath();
    c.moveTo(x, y - r); c.quadraticCurveTo(x, y, x + r, y);
    c.quadraticCurveTo(x, y, x, y + r); c.quadraticCurveTo(x, y, x - r, y);
    c.quadraticCurveTo(x, y, x, y - r); c.fill(); c.restore();
  }

  function drawCard(c, song, i, pos, t) {
    var cw = 330, ch = 452;
    var adj = state.cardAdj[i] || { r: 0, d: 1 };
    /* ukuran kartu proporsional dengan orangnya, tidak kegedean:
       skala dasar dikecilkan agar kartu mengelilingi kepala/bahu
       tanpa mendominasi foto */
    var depth = (pos.d || 1) * adj.d * .86;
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
    var cx = pos.x * W + cw / 2, cy = pos.y * H + ch / 2 + bob;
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
    /* tanda kartu terpilih (hanya pratinjau, tidak ikut ekspor) */
    if (i === state.selected && !state.exporting) {
      c.save();
      c.strokeStyle = '#FFC531'; c.lineWidth = 6; c.setLineDash([18, 12]);
      rr(c, -10, -10, cw + 20, ch + 20, 42); c.stroke();
      c.restore();
    }
    c.restore();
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

  function draw(t) {
    var c = ctx;
    c.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
    var g = c.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, BG[state.bgStyle][0]); g.addColorStop(1, BG[state.bgStyle][1]);
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    var person = state.cutout && state.cutImg;
    /* nembus 3D aktif bila ada foto asli + hasil potong latarnya */
    var nembus = person && state.bgImg;
    var rect = state.bgImg ? photoRect(state.bgImg) : null;
    /* saat ekspor video/foto bergerak: foto + orangnya ikut bergerak
       halus mengikuti poster (paralaks kamera), kartu bergerak lebih
       banyak. Foto asli & orangnya digeser SAMA PERSIS jadi tidak ada
       bayangan ganda. Pratinjau diam tidak bergerak. */
    if (rect && state.exporting) {
      /* objek/orangnya gerak dikit mengikuti poster: geser halus
         searah ayunan kartu + napas skala sangat kecil. Foto asli &
         orang terpotong tetap kotak sama persis (tanpa bayangan
         ganda), kartu bergerak lebih banyak jadi kedalamannya terasa. */
      var swayX = Math.sin(t / 1200) * 12 * state.gerak / 100;
      var swayY = Math.cos(t / 1500) * 9 * state.gerak / 100;
      var breathe = 1 + Math.sin(t / 1800) * .004 * state.gerak / 100;
      rect = { x: rect.x + swayX - rect.w * (breathe - 1) / 2,
               y: rect.y + swayY - rect.h * (breathe - 1) / 2,
               w: rect.w * breathe, h: rect.h * breathe };
    }
    /* 1) foto asli tetap utuh, latarnya TIDAK diganti gradasi */
    if (state.bgImg) {
      c.save();
      if (state.blur > 0) c.filter = 'blur(' + state.blur + 'px)';
      drawInRect(c, state.bgImg, rect);
      c.restore();
    }
    if (state.dim > 0) {
      c.fillStyle = 'rgba(5,5,18,' + state.dim / 100 + ')';
      c.fillRect(0, 0, W, H);
    }
    var FXC = { hangat: 'rgba(249,115,22,.20)', sejuk: 'rgba(56,189,248,.20)',
      neon: 'rgba(217,70,239,.22)', film: 'rgba(120,90,40,.26)' };
    if (FXC[state.fx]) { c.fillStyle = FXC[state.fx]; c.fillRect(0, 0, W, H); }
    if (state.pendar > 0) {
      var pg = c.createRadialGradient(W/2, H*.38, 60, W/2, H*.38, W*.85);
      pg.addColorStop(0, 'rgba(255,244,200,' + state.pendar / 220 + ')');
      pg.addColorStop(1, 'rgba(255,244,200,0)');
      c.fillStyle = pg; c.fillRect(0, 0, W, H);
    }
    var layout = LAYOUTS[state.layout];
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
      state.songs.forEach(function (song, i) {
        if (layout[i].belakang) drawCard(c, song, i, layoutPos(layout[i]), t);
      });
    }
    /* 3) orang terpotong menimpa posisi aslinya di foto (kotak sama
       persis), menutup kartu belakang yang ada di balik badannya */
    if (nembus) {
      /* tanpa bayangan: orangnya menimpa posisi aslinya di foto,
         bayangan siluet hanya jadi area buram gelap di kanan badan */
      drawInRect(c, state.cutImg, rect);
    } else if (person) {
      /* potongan ada tapi foto asli tidak ada (mis. foto dihapus):
         orangnya di tengah di atas gradasi seperti sebelumnya */
      var pimg = state.cutImg;
      var maxH = H * .66 * state.zoom / 100;
      var maxW = W * .80 * state.zoom / 100;
      var ps = Math.min(maxW / pimg.width, maxH / pimg.height);
      var pw2 = pimg.width * ps, ph2 = pimg.height * ps;
      var px2 = (W - pw2) / 2 + state.pan / 100 * W;
      var py2 = H * .975 - ph2;
      c.save();
      c.shadowColor = 'rgba(5,5,25,.55)';
      c.shadowBlur = 46;
      c.shadowOffsetY = 22;
      if (state.mirror) { c.translate(W, 0); c.scale(-1, 1); px2 = W - px2 - pw2; }
      c.drawImage(pimg, px2, py2, pw2, ph2);
      c.restore();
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
      c.save(); c.textAlign = 'center'; c.textBaseline = 'middle';
      for (var hIdx = 0; hIdx < 10; hIdx++) {
        var hx = ((hIdx * 211 + state.seed * 67) % (W - 120)) + 60;
        var hy = ((hIdx * 337 + state.seed * 29) % (H - 240)) + 120;
        c.font = (34 + (hIdx % 3) * 14) + 'px "Plus Jakarta Sans", sans-serif';
        c.globalAlpha = .55 + .45 * Math.abs(Math.sin(t / 800 + hIdx));
        if (state.stHati) { c.fillStyle = '#F9A8D4'; c.fillText('♥', hx, hy); }
        if (state.stBintang) { c.fillStyle = '#FDE68A'; c.fillText('★', hx + 46, hy + 54); }
      }
      c.restore(); c.textAlign = 'left'; c.textBaseline = 'alphabetic';
    }
    /* 4) kartu DEPAN: hanya bila TANPA nembus (belum ada potongan),
       semua kartu di depan foto tapi di tepi atas/samping jadi tidak
       menutupi tengah orangnya. Saat nembus aktif tidak ada kartu
       depan sama sekali. Urutan ini sama untuk pratinjau diam,
       ekspor gambar, video, dan foto bergerak — jadi versi videonya
       juga kartu melayang di belakang orangnya. */
    state.songs.forEach(function (song, i) {
      if (!nembus || !layout[i].belakang) drawCard(c, song, i, layoutPos(layout[i]), t);
    });
    if (state.judul) {
      c.fillStyle = '#FFFFFF'; c.font = '800 54px "Plus Jakarta Sans", sans-serif';
      c.textAlign = 'center'; c.shadowColor = 'rgba(0,0,0,.55)'; c.shadowBlur = 18;
      c.fillText(trunc(c, state.judul, W - 120), W / 2, 108);
      c.shadowBlur = 0; c.textAlign = 'left';
    }
    c.fillStyle = 'rgba(255,255,255,.85)';
    c.font = '700 26px "Plus Jakarta Sans", sans-serif';
    c.textAlign = 'left';
    c.shadowColor = 'rgba(0,0,0,.55)'; c.shadowBlur = 12;
    c.fillText('♪ stikerku.pages.dev', 36, H - 44);
    c.shadowBlur = 0; c.textAlign = 'left';
  }

  /* Ringan: pratinjau DIAM (gambar sekali, digambar ulang hanya saat
     ada perubahan). Animasi kartu/foto live baru jalan saat ekspor
     video/foto bergerak, lalu berhenti lagi. */
  var raf = null, drawQueued = false;
  function requestDraw() {
    if (state.exporting || drawQueued) return;
    drawQueued = true;
    requestAnimationFrame(function () { drawQueued = false; draw(1200); });
  }
  function loop(t) { draw(t || 0); raf = requestAnimationFrame(loop); }
  function startAnim() { if (!raf) raf = requestAnimationFrame(loop); }
  function stopAnim() {
    if (raf) { cancelAnimationFrame(raf); raf = null; }
    draw(1200);
  }

  /* ---------- daftar lagu + pencarian poster ---------- */
  var listEl = document.getElementById('pl-songs');
  function loadCover(song, url, btn) {
    var img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = function () {
      song.cover = img; song.coverUrl = url; requestDraw();
      if (btn) btn.innerHTML = '<img alt="" src="' + url + '">';
    };
    img.onerror = function () { song.cover = null; };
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
    songRows.push({ coverBtn: coverBtn, qIn: qIn, titleIn: titleIn, artistIn: artistIn });
    coverBtn.addEventListener('click', function () { fileIn.click(); });
    fileIn.addEventListener('change', function () {
      var f = fileIn.files[0]; if (!f) return;
      loadCover(song, URL.createObjectURL(f), coverBtn);
      toast('success', 'Poster lagu ' + (i + 1) + ' terpasang.');
    });
    titleIn.addEventListener('input', function () { song.title = titleIn.value; syncSongSelect(); requestDraw(); });
    artistIn.addEventListener('input', function () { song.artist = artistIn.value; syncSongSelect(); requestDraw(); });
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
              song.title = r.trackName; song.artist = r.artistName;
              titleIn.value = r.trackName; artistIn.value = r.artistName;
              song.preview = r.previewUrl || ''; if (art) loadCover(song, art, coverBtn); syncSongSelect(); requestDraw();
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
    /* poster bawaan langsung dicarikan */
    searchSong(song.artist + ' ' + song.title).then(function (results) {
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
    small.textContent = tracks.length + ' lagu terbaca — centang maks 5 untuk posternya.';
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
          toast('error', 'Posternya 5 lagu — lepas centang satu dulu ya.');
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
    b.addEventListener('click', function () { state.durasi = +b.dataset.durasi; syncChips('pl-durasi', 'durasi', b.dataset.durasi); });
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
  function cutBackground(fileOverride) {
    var srcFile = fileOverride || state.bgFile;
    if (!srcFile || state.cutting || state.cutImg) return;
    var prem = window.StikerApi && window.StikerApi.isPremiumLocal();
    if (!prem) {
      toast('info', 'Foto terpasang utuh. Efek nembus 3D (kartu di belakangmu, tidak menutupi orangnya) khusus Premium ⭐.');
      return;
    }
    if (srcFile.size > 10 * 1024 * 1024) {
      toast('error', 'Foto terlalu besar untuk dipotong (maks 10 MB). Foto penuh tetap terpasang.');
      return;
    }
    state.cutting = true;
    cutBtn.textContent = '✂️ Sedang memotong latar…';
    /* Persen + animasi loading infinity agar prosesnya kelihatan:
       overlay global (maskot + loader infinity + persen + bar).
       Tahap terukur: kirim foto 10%, server menjawab 80%, hasil
       diterima 95%, 100% hanya saat potongan benar terpasang.
       Di antaranya persen estimasi halus naik sendiri (mentok 92%). */
    var UI = window.StikerUI;
    if (UI && UI.showLoading) {
      UI.showLoading('✂️ Memotong latar belakang…');
      if (UI.setLoadingProgress) UI.setLoadingProgress(10);
    }
    function cutDone() {
      state.cutting = false;
      cutBtn.textContent = '✂️ Nembus 3D · potong latar ⭐';
      if (UI && UI.hideLoading) UI.hideLoading();
    }
    var form = new FormData();
    form.append('media', srcFile, srcFile.name || 'foto.jpg');
    try {
      var code = window.localStorage.getItem('stikerku_premium_code') || '';
      if (code) form.append('premiumCode', code);
    } catch (e) {}
    if (window.StikerApi && window.StikerApi.premiumFields) {
      var pf = window.StikerApi.premiumFields();
      if (pf.premiumToken) form.append('premiumToken', pf.premiumToken);
    }
    fetch('https://stikerku.pages.dev/api/removebg', { method: 'POST', body: form })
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
        if (UI && UI.setLoadingProgress) UI.setLoadingProgress(95);
        var img = new Image();
        img.onload = function () {
          state.cutImg = img; requestDraw();
          cutDone();
          toast('success', '✂️ Efek nembus 3D aktif! Foto aslimu tetap utuh, kartu lagu ada di belakangmu, tidak menutupi orangnya.');
        };
        img.onerror = function () {
          cutDone();
          toast('error', 'Hasil potongan tidak bisa dibaca. Foto penuh tetap terpasang.');
        };
        img.src = URL.createObjectURL(blob);
      })
      .catch(function (e) {
        cutDone();
        toast('error', e.message || 'Gagal memotong latar. Foto penuh tetap terpasang.');
      });
  }
  bgFile.addEventListener('change', function () {
    var f = bgFile.files[0]; if (!f) return;
    state.bgFile = f;
    state.cutImg = null;
    clearLive();
    var img = new Image();
    img.onload = function () {
      state.bgImg = img;
      requestDraw();
      if (state.cutout) cutBackground();
      else toast('success', 'Foto latar terpasang.');
    };
    img.src = URL.createObjectURL(f);
  });
  document.getElementById('pl-bg-clear').addEventListener('click', function () {
    state.bgImg = null; state.bgFile = null; state.cutImg = null; bgFile.value = ''; clearLive(); requestDraw();
  });
  cutBtn.addEventListener('click', function () {
    state.cutout = !state.cutout;
    cutBtn.classList.toggle('active', state.cutout); requestDraw();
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
  canvas.addEventListener('click', function (e) {
    var box = canvas.getBoundingClientRect && canvas.getBoundingClientRect();
    if (!box || !box.width || e.clientX == null) return;
    var px = (e.clientX - box.left) / box.width * W;
    var py = (e.clientY - box.top) / box.height * H;
    var layout = LAYOUTS[state.layout];
    for (var i = layout.length - 1; i >= 0; i--) {
      var pos = layout[i], adj = state.cardAdj[i];
      var drawn = state._cardCenters && state._cardCenters[i];
      var cx = drawn ? drawn.x : pos.x * W + 165;
      var cy = drawn ? drawn.y : pos.y * H + 226;
      if (Math.abs(px - cx) <= 175 * pos.d * adj.d &&
          Math.abs(py - cy) <= 236 * pos.d * adj.d) { selectCard(i); return; }
    }
  });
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
    adjSelected(function (a) { a.r = 0; a.d = 1; });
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
    if (state.selected >= 0) selectCard(state.selected);
    syncSongSelect(); requestDraw();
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
    state.bgFile = null; state.cutImg = null; bgFile.value = '';
    var v = document.createElement('video');
    v.muted = true; v.loop = true; v.playsInline = true; v.preload = 'auto';
    state.liveUrl = URL.createObjectURL(f);
    v.src = state.liveUrl;
    state.liveVideo = v;
    var shown = false;
    function showFrame() {
      if (shown) return; shown = true;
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
    v.addEventListener('loadeddata', function () {
      try { v.currentTime = Math.min(0.1, (v.duration || 1) / 2); } catch (e) { showFrame(); }
    });
    v.addEventListener('seeked', showFrame);
    setTimeout(showFrame, 2500);
  });

  /* ---------- panel Bagikan (tab Video / Foto bergerak / Gambar) ---------- */
  var laguSelect = document.getElementById('pl-lagu-select');
  function syncSongSelect() {
    if (!laguSelect) return;
    var cur = laguSelect.value;
    laguSelect.innerHTML = '';
    state.songs.forEach(function (song, i) {
      var o = document.createElement('option');
      o.value = i;
      o.textContent = (i + 1) + '. ' + (song.title || 'Judul lagu') + ' — ' + (song.artist || 'Penyanyi');
      laguSelect.appendChild(o);
    });
    laguSelect.value = cur !== '' && +cur < state.songs.length ? cur : state.laguIdx;
    state.laguIdx = +laguSelect.value || 0;
  }
  laguSelect.addEventListener('change', function () { state.laguIdx = +laguSelect.value || 0; });
  var mulaiIn = document.getElementById('pl-mulai');
  var mulaiOut = document.getElementById('pl-mulai-out');
  mulaiIn.addEventListener('input', function () {
    state.mulai = +mulaiIn.value;
    mulaiOut.textContent = state.mulai + ' dtk';
  });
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
  document.querySelectorAll('#pl-tabs .pl-chip').forEach(function (b) {
    b.addEventListener('click', function () {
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
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
  }
  document.getElementById('pl-download-png').addEventListener('click', function () {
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
    if (!canvas.captureStream || typeof MediaRecorder === 'undefined') {
      toast('error', 'Browser ini belum mendukung rekam video. Unduh gambar saja ya.');
      return;
    }
    var mime = ['video/mp4', 'video/webm;codecs=vp9', 'video/webm'].filter(function (m) {
      return MediaRecorder.isTypeSupported(m);
    })[0];
    /* kualitas: 720p = 720×1280, 1080p = 1080×1920 */
    var outW = state.kualitas === 720 ? 720 : 1080;
    canvas.width = outW; canvas.height = outW * 16 / 9;
    draw(0);
    var stream = canvas.captureStream(state.fps);
    var audioEl = null, ac = null;
    var song = state.songs[state.laguIdx] || state.songs[0];
    if (state.suara && song && song.preview) {
      try {
        var AC = window.AudioContext || window.webkitAudioContext;
        ac = new AC();
        audioEl = new Audio(song.preview);
        audioEl.crossOrigin = 'anonymous';
        var src = ac.createMediaElementSource(audioEl);
        var dest = ac.createMediaStreamDestination();
        src.connect(dest);
        dest.stream.getAudioTracks().forEach(function (tr) { stream.addTrack(tr); });
        var mulai = Math.min(state.mulai, Math.max(0, 29 - state.durasi));
        audioEl.addEventListener('loadedmetadata', function () {
          try { audioEl.currentTime = mulai; } catch (e) {}
          audioEl.play().catch(function () {});
        });
        audioEl.load();
      } catch (e) { audioEl = null; }
    } else if (state.suara) {
      toast('info', 'Lagu terpilih belum ada cuplikan suaranya — video dibuat tanpa suara.');
    }
    var rec = new MediaRecorder(stream,
      mime ? { mimeType: mime, videoBitsPerSecond: state.kualitas === 720 ? 4500000 : 8000000 } : undefined);
    var chunks = [];
    rec.ondataavailable = function (e) { if (e.data.size) chunks.push(e.data); };
    rec.onstop = function () {
      var ext = mime && mime.indexOf('mp4') >= 0 ? 'mp4' : 'webm';
      if (audioEl) audioEl.pause();
      if (ac) { try { ac.close(); } catch (e) {} }
      if (state.liveVideo) { try { state.liveVideo.pause(); } catch (e) {} }
      state.exporting = false;
      stopAnim();
      canvas.width = W; canvas.height = H;
      draw(1200);
      buatBtn.disabled = false;
      download(new Blob(chunks, { type: mime || 'video/webm' }),
        (bergerak ? 'foto-bergerak' : 'poster-lagu') + '-stikerku.' + ext);
      toast('success', (bergerak ? 'Foto bergerak' : 'Video poster') + ' terunduh!');
    };
    /* animasi baru jalan di sini: kartu melayang + foto live diputar */
    state.exporting = true;
    buatBtn.disabled = true;
    toast('success', 'Membuat ' + (bergerak ? 'foto bergerak' : 'video') + ' ' + state.durasi +
      ' dtk · ' + state.kualitas + 'p · ' + state.fps + ' FPS…');
    if (state.liveVideo && !(state.cutout && state.cutImg)) {
      try { state.liveVideo.currentTime = 0; state.liveVideo.play().catch(function () {}); } catch (e) {}
    }
    startAnim();
    rec.start();
    setTimeout(function () { rec.stop(); }, state.durasi * 1000);
  });

  draw(1200); /* pratinjau diam, ringan */
})();
