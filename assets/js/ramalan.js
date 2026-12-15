/* ============================================================================
 * STIKERKU.ID — ramalan.js
 * Stiker Ramalan Harian: zodiak dari tanggal lahir, ramalan deterministik
 * dari (nama + zodiak + tanggal hari ini) — sama sepanjang hari, berganti
 * besok. Dirender di canvas 512×512, unduh WebP/PNG. 100% lokal, hiburan.
 * ========================================================================== */
(function () {
  'use strict';

  var canvas = document.getElementById('rm-canvas');
  if (!canvas) return;
  var ctx = canvas.getContext('2d');
  var nameEl = document.getElementById('rm-name');
  var birthEl = document.getElementById('rm-birth');
  var noteEl = document.getElementById('rm-zodiac-note');
  var FONT = '"Plus Jakarta Sans", "Segoe UI", Arial, sans-serif';

  var ZODIACS = [
    { name: 'Capricorn', emoji: '♑', from: [1, 1], to: [1, 19] },
    { name: 'Aquarius', emoji: '♒', from: [1, 20], to: [2, 18] },
    { name: 'Pisces', emoji: '♓', from: [2, 19], to: [3, 20] },
    { name: 'Aries', emoji: '♈', from: [3, 21], to: [4, 19] },
    { name: 'Taurus', emoji: '♉', from: [4, 20], to: [5, 20] },
    { name: 'Gemini', emoji: '♊', from: [5, 21], to: [6, 20] },
    { name: 'Cancer', emoji: '♋', from: [6, 21], to: [7, 22] },
    { name: 'Leo', emoji: '♌', from: [7, 23], to: [8, 22] },
    { name: 'Virgo', emoji: '♍', from: [8, 23], to: [9, 22] },
    { name: 'Libra', emoji: '♎', from: [9, 23], to: [10, 22] },
    { name: 'Scorpio', emoji: '♏', from: [10, 23], to: [11, 21] },
    { name: 'Sagitarius', emoji: '♐', from: [11, 22], to: [12, 21] },
    { name: 'Capricorn', emoji: '♑', from: [12, 22], to: [12, 31] },
  ];

  var PESAN = [
    'Hari ini semesta lagi baik — berani ambil langkah pertama.',
    'Ada rezeki kecil yang datang dari arah tak terduga.',
    'Senyummu hari ini menular ke orang yang tepat.',
    'Jangan buru-buru; yang pelan justru sampai duluan.',
    'Seseorang sedang memperhatikan kerja kerasmu. Tahan sedikit lagi.',
    'Hari yang pas untuk merapikan satu hal yang lama tertunda.',
    'Kabar baik sedang dalam perjalanan — siapkan tempatnya.',
    'Fokus ke satu hal saja hari ini, hasilnya berlipat.',
    'Istirahat bukan malas; bateraimu juga perlu diisi.',
    'Kata-katamu hari ini lebih berpengaruh dari biasanya. Pakai dengan baik.',
    'Ada peluang yang menyamar sebagai masalah. Cek dua kali.',
    'Keberuntungan memihak yang sudah siap — dan kamu hampir siap.',
  ];
  var WARNA = ['Kuning emas', 'Ungu', 'Biru langit', 'Merah muda', 'Hijau mint', 'Oranye', 'Putih', 'Navy', 'Merah marun', 'Toska'];

  function zodiacOf(month, day) {
    for (var i = 0; i < ZODIACS.length; i++) {
      var z = ZODIACS[i];
      var afterFrom = month > z.from[0] || (month === z.from[0] && day >= z.from[1]);
      var beforeTo = month < z.to[0] || (month === z.to[0] && day <= z.to[1]);
      if (afterFrom && beforeTo) return z;
    }
    return ZODIACS[0];
  }

  function hashStr(str) {
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }
  function mulberry32(seed) {
    var a = seed;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function todayKey() {
    var d = new Date();
    return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
  }
  function todayLabel() {
    var days = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
    var months = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
    var d = new Date();
    return days[d.getDay()] + ', ' + d.getDate() + ' ' + months[d.getMonth()] + ' ' + d.getFullYear();
  }

  function wrap(text, maxWidth, font) {
    ctx.font = font;
    var words = String(text).split(/\s+/);
    var lines = [], line = '';
    for (var i = 0; i < words.length; i++) {
      var test = line ? line + ' ' + words[i] : words[i];
      if (ctx.measureText(test).width > maxWidth && line) { lines.push(line); line = words[i]; }
      else line = test;
    }
    if (line) lines.push(line);
    return lines;
  }
  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function render() {
    var name = nameEl.value.trim();
    var birth = birthEl.value;
    var zodiac = null;
    if (birth) {
      var parts = birth.split('-');
      zodiac = zodiacOf(parseInt(parts[1], 10), parseInt(parts[2], 10));
    }
    noteEl.textContent = zodiac
      ? 'Zodiakmu: ' + zodiac.emoji + ' ' + zodiac.name
      : 'Zodiakmu akan muncul di sini.';

    // Latar gradasi malam berbintang
    var grad = ctx.createLinearGradient(0, 0, 0, 512);
    grad.addColorStop(0, '#2A1A5E');
    grad.addColorStop(1, '#7C3AED');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);
    var starRnd = mulberry32(42);
    ctx.fillStyle = 'rgba(255,255,255,.75)';
    for (var s = 0; s < 70; s++) {
      var r = starRnd() * 1.8 + 0.4;
      ctx.beginPath();
      ctx.arc(starRnd() * 512, starRnd() * 512, r, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.textAlign = 'center';
    ctx.fillStyle = '#FFC531';
    ctx.font = '800 21px ' + FONT;
    ctx.fillText('🔮 RAMALAN HARI INI', 256, 52);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '600 14px ' + FONT;
    ctx.fillText(todayLabel(), 256, 76);

    if (!zodiac) {
      ctx.font = '700 24px ' + FONT;
      ctx.fillText('Isi tanggal lahirmu dulu ya ✨', 256, 250);
      ctx.font = '400 15px ' + FONT;
      ctx.fillStyle = '#E9E2FF';
      ctx.fillText('Stiker ramalanmu akan muncul di sini.', 256, 282);
      ctx.textAlign = 'left';
      return;
    }

    var rnd = mulberry32(hashStr((name || 'anon') + '|' + zodiac.name + '|' + todayKey()));
    var scores = {
      Cinta: 45 + Math.floor(rnd() * 55),
      Uang: 45 + Math.floor(rnd() * 55),
      Karier: 45 + Math.floor(rnd() * 55),
      Sehat: 45 + Math.floor(rnd() * 55),
    };
    var luckyNum = 1 + Math.floor(rnd() * 99);
    var luckyColor = WARNA[Math.floor(rnd() * WARNA.length)];
    var pesan = PESAN[Math.floor(rnd() * PESAN.length)];

    ctx.font = '64px ' + FONT;
    ctx.fillText(zodiac.emoji, 256, 148);
    // Nama panjang: kecilkan huruf judul sampai muat di lebar canvas,
    // jangan meluber keluar tepi.
    var title = zodiac.name + (name ? ' · ' + name : '');
    var titleSize = 27;
    ctx.font = '800 ' + titleSize + 'px ' + FONT;
    while (titleSize > 12 && ctx.measureText(title).width > 472) {
      titleSize -= 1;
      ctx.font = '800 ' + titleSize + 'px ' + FONT;
    }
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(title, 256, 186);

    // Kartu skor
    ctx.fillStyle = 'rgba(255,255,255,.94)';
    roundRect(36, 206, 440, 168, 16);
    ctx.fill();
    var labels = Object.keys(scores);
    for (var i = 0; i < labels.length; i++) {
      var y = 240 + i * 34;
      ctx.textAlign = 'left';
      ctx.fillStyle = '#171638';
      ctx.font = '700 15px ' + FONT;
      ctx.fillText(labels[i], 58, y);
      // batang skor
      ctx.fillStyle = '#E5E0F5';
      roundRect(130, y - 11, 250, 12, 6);
      ctx.fill();
      ctx.fillStyle = scores[labels[i]] >= 75 ? '#22C55E' : (scores[labels[i]] >= 60 ? '#FFC531' : '#F97316');
      roundRect(130, y - 11, Math.round(250 * scores[labels[i]] / 100), 12, 6);
      ctx.fill();
      ctx.fillStyle = '#171638';
      ctx.font = '800 15px ' + FONT;
      ctx.fillText(String(scores[labels[i]]), 392, y);
    }

    // Angka + warna keberuntungan
    ctx.textAlign = 'center';
    ctx.fillStyle = '#FFC531';
    roundRect(36, 390, 212, 52, 12);
    ctx.fill();
    ctx.fillStyle = '#171638';
    ctx.font = '800 16px ' + FONT;
    ctx.fillText('🍀 Angka: ' + luckyNum, 142, 423);
    ctx.fillStyle = '#FFFFFF';
    roundRect(264, 390, 212, 52, 12);
    ctx.fill();
    ctx.fillStyle = '#171638';
    var colorLabel = '🎨 ' + luckyColor;
    ctx.font = '800 15px ' + FONT;
    while (ctx.measureText(colorLabel).width > 200 && ctx.font.length) {
      ctx.font = '800 ' + (parseInt(ctx.font.split(' ')[1], 10) - 1) + 'px ' + FONT;
    }
    ctx.fillText(colorLabel, 370, 423);

    // Pesan semesta
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'italic 600 15px ' + FONT;
    var lines = wrap('“' + pesan + '”', 430, ctx.font);
    for (var li = 0; li < lines.length && li < 2; li++) {
      ctx.fillText(lines[li], 256, 470 + li * 19);
    }
    ctx.textAlign = 'left';
  }

  function download(type) {
    if (!birthEl.value) {
      if (window.StikerUI) window.StikerUI.toast('error', 'Isi tanggal lahirmu dulu ya.');
      return;
    }
    var mime = type === 'webp' ? 'image/webp' : 'image/png';
    canvas.toBlob(function (blob) {
      if (!blob) {
        if (window.StikerUI) window.StikerUI.toast('error', 'Gagal membuat berkas. Coba lagi ya.');
        return;
      }
      var ext = /webp/i.test(blob.type || '') ? 'webp' : 'png';
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'ramalan-stikerku.' + ext;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
      if (window.StikerUI) window.StikerUI.toast('success', 'Stiker ramalan terunduh.' + (type === 'webp' && ext !== 'webp' ? ' (format PNG, perambanmu belum mendukung WebP)' : ' Semoga harimu bagus!'));
    }, mime, 0.92);
  }

  nameEl.addEventListener('input', render);
  birthEl.addEventListener('change', render);
  document.getElementById('rm-download-webp').addEventListener('click', function () { download('webp'); });
  document.getElementById('rm-download-png').addEventListener('click', function () { download('png'); });
  render();
})();
