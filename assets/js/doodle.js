/* ============================================================================
 * STIKERKU.ID — doodle.js
 * Doodle Pop 3D: foto + stiker doodle 3D + teks 3D, 100% client-side.
 * Foto TIDAK diunggah ke server — semua digambar vektor di canvas browser.
 * 16 preset stiker + 10 preset teks; sebagian ⭐ Premium.
 * ========================================================================== */
(function () {
  'use strict';

  var S = 1024; // kanvas kerja; ekspor WebP diturunkan ke 512x512
  var premium = !!(window.StikerPremium && window.StikerPremium.isPremium());
  document.addEventListener('stikerku:premium-changed', function () {
    var now = !!(window.StikerPremium && window.StikerPremium.isPremium());
    if (now === premium) return;
    // Reload HANYA bila belum ada pekerjaan (foto/teks). Bila sudah
    // ada, terapkan status baru tanpa reload agar karya tidak hilang.
    var hasWork = (typeof state !== 'undefined' && state &&
        (state.img || (state.text && state.text.trim()))) ||
      (typeof geminiState !== 'undefined' && geminiState &&
        geminiState.text && geminiState.text.trim());
    if (!hasWork) { window.location.reload(); return; }
    premium = now;
    if (!premium) {
      // Preset Premium yang sedang dipakai jatuh ke preset gratis,
      // supaya hasil unduhan tidak lagi memakai fitur Premium.
      if (state.sticker.prem) state.sticker = STICKER_PRESETS[5];
      if (state.textStyle.prem) state.textStyle = TEXT_PRESETS[7];
    }
    refreshPresetGrids();
    if (typeof initGeminiMode === 'function') initGeminiMode();
    draw();
    if (window.StikerUI) window.StikerUI.toast('info', premium
      ? '⭐ Premium aktif — semua preset terbuka, karyamu tetap utuh.'
      : 'Premium berakhir — preset Premium terkunci lagi, karyamu tetap utuh.');
  });

  /* ---------- Katalog preset ---------- */
  // kind: palet + jenis elemen + perlakuan gaya (fx)
  var STICKER_PRESETS = [
    { id: 'chrome',    name: 'Chrome',         icon: '🪩', prem: true,  fx: 'chrome',  els: ['sparkle', 'star', 'heart', 'bubble'], colors: ['#dfe6f2', '#aebdd6', '#ffffff'] },
    { id: 'holo',      name: 'Holografik',     icon: '🌈', prem: true,  fx: 'holo',    els: ['sparkle', 'star', 'heart', 'flower'], colors: ['#ffb3e2', '#a5f3fc', '#c4b5fd', '#fde68a'] },
    { id: 'splash',    name: 'Splash Chrome',  icon: '💦', prem: true,  fx: 'chrome',  els: ['splash', 'bubble', 'sparkle'], colors: ['#e8eefc', '#b9c8e8', '#ffffff'] },
    { id: 'balon',     name: 'Balon',          icon: '🎈', prem: false, fx: 'gloss',   els: ['balloon', 'heart', 'star', 'confetti'], colors: ['#ff5d8f', '#ffb703', '#4cc9f0', '#80ed99'] },
    { id: 'sketch',    name: 'Doodle Sketch',  icon: '✏️', prem: false, fx: 'sketch',  els: ['sparkle', 'heart', 'squiggle', 'star'], colors: ['#2b2b3a'] },
    { id: 'pastel',    name: 'Doodle Pastel',  icon: '🍬', prem: false, fx: 'flat',    els: ['flower', 'heart', 'sparkle', 'rainbow'], colors: ['#ffc8dd', '#bde0fe', '#caffbf', '#fdffb6', '#ffc6ff'] },
    { id: 'putih',     name: 'Doodle Putih',   icon: '🤍', prem: false, fx: 'white',   els: ['sparkle', 'heart', 'star', 'squiggle'], colors: ['#ffffff'] },
    { id: 'pink',      name: 'Doodle Pink',    icon: '🌸', prem: true,  fx: 'flat',    els: ['heart', 'flower', 'bow', 'sparkle'], colors: ['#ff8fab', '#ffb3c6', '#ff5d8f', '#ffe5ec'] },
    { id: 'kawaii',    name: 'Kawaii',         icon: '🧸', prem: false, fx: 'kawaii',  els: ['smiley', 'heart', 'flower', 'star'], colors: ['#ffd6a5', '#ffadad', '#caffbf', '#9bf6ff'] },
    { id: 'pixel',     name: 'Pixel Retro',    icon: '👾', prem: true,  fx: 'pixel',   els: ['pixelheart', 'pixelstar', 'sparkle'], colors: ['#ff2e88', '#ffd319', '#21e6c1', '#7c3aed'] },
    { id: 'y2k',       name: 'Y2K',            icon: '🦋', prem: true,  fx: 'holo',    els: ['butterfly', 'sparkle', 'heart', 'star'], colors: ['#f0abfc', '#93c5fd', '#fda4af', '#a7f3d0'] },
    { id: 'crayon',    name: 'Doodle Crayon',  icon: '🖍️', prem: true,  fx: 'crayon',  els: ['rainbow', 'star', 'heart', 'squiggle', 'flower'], colors: ['#ef476f', '#ffd166', '#06d6a0', '#118ab2'] },
    { id: 'ribbon',    name: 'Ribbon 3D',      icon: '🎀', prem: true,  fx: 'gloss',   els: ['bow', 'heart', 'sparkle'], colors: ['#ff5d8f', '#ff8fab', '#c9184a'] },
    { id: 'sabun',     name: 'Gelembung Sabun',icon: '🫧', prem: true,  fx: 'bubble',  els: ['bubble', 'sparkle'], colors: ['#bae6fd', '#fbcfe8', '#bbf7d0'] },
    { id: 'jelly',     name: 'Jelly',          icon: '🍮', prem: true,  fx: 'jelly',   els: ['heart', 'star', 'flower', 'smiley'], colors: ['#ff70a6', '#ffd670', '#70d6ff', '#e9ff70'] },
    { id: 'stiker',    name: 'Stiker Klasik',  icon: '🏷️', prem: false, fx: 'sticker', els: ['smiley', 'bolt', 'heart', 'star', 'crown'], colors: ['#ffd319', '#ff5964', '#35a7ff', '#6bf178'] }
  ];
  var TEXT_PRESETS = [
    { id: 't-chrome',  name: 'Chrome',      icon: '🪩', prem: true },
    { id: 't-balon',   name: 'Balon',       icon: '🎈', prem: false },
    { id: 't-gelembung', name: 'Gelembung', icon: '🫧', prem: true },
    { id: 't-jelly',   name: 'Jelly',       icon: '🍮', prem: true },
    { id: 't-grafiti', name: 'Grafiti',     icon: '🎨', prem: true },
    { id: 't-zine',    name: 'Zine Cutout', icon: '📰', prem: true },
    { id: 't-ransom',  name: 'Ransom Note', icon: '✂️', prem: true },
    { id: 't-outline', name: 'Outline',     icon: '🔠', prem: false },
    { id: 't-doodle',  name: 'Doodle',      icon: '✏️', prem: false },
    { id: 't-kawaii',  name: 'Kawaii',      icon: '🧸', prem: false }
  ];

  /* ---------- State ---------- */
  var canvas = document.getElementById('dd-canvas');
  var ctx = canvas.getContext('2d');
  var state = {
    img: null,
    sticker: STICKER_PRESETS[5], // Doodle Pastel (gratis)
    textStyle: TEXT_PRESETS[7],  // Outline (gratis)
    text: '',
    density: 14,
    seed: 7,
    textX: S / 2, textY: S - 150,
    elsX: 0, elsY: 0
  };

  /* ---------- RNG deterministik (tata letak stabil saat redraw) ---------- */
  function rng(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ---------- Bentuk elemen (path di sekitar 0,0, radius r) ---------- */
  function pathSparkle(c, r) {
    c.beginPath();
    for (var i = 0; i < 8; i++) {
      var ang = (Math.PI / 4) * i - Math.PI / 2;
      var rad = i % 2 === 0 ? r : r * 0.32;
      var x = Math.cos(ang) * rad, y = Math.sin(ang) * rad;
      if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
    }
    c.closePath();
  }
  function pathStar(c, r) {
    c.beginPath();
    for (var i = 0; i < 10; i++) {
      var ang = (Math.PI / 5) * i - Math.PI / 2;
      var rad = i % 2 === 0 ? r : r * 0.48;
      var x = Math.cos(ang) * rad, y = Math.sin(ang) * rad;
      if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
    }
    c.closePath();
  }
  function pathHeart(c, r) {
    c.beginPath();
    c.moveTo(0, r * 0.85);
    c.bezierCurveTo(-r * 1.25, r * 0.05, -r * 0.72, -r * 0.95, 0, -r * 0.38);
    c.bezierCurveTo(r * 0.72, -r * 0.95, r * 1.25, r * 0.05, 0, r * 0.85);
    c.closePath();
  }
  function pathFlower(c, r) {
    c.beginPath();
    for (var i = 0; i < 6; i++) {
      var ang = (Math.PI / 3) * i;
      var x = Math.cos(ang) * r * 0.62, y = Math.sin(ang) * r * 0.62;
      c.moveTo(x + r * 0.48, y);
      c.arc(x, y, r * 0.48, 0, Math.PI * 2);
    }
  }
  function pathSplash(c, r, rand) {
    c.beginPath();
    var n = 9;
    for (var i = 0; i <= n; i++) {
      var ang = (Math.PI * 2 / n) * i;
      var rad = r * (0.55 + rand() * 0.75);
      var x = Math.cos(ang) * rad, y = Math.sin(ang) * rad;
      if (i === 0) c.moveTo(x, y);
      else {
        var pa = (Math.PI * 2 / n) * (i - 0.5);
        c.quadraticCurveTo(Math.cos(pa) * r * 0.5, Math.sin(pa) * r * 0.5, x, y);
      }
    }
    c.closePath();
  }
  function pathBolt(c, r) {
    c.beginPath();
    c.moveTo(r * 0.25, -r); c.lineTo(-r * 0.55, r * 0.15); c.lineTo(-r * 0.02, r * 0.15);
    c.lineTo(-r * 0.25, r); c.lineTo(r * 0.55, -r * 0.15); c.lineTo(r * 0.02, -r * 0.15);
    c.closePath();
  }
  function pathCrown(c, r) {
    c.beginPath();
    c.moveTo(-r, r * 0.6); c.lineTo(-r, -r * 0.35); c.lineTo(-r * 0.45, r * 0.05);
    c.lineTo(0, -r * 0.75); c.lineTo(r * 0.45, r * 0.05); c.lineTo(r, -r * 0.35);
    c.lineTo(r, r * 0.6); c.closePath();
  }
  function drawBow(c, r, fill) {
    [-1, 1].forEach(function (d) {
      c.beginPath();
      c.moveTo(0, 0);
      c.bezierCurveTo(d * r * 0.4, -r * 0.75, d * r * 1.15, -r * 0.55, d * r * 1.05, 0);
      c.bezierCurveTo(d * r * 1.15, r * 0.55, d * r * 0.4, r * 0.75, 0, 0);
      c.closePath(); c.fillStyle = fill; c.fill();
    });
    c.beginPath(); c.arc(0, 0, r * 0.34, 0, Math.PI * 2); c.fillStyle = fill; c.fill();
  }
  function drawPixel(c, r, kind, fill) {
    var map = kind === 'pixelheart'
      ? ['.XX.XX.', 'XXXXXXX', 'XXXXXXX', '.XXXXX.', '..XXX..', '...X...']
      : ['...X...', '..XXX..', 'XXXXXXX', '.XXXXX.', '..X.X..', '.X...X.'];
    var cell = (r * 2) / 7;
    c.fillStyle = fill;
    map.forEach(function (row, y) {
      row.split('').forEach(function (ch, x) {
        if (ch === 'X') c.fillRect(-r + x * cell, -r + y * cell, cell + 1, cell + 1);
      });
    });
  }

  function gradientFor(c, fx, r, color) {
    var g;
    if (fx === 'chrome') {
      g = c.createLinearGradient(0, -r, 0, r);
      g.addColorStop(0, '#ffffff'); g.addColorStop(0.35, '#c7d2e8');
      g.addColorStop(0.52, '#7e93b8'); g.addColorStop(0.68, '#eef3ff');
      g.addColorStop(1, '#93a7c9');
      return g;
    }
    if (fx === 'holo') {
      g = c.createLinearGradient(-r, -r, r, r);
      g.addColorStop(0, '#ffb3e2'); g.addColorStop(0.33, '#a5f3fc');
      g.addColorStop(0.66, '#c4b5fd'); g.addColorStop(1, '#fde68a');
      return g;
    }
    if (fx === 'jelly' || fx === 'gloss' || fx === 'bubble') {
      g = c.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.1, 0, 0, r * 1.25);
      g.addColorStop(0, '#ffffff'); g.addColorStop(0.35, color); g.addColorStop(1, color);
      return g;
    }
    return color;
  }

  function drawElement(c, type, r, preset, color, rand) {
    var fx = preset.fx;
    c.save();
    c.lineJoin = 'round'; c.lineCap = 'round';
    if (fx === 'sticker' || fx === 'kawaii') {
      c.shadowColor = 'rgba(23,22,56,.28)'; c.shadowBlur = r * 0.16; c.shadowOffsetY = r * 0.08;
    }
    var fill = gradientFor(c, fx, r, color);

    if (type === 'bubble') {
      c.beginPath(); c.arc(0, 0, r, 0, Math.PI * 2);
      var bg = c.createRadialGradient(-r * 0.4, -r * 0.45, r * 0.1, 0, 0, r);
      bg.addColorStop(0, 'rgba(255,255,255,.85)');
      bg.addColorStop(0.45, 'rgba(186,230,253,.18)');
      bg.addColorStop(1, 'rgba(251,207,232,.35)');
      c.fillStyle = bg; c.fill();
      c.strokeStyle = 'rgba(255,255,255,.9)'; c.lineWidth = Math.max(2, r * 0.07); c.stroke();
      c.beginPath(); c.arc(-r * 0.38, -r * 0.42, r * 0.2, 0, Math.PI * 2);
      c.fillStyle = 'rgba(255,255,255,.95)'; c.fill();
      c.restore(); return;
    }
    if (type === 'balloon') {
      c.beginPath(); c.ellipse(0, -r * 0.15, r * 0.78, r * 0.95, 0, 0, Math.PI * 2);
      c.fillStyle = fill; c.fill();
      c.beginPath(); c.moveTo(-r * 0.14, r * 0.82); c.lineTo(r * 0.14, r * 0.82); c.lineTo(0, r * 1.05);
      c.closePath(); c.fillStyle = color; c.fill();
      c.beginPath(); c.moveTo(0, r * 1.05);
      c.bezierCurveTo(-r * 0.3, r * 1.35, r * 0.3, r * 1.55, 0, r * 1.9);
      c.strokeStyle = 'rgba(43,43,58,.65)'; c.lineWidth = Math.max(2, r * 0.05); c.stroke();
      gloss(c, r); c.restore(); return;
    }
    if (type === 'bow') { drawBow(c, r, fill); gloss(c, r); c.restore(); return; }
    if (type === 'pixelheart' || type === 'pixelstar') { drawPixel(c, r, type, color); c.restore(); return; }
    if (type === 'rainbow') {
      var cols = ['#ef476f', '#ffd166', '#06d6a0', '#118ab2'];
      cols.forEach(function (col, i) {
        c.beginPath(); c.arc(0, r * 0.55, r * (1 - i * 0.22), Math.PI, 0);
        c.strokeStyle = fx === 'crayon' ? col : color; c.lineWidth = r * 0.2; c.stroke();
      });
      c.restore(); return;
    }
    if (type === 'squiggle') {
      c.beginPath();
      for (var x = -r; x <= r; x += 4) {
        var y = Math.sin((x / r) * Math.PI * 2.2) * r * 0.32;
        if (x === -r) c.moveTo(x, y); else c.lineTo(x, y);
      }
      c.strokeStyle = fx === 'white' ? '#fff' : color;
      c.lineWidth = Math.max(3, r * 0.14); c.stroke();
      c.restore(); return;
    }
    if (type === 'confetti') {
      c.fillStyle = color;
      c.fillRect(-r * 0.5, -r * 0.16, r, r * 0.32);
      c.restore(); return;
    }
    if (type === 'butterfly') {
      [-1, 1].forEach(function (d) {
        c.beginPath();
        c.ellipse(d * r * 0.55, -r * 0.3, r * 0.55, r * 0.38, d * -0.6, 0, Math.PI * 2);
        c.ellipse(d * r * 0.5, r * 0.38, r * 0.45, r * 0.32, d * 0.6, 0, Math.PI * 2);
        c.fillStyle = fill; c.fill();
      });
      c.beginPath(); c.ellipse(0, 0, r * 0.13, r * 0.62, 0, 0, Math.PI * 2);
      c.fillStyle = '#2b2b3a'; c.fill();
      c.restore(); return;
    }

    // Bentuk berbasis path umum
    if (type === 'sparkle') pathSparkle(c, r);
    else if (type === 'star') pathStar(c, r);
    else if (type === 'heart') pathHeart(c, r);
    else if (type === 'flower') pathFlower(c, r);
    else if (type === 'splash') pathSplash(c, r, rand);
    else if (type === 'bolt') pathBolt(c, r);
    else if (type === 'crown') pathCrown(c, r);
    else if (type === 'smiley') { c.beginPath(); c.arc(0, 0, r, 0, Math.PI * 2); }
    else pathSparkle(c, r);

    if (fx === 'sketch') {
      c.strokeStyle = '#2b2b3a'; c.lineWidth = Math.max(3, r * 0.09);
      c.stroke();
      c.save(); c.translate(2.5, 2); c.globalAlpha = 0.35; c.stroke(); c.restore();
    } else if (fx === 'crayon') {
      for (var k = 0; k < 3; k++) {
        c.save(); c.translate((rand() - 0.5) * 5, (rand() - 0.5) * 5);
        c.globalAlpha = 0.55; c.fillStyle = color; c.fill(); c.restore();
      }
    } else {
      if (fx === 'sticker' || fx === 'kawaii') {
        c.strokeStyle = '#ffffff'; c.lineWidth = Math.max(6, r * 0.24); c.stroke();
      }
      c.fillStyle = fill; c.fill();
      if (fx === 'white') { c.strokeStyle = 'rgba(23,22,56,.18)'; c.lineWidth = 2; c.stroke(); }
    }

    if (type === 'flower') {
      c.beginPath(); c.arc(0, 0, r * 0.34, 0, Math.PI * 2);
      c.fillStyle = fx === 'sketch' ? '#fff' : '#ffd166'; c.fill();
    }
    if (type === 'smiley') {
      c.fillStyle = '#2b2b3a';
      [-0.34, 0.34].forEach(function (d) {
        c.beginPath(); c.arc(d * r, -r * 0.18, r * 0.1, 0, Math.PI * 2); c.fill();
      });
      c.beginPath(); c.arc(0, r * 0.08, r * 0.48, 0.15 * Math.PI, 0.85 * Math.PI);
      c.strokeStyle = '#2b2b3a'; c.lineWidth = Math.max(3, r * 0.09); c.stroke();
      if (fx === 'kawaii') {
        c.fillStyle = 'rgba(255,93,143,.55)';
        [-0.58, 0.58].forEach(function (d) {
          c.beginPath(); c.arc(d * r, r * 0.22, r * 0.17, 0, Math.PI * 2); c.fill();
        });
      }
    }
    if (fx === 'jelly' || fx === 'gloss' || fx === 'chrome' || fx === 'holo') gloss(c, r);
    c.restore();
  }
  function gloss(c, r) {
    c.save();
    c.beginPath(); c.ellipse(-r * 0.34, -r * 0.44, r * 0.3, r * 0.16, -0.6, 0, Math.PI * 2);
    c.fillStyle = 'rgba(255,255,255,.75)'; c.fill();
    c.restore();
  }

  /* ---------- Teks 3D ---------- */
  function fitFont(text, maxW, start) {
    var size = start;
    while (size > 26) {
      ctx.font = '800 ' + size + 'px "Plus Jakarta Sans", sans-serif';
      if (ctx.measureText(text).width <= maxW) break;
      size -= 6;
    }
    return size;
  }
  function drawText() {
    var text = state.text.trim();
    if (!text) return;
    var style = state.textStyle.id;
    var size = fitFont(text, S * 0.86, 132);
    ctx.save();
    ctx.translate(state.textX, state.textY);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    ctx.font = '800 ' + size + 'px "Plus Jakarta Sans", sans-serif';

    if (style === 't-ransom' || style === 't-zine') {
      var rand = rng(42);
      var widths = text.split('').map(function (ch) { return ctx.measureText(ch).width; });
      var total = widths.reduce(function (a, b) { return a + b; }, 0) + text.length * size * 0.1;
      var scale = Math.min(1, (S * 0.9) / total);
      ctx.scale(scale, scale);
      var x = -total / 2;
      var papers = style === 't-ransom'
        ? ['#ffffff', '#fde68a', '#fecdd3', '#bfdbfe', '#bbf7d0']
        : ['#ffffff', '#111111', '#ffffff', '#ef476f'];
      text.split('').forEach(function (ch, i) {
        var w = widths[i] + size * 0.1;
        if (ch !== ' ') {
          ctx.save();
          ctx.translate(x + w / 2, (rand() - 0.5) * size * 0.14);
          ctx.rotate((rand() - 0.5) * 0.16);
          ctx.fillStyle = papers[i % papers.length];
          ctx.fillRect(-w / 2, -size * 0.62, w, size * 1.24);
          ctx.fillStyle = (style === 't-zine' && i % papers.length === 1) ? '#ffffff' : '#16162e';
          ctx.fillText(ch, 0, size * 0.04);
          ctx.restore();
        }
        x += w;
      });
      ctx.restore(); return;
    }

    function layers(depth, colorAt) {
      for (var i = depth; i >= 1; i--) {
        ctx.fillStyle = colorAt(i);
        ctx.fillText(text, 0, i * size * 0.045);
      }
    }
    if (style === 't-chrome') {
      layers(7, function () { return '#5b6b8c'; });
      ctx.strokeStyle = '#2b3550'; ctx.lineWidth = size * 0.1; ctx.strokeText(text, 0, 0);
      var g = ctx.createLinearGradient(0, -size * 0.6, 0, size * 0.6);
      g.addColorStop(0, '#ffffff'); g.addColorStop(0.38, '#c7d2e8');
      g.addColorStop(0.55, '#7e93b8'); g.addColorStop(0.72, '#eef3ff'); g.addColorStop(1, '#93a7c9');
      ctx.fillStyle = g; ctx.fillText(text, 0, 0);
    } else if (style === 't-balon') {
      layers(6, function () { return '#c9184a'; });
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = size * 0.22; ctx.strokeText(text, 0, 0);
      ctx.fillStyle = '#ff5d8f'; ctx.fillText(text, 0, 0);
      ctx.save(); ctx.globalAlpha = 0.5; ctx.fillStyle = '#fff';
      ctx.fillText(text, -size * 0.02, -size * 0.06); ctx.restore();
    } else if (style === 't-gelembung') {
      ctx.strokeStyle = 'rgba(255,255,255,.95)'; ctx.lineWidth = size * 0.16; ctx.strokeText(text, 0, 0);
      var bg = ctx.createLinearGradient(0, -size * 0.6, 0, size * 0.6);
      bg.addColorStop(0, '#e0f2fe'); bg.addColorStop(0.5, '#7dd3fc'); bg.addColorStop(1, '#f9a8d4');
      ctx.fillStyle = bg; ctx.fillText(text, 0, 0);
    } else if (style === 't-jelly') {
      layers(6, function () { return '#d6336c'; });
      var jg = ctx.createLinearGradient(0, -size * 0.6, 0, size * 0.6);
      jg.addColorStop(0, '#ffd6e7'); jg.addColorStop(0.45, '#ff70a6'); jg.addColorStop(1, '#ff2e88');
      ctx.fillStyle = jg; ctx.fillText(text, 0, 0);
      ctx.save(); ctx.globalAlpha = 0.55; ctx.fillStyle = '#fff';
      ctx.fillText(text, 0, -size * 0.07); ctx.restore();
    } else if (style === 't-grafiti') {
      ctx.save(); ctx.rotate(-0.035);
      layers(8, function () { return '#16162e'; });
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = size * 0.2; ctx.strokeText(text, 0, 0);
      var gg = ctx.createLinearGradient(-S / 3, 0, S / 3, 0);
      gg.addColorStop(0, '#ffd319'); gg.addColorStop(0.5, '#ff5964'); gg.addColorStop(1, '#7c3aed');
      ctx.fillStyle = gg; ctx.fillText(text, 0, 0);
      ctx.restore();
    } else if (style === 't-outline') {
      ctx.strokeStyle = '#16162e'; ctx.lineWidth = size * 0.16; ctx.strokeText(text, 0, 0);
      ctx.fillStyle = '#ffffff'; ctx.fillText(text, 0, 0);
    } else if (style === 't-doodle') {
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = size * 0.24; ctx.strokeText(text, 0, 0);
      ctx.strokeStyle = '#2b2b3a'; ctx.lineWidth = size * 0.07; ctx.strokeText(text, 0, 0);
      ctx.fillStyle = '#2b2b3a'; ctx.fillText(text, 0, 0);
      // coretan garis bawah
      var w = ctx.measureText(text).width;
      ctx.beginPath();
      for (var x = -w / 2; x <= w / 2; x += 6) {
        var y = size * 0.62 + Math.sin(x / 26) * 5;
        if (x === -w / 2) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = '#ff5d8f'; ctx.lineWidth = Math.max(4, size * 0.07); ctx.stroke();
    } else if (style === 't-kawaii') {
      layers(5, function () { return '#ff8fab'; });
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = size * 0.24; ctx.strokeText(text, 0, 0);
      ctx.fillStyle = '#ff5d8f'; ctx.fillText(text, 0, 0);
      var tw = ctx.measureText(text).width;
      ctx.save(); ctx.translate(tw / 2 + size * 0.32, -size * 0.42);
      drawElement(ctx, 'heart', size * 0.3, { fx: 'kawaii' }, '#ff5d8f', rng(3));
      ctx.restore();
    }
    ctx.restore();
  }

  /* ---------- Render utama ---------- */
  function draw() {
    ctx.clearRect(0, 0, S, S);
    if (state.img) {
      var img = state.img;
      var s = Math.max(S / img.width, S / img.height);
      ctx.drawImage(img, (S - img.width * s) / 2, (S - img.height * s) / 2, img.width * s, img.height * s);
    } else {
      var g = ctx.createLinearGradient(0, 0, S, S);
      g.addColorStop(0, '#EFE9FF'); g.addColorStop(1, '#FFE9F3');
      ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);
      ctx.fillStyle = '#7C3AED';
      ctx.font = '800 44px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('Pilih foto dulu ya 📷', S / 2, S / 2 - 30);
      ctx.font = '600 30px "Plus Jakarta Sans", sans-serif';
      ctx.fillStyle = '#5B21B6';
      ctx.fillText('Fotonya tidak berubah, cuma ditambah doodle', S / 2, S / 2 + 30);
    }

    // Elemen doodle tersebar di tepi (hindari tengah wajah sebisa mungkin)
    var preset = state.sticker;
    var rand = rng(state.seed * 1000 + preset.id.length * 77 + state.density);
    ctx.save();
    ctx.translate(state.elsX, state.elsY);
    for (var i = 0; i < state.density; i++) {
      var edge = rand();
      var x, y;
      if (edge < 0.34) { x = rand() * S; y = 40 + rand() * 170; }            // atas
      else if (edge < 0.58) { x = 40 + rand() * 150; y = rand() * S; }       // kiri
      else if (edge < 0.82) { x = S - 40 - rand() * 150; y = rand() * S; }   // kanan
      else { x = rand() * S; y = S - 40 - rand() * 170; }                    // bawah
      var r = 30 + rand() * 58;
      var type = preset.els[Math.floor(rand() * preset.els.length)];
      var color = preset.colors[Math.floor(rand() * preset.colors.length)];
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate((rand() - 0.5) * 0.7);
      drawElement(ctx, type, r, preset, color, rand);
      ctx.restore();
    }
    ctx.restore();

    drawText();
  }

  /* ---------- UI: katalog preset ---------- */
  function buildGrid(elId, presets, current, onPick, unlockAll) {
    var grid = document.getElementById(elId);
    if (!grid) return;
    grid.innerHTML = '';
    presets.forEach(function (p) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'dd-preset' + (p === current ? ' active' : '') + (p.prem && !premium && !unlockAll ? ' locked' : '');
      b.innerHTML = '<span class="dd-preset-icon"></span><span class="dd-preset-name"></span>' +
        (p.prem ? '<span class="dd-prem">⭐ Premium</span>' : '<span class="dd-free">Gratis</span>');
      b.querySelector('.dd-preset-icon').textContent = p.icon;
      b.querySelector('.dd-preset-name').textContent = p.name;
      b.addEventListener('click', function () {
        if (p.prem && !premium && !unlockAll) {
          window.StikerUI.toast('error', 'Preset ' + p.name + ' khusus Premium ⭐ — aktifkan mulai Rp4.500 di halaman Premium ya.');
          return;
        }
        grid.querySelectorAll('.dd-preset').forEach(function (n) { n.classList.remove('active'); });
        b.classList.add('active');
        onPick(p);
      });
      grid.appendChild(b);
    });
  }
  function refreshPresetGrids() {
    buildGrid('dd-sticker-grid', STICKER_PRESETS, state.sticker, function (p) { state.sticker = p; draw(); });
    buildGrid('dd-text-grid', TEXT_PRESETS, state.textStyle, function (p) { state.textStyle = p; draw(); });
  }
  refreshPresetGrids();

  /* ---------- Kontrol ---------- */
  var fileInput = document.getElementById('dd-file');
  fileInput.addEventListener('change', function () {
    var f = fileInput.files && fileInput.files[0];
    if (!f) return;
    var im = new Image();
    im.onload = function () { state.img = im; draw(); window.StikerUI.toast('success', 'Foto masuk! Sekarang pilih preset doodle-nya.'); };
    im.onerror = function () { window.StikerUI.toast('error', 'Foto tidak bisa dibaca. Coba foto lain ya.'); };
    im.src = URL.createObjectURL(f);
  });

  var textInput = document.getElementById('dd-text');
  var counter = document.getElementById('dd-text-count');
  textInput.addEventListener('input', function () {
    state.text = textInput.value.slice(0, 24);
    counter.textContent = state.text.length + '/24';
    draw();
  });

  var densityInput = document.getElementById('dd-density');
  densityInput.addEventListener('input', function () {
    state.density = +densityInput.value;
    draw();
  });
  document.getElementById('dd-shuffle').addEventListener('click', function () {
    state.seed = Math.floor(Math.random() * 100000) + 1;
    draw();
  });

  /* ---------- Geser posisi (sentuh + mouse) ---------- */
  var drag = null;
  function canvasPos(ev) {
    var rect = canvas.getBoundingClientRect();
    return {
      x: (ev.clientX - rect.left) / rect.width * S,
      y: (ev.clientY - rect.top) / rect.height * S
    };
  }
  canvas.addEventListener('pointerdown', function (ev) {
    var p = canvasPos(ev);
    var nearText = state.text.trim() &&
      Math.abs(p.x - state.textX) < S * 0.45 && Math.abs(p.y - state.textY) < 110;
    drag = nearText
      ? { mode: 'text', dx: p.x - state.textX, dy: p.y - state.textY }
      : { mode: 'els', dx: p.x - state.elsX, dy: p.y - state.elsY };
    canvas.setPointerCapture(ev.pointerId);
    ev.preventDefault();
  });
  canvas.addEventListener('pointermove', function (ev) {
    if (!drag) return;
    var p = canvasPos(ev);
    if (drag.mode === 'text') {
      state.textX = Math.max(80, Math.min(S - 80, p.x - drag.dx));
      state.textY = Math.max(70, Math.min(S - 70, p.y - drag.dy));
    } else {
      state.elsX = Math.max(-220, Math.min(220, p.x - drag.dx));
      state.elsY = Math.max(-220, Math.min(220, p.y - drag.dy));
    }
    draw();
  });
  ['pointerup', 'pointercancel'].forEach(function (e) {
    canvas.addEventListener(e, function () { drag = null; });
  });

  /* ---------- Unduh ---------- */
  function downloadBlob(blob, name) {
    if (!blob) { window.StikerUI.toast('error', 'Gagal membuat berkas. Coba lagi ya.'); return; }
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
  }
  function premiumPresetBlocked() {
    var live = !!(window.StikerPremium && window.StikerPremium.isPremium());
    if ((state.sticker.prem || state.textStyle.prem) && !live) {
      window.StikerUI.toast('error', 'Preset Premium tidak bisa diunduh karena Premium sudah berakhir. Pilih preset gratis ya ⭐');
      return true;
    }
    return false;
  }
  document.getElementById('dd-download-png').addEventListener('click', function () {
    if (!state.img) { window.StikerUI.toast('error', 'Pilih foto dulu ya, baru bisa diunduh.'); return; }
    if (premiumPresetBlocked()) return;
    canvas.toBlob(function (b) {
      downloadBlob(b, 'doodle-pop-3d-stikerku.png');
      if (b) window.StikerUI.toast('success', 'PNG tersimpan! Siap dipamerkan 📸');
    }, 'image/png');
  });
  document.getElementById('dd-download-webp').addEventListener('click', function () {
    if (!state.img) { window.StikerUI.toast('error', 'Pilih foto dulu ya, baru bisa diunduh.'); return; }
    if (premiumPresetBlocked()) return;
    var out = document.createElement('canvas');
    out.width = 512; out.height = 512;
    out.getContext('2d').drawImage(canvas, 0, 0, 512, 512);
    out.toBlob(function (b) {
      downloadBlob(b, 'doodle-pop-3d-stikerku.webp');
      if (b) window.StikerUI.toast('success', 'Stiker WebP 512×512 tersimpan!');
    }, 'image/webp', 0.92);
  });

  /* ---------- Mode Gemini ⭐ Premium ----------
   * Membuatkan prompt siap tempel ke Gemini (akun pengguna sendiri).
   * Tanpa API key, tanpa biaya server. Pengguna gratis: terkunci total,
   * prompt tidak dibuat sama sekali. */
  var GEMINI_STICKER_PROMPTS = {
    chrome: 'liquid-metal chrome 3D stickers — molten silver mirror blobs, four-point sparkles, chrome hearts and stars with sharp studio reflections and bright specular highlights, like inflated metallic foil',
    holo: 'iridescent holographic foil stickers — rainbow-shifting hearts, stars, flowers and sparkles that change color from pink to cyan to violet depending on the light, with a glossy prismatic sheen',
    splash: 'splashes and droplets of liquid chrome metal frozen mid-air — glossy silver splashes, dripping blobs and round metallic bubbles with mirror reflections, dynamic and fluid',
    balon: 'glossy inflated balloon stickers — plump 3D balloons, hearts and stars in candy colors (hot pink, yellow, sky blue, mint) with soft highlights, tied with tiny curly strings and a sprinkle of confetti',
    sketch: 'hand-drawn black ink sketch doodles — loose pen scribbles of sparkles, hearts, squiggles, arrows and stars with imperfect hand-drawn lines, like doodles in the margin of a notebook',
    pastel: 'soft pastel flat doodle stickers — gentle matte flowers, hearts, sparkles and a small rainbow in baby pink, powder blue, mint and cream, rounded shapes with a clean minimal flat-design look',
    putih: 'clean white line doodles — elegant white outline sparkles, hearts, stars and squiggles with a very subtle soft shadow so they stay readable on any background, minimalist and airy',
    pink: 'pink coquette doodle stickers — satin bows, blush-pink hearts, cherry blossoms and tiny sparkles in layered shades of pink, sweet, feminine and glossy',
    kawaii: 'kawaii character stickers — chubby smiling faces with rosy blush cheeks, tiny hearts, flowers and stars in soft candy colors, thick clean outlines, irresistibly cute Japanese sticker style',
    pixel: 'retro 8-bit pixel-art stickers — chunky square-pixel hearts, stars and sparkles in a neon arcade palette (magenta, yellow, teal, purple), crisp blocky edges like a classic video game sprite',
    y2k: 'Y2K aesthetic stickers — chrome butterflies, silver four-point sparkles, bubblegum-pink hearts and stars, early-2000s sticker-album nostalgia with glossy plastic shine',
    crayon: 'waxy crayon doodles — a childlike rainbow, stars, hearts, squiggles and flowers drawn with visible crayon grain and uneven pressure, bright primary colors on the photo like a kid decorated it',
    ribbon: '3D satin ribbon bows — realistic folded ribbon bows in hot pink with fabric sheen, soft shadows in the folds and flowing ribbon tails, plus a few small matching hearts and sparkles',
    sabun: 'transparent soap bubbles — delicate floating bubbles with rainbow oil-slick reflections, bright rim highlights and tiny sparkles, light, dreamy and airy',
    jelly: 'translucent jelly gummy stickers — squishy candy hearts, stars, flowers and smiling faces that look like soft fruit jelly, semi-transparent with an inner glow and wet glossy highlights',
    stiker: 'classic die-cut vinyl stickers — bold smiley faces, lightning bolts, hearts, stars and a crown in saturated colors, each with a thick white border and a soft drop shadow, like real stickers stuck on the photo'
  };
  var GEMINI_TEXT_PROMPTS = {
    't-chrome': 'huge liquid-chrome balloon letters — inflated molten silver metal with mirror reflections, distorted studio highlights and a glossy 3D puffy shape',
    't-balon': 'huge inflated balloon letters — glossy, plump and rounded like party balloons in bright candy colors, with soft highlights and subtle seams',
    't-gelembung': 'huge transparent soap-bubble letters — clear glassy letterforms with rainbow oil-slick reflections, bright rim light and tiny bubbles floating off the edges',
    't-jelly': 'huge translucent jelly letters — squishy gummy-candy letterforms in juicy colors, semi-transparent with an inner glow, wet highlights and a soft wobbly feel',
    't-grafiti': 'huge street-graffiti letters — bold wildstyle spray-paint lettering with a thick dark outline, color gradients, paint drips, highlights and an energetic urban wall-art attitude',
    't-zine': 'huge zine cutout letters — collage lettering cut from magazines, mixed fonts and photo textures inside each letter, torn paper edges and a DIY punk-zine scrapbook look',
    't-ransom': 'huge ransom-note letters — cut-and-paste letters clipped from newspapers and magazines, each letter a different font, size and slight rotation, taped onto the photo',
    't-outline': 'huge bold outline letters — thick clean white-and-black double outlines with a transparent hollow fill, so the photo shows through the middle of every letter',
    't-doodle': 'huge hand-lettered doodle letters — playful marker lettering with an uneven bouncy baseline, small stars and hearts doodled inside and around the letters',
    't-kawaii': 'huge kawaii letters — extra-rounded cute letterforms in pastel candy colors with tiny smiling faces, blush cheeks and sparkles decorating the letters'
  };
  var GEMINI_POSITIONS = {
    behind: 'Place the text HUGE across the upper-middle of the photo, BEHIND the main subject: the subject occludes the middle of the letters so the text peeks out on both sides of the subject, creating strong depth — but keep the word still readable.',
    overlay: 'Place the text HUGE across the lower third of the photo, ON TOP of the image with a soft drop shadow separating it from the photo. Do not cover any face.',
    arc: 'Place the text HUGE in a gentle arch along the top of the photo, curving above the subject\'s head like a rainbow banner. Do not cover any face.'
  };

  var geminiState = {
    sticker: STICKER_PRESETS[0],   // Chrome
    textStyle: TEXT_PRESETS[0],    // Chrome
    text: '',
    density: 14,
    position: 'behind'
  };

  function geminiDensityPhrase(n) {
    if (n <= 8) return 'a light, tasteful scattering of about ' + n + ' elements, leaving plenty of breathing room';
    if (n <= 18) return 'a balanced arrangement of about ' + n + ' elements';
    return 'a dense, festive explosion of about ' + n + ' elements filling the frame edges';
  }

  function buildGeminiPrompt() {
    var lines = [];
    lines.push('Edit this photo by ADDING decorative 3D doodle stickers' +
      (geminiState.text.trim() ? ' and big 3D text' : '') + ' on top of it.');
    lines.push('');
    lines.push('CRITICAL — DO NOT CHANGE THE PHOTO: keep the original photo completely unchanged. Same people, same faces, same skin tone, same pose, same clothing, same objects, same background, same lighting and same colors. Do not redraw, beautify, slim, crop, rotate or move anything. Only add the new graphic elements described below, as if they were physical stickers stuck onto the printed photo.');
    lines.push('');
    lines.push('STICKER ELEMENTS: add ' + (GEMINI_STICKER_PROMPTS[geminiState.sticker.id] || geminiState.sticker.name) + '.');
    lines.push('Arrange ' + geminiDensityPhrase(geminiState.density) +
      ' wrapping around the main subject and following the subject\'s silhouette, pose and nearby objects, so the elements interact with the scene instead of floating randomly. Vary the sizes (a few large hero elements, many smaller accents), rotate them playfully, tuck a few elements partially BEHIND the subject for depth, and never cover faces or eyes.');
    lines.push('');
    if (geminiState.text.trim()) {
      var safeText = geminiState.text.trim().replace(/"/g, "'");
      lines.push('3D TEXT: write exactly "' + safeText + '" — exact spelling, no extra words, no added letters — in ' +
        (GEMINI_TEXT_PROMPTS[geminiState.textStyle.id] || geminiState.textStyle.name) + '.');
      lines.push(GEMINI_POSITIONS[geminiState.position] || GEMINI_POSITIONS.behind);
    } else {
      lines.push('TEXT: do not add any text, letters or words anywhere in the image.');
    }
    lines.push('');
    lines.push('FINISH: clean, sharp, high-resolution result, cohesive color palette that harmonizes with the photo, ready to post on social media. No watermark, no logo, no extra text, no border or frame.');
    return lines.join('\n');
  }

  var geminiGuardBound = false;
  var geminiInited = false;
  function initGeminiMode() {
    var lockedBox = document.getElementById('dd-gemini-locked');
    var controls = document.getElementById('dd-gemini-controls');
    if (!lockedBox || !controls) return;
    var copyBtn = document.getElementById('dd-gemini-copy');
    var openBtn = document.getElementById('dd-gemini-open');

    function denyFree(ev) {
      if (premium) return false;
      if (ev) ev.preventDefault();
      window.StikerUI.toast('error', 'Mode Gemini khusus Premium ⭐ — aktifkan mulai Rp4.500 di halaman Premium ya.');
      return true;
    }
    if (!geminiGuardBound) {
      geminiGuardBound = true;
      // Penjaga keras: walau elemen dibuka paksa lewat DOM, gratis tetap ditolak.
      if (copyBtn) copyBtn.addEventListener('click', function (ev) { denyFree(ev); }, true);
      if (openBtn) openBtn.addEventListener('click', function (ev) { denyFree(ev); }, true);
    }

    // Terapkan status saat ini tanpa reload (dipanggil lagi saat
    // Premium berubah di tengah pekerjaan).
    lockedBox.hidden = premium;
    controls.hidden = !premium;
    if (!premium) return; // gratis: tetap terkunci, prompt tidak dibuat
    if (geminiInited) return; // kontrol & pendengar sudah terpasang
    geminiInited = true;

    var promptBox = document.getElementById('dd-gemini-prompt');
    function refreshPrompt() { promptBox.value = buildGeminiPrompt(); }

    buildGrid('dd-gemini-sticker-grid', STICKER_PRESETS, geminiState.sticker, function (p) {
      geminiState.sticker = p; refreshPrompt();
    }, true);
    buildGrid('dd-gemini-text-grid', TEXT_PRESETS, geminiState.textStyle, function (p) {
      geminiState.textStyle = p; refreshPrompt();
    }, true);

    var gText = document.getElementById('dd-gemini-text');
    var gCount = document.getElementById('dd-gemini-text-count');
    gText.addEventListener('input', function () {
      geminiState.text = gText.value.slice(0, 24);
      gCount.textContent = geminiState.text.length + '/24';
      refreshPrompt();
    });

    var gDensity = document.getElementById('dd-gemini-density');
    var gDensityVal = document.getElementById('dd-gemini-density-val');
    gDensity.addEventListener('input', function () {
      geminiState.density = +gDensity.value;
      gDensityVal.textContent = gDensity.value;
      refreshPrompt();
    });

    document.querySelectorAll('input[name="dd-gemini-pos"]').forEach(function (radio) {
      radio.addEventListener('change', function () {
        if (radio.checked) { geminiState.position = radio.value; refreshPrompt(); }
      });
    });

    copyBtn.addEventListener('click', function () {
      if (denyFree()) return;
      var text = promptBox.value;
      function fallbackCopy() {
        promptBox.focus();
        promptBox.select();
        promptBox.setSelectionRange(0, text.length);
        var ok = false;
        try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
        if (ok) window.StikerUI.toast('success', 'Prompt tersalin! Tinggal buka Gemini, unggah foto, tempel prompt-nya 🤖');
        else window.StikerUI.toast('error', 'Prompt sudah terpilih — tekan lama lalu pilih Salin ya.');
      }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () {
          window.StikerUI.toast('success', 'Prompt tersalin! Tinggal buka Gemini, unggah foto, tempel prompt-nya 🤖');
        }, fallbackCopy);
      } else {
        fallbackCopy();
      }
    });

    refreshPrompt();
  }
  initGeminiMode();

  if (document.fonts && document.fonts.ready) document.fonts.ready.then(draw);
  draw();
})();
