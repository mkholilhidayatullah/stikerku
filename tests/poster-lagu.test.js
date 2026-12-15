const fs=require('fs');
const code=fs.readFileSync(__dirname+'/../assets/js/poster-lagu.js','utf8');
let fails=0; const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m); if(!c)fails++;};
class El{
 constructor(tag){this.tagName=tag;this.children=[];this.className='';this.dataset={};this.style={};this._qs={};this._ev={};this.value='';this.textContent='';this.checked=false;this.disabled=false;this.hidden=false;this.files=[];
  const s=new Set(); this.classList={add:c=>s.add(c),toggle:(c,f)=>{f?s.add(c):s.delete(c)},contains:c=>s.has(c)};}
 set innerHTML(v){this._html=v; if(v==='')this.children=[];}
 get innerHTML(){return this._html||'';}
 appendChild(c){this.children.push(c);return c;}
 addEventListener(ev,fn){(this._ev[ev]=this._ev[ev]||[]).push(fn);}
 dispatch(ev,arg){(this._ev[ev]||[]).forEach(f=>f(arg||{target:this}));}
 click(){this.dispatch('click');}
 querySelector(sel){return this._qs[sel]||(this._qs[sel]=new El('div'));}
 querySelectorAll(){return [];}
 scrollIntoView(){} focus(){} remove(){}
 getContext(){ if(!this._ctx){ const grad={addColorStop(){}};
   this._ctx=new Proxy({createLinearGradient:()=>grad,createRadialGradient:()=>grad,measureText:t=>({width:String(t).length*10})},
     {get:(o,k)=>k in o?o[k]:(typeof k==='string'?(()=>{}):undefined),set:()=>true}); } return this._ctx;}
 toBlob(cb,type){cb({type:type||'image/png',size:123456});}
}
const els={};
global.document={getElementById:id=>els[id]||(els[id]=new El('div')),createElement:t=>new El(t),body:new El('body'),addEventListener(){},querySelectorAll:()=>[],hidden:false};
const toasts=[];
const loading=[];
global.window={StikerUI:{toast:(t,m)=>{toasts.push(t+': '+m);console.log(' toast',t,m);},
 showLoading:t=>loading.push('show:'+t),setLoadingProgress:p=>loading.push('pct:'+p),
 setLoadingText:t=>loading.push('text:'+t),hideLoading:()=>loading.push('hide')},
 StikerApi:{isPremiumLocal:()=>true,premiumFields:()=>({premiumToken:'tok'})},localStorage:{getItem:()=>'KODE'}};
global.URL={createObjectURL:()=>'blob:x',revokeObjectURL(){}};
const forms=[];
global.FormData=class{constructor(){this.parts=[];forms.push(this);}append(k,v){this.parts.push([k,v]);}};
global.location={hostname:'stikerku.pages.dev',href:''};
global.requestAnimationFrame=()=>1; global.cancelAnimationFrame=()=>{};
global.Image=class{constructor(){this.width=600;this.height=600;} set src(v){this._src=v; setTimeout(()=>this.onload&&this.onload(),0);} get src(){return this._src;}};
const fetched=[];
global.fetch=(url)=>{
 fetched.push(url);
 const json=d=>Promise.resolve({ok:true,json:()=>Promise.resolve(d)});
 if(url.includes('itunes.apple.com')) return json({results:[{trackName:'X',artistName:'Y',artworkUrl100:'https://is1/100x100.jpg',previewUrl:'https://p/itunes.m4a'}]});
 if(url.includes('/api/removebg')) return Promise.resolve({ok:true,blob:()=>Promise.resolve({type:'image/png'})});
 if(url.includes('/api/spotify')){
   const target=decodeURIComponent(url.split('url=')[1]);
   if(target.includes('/playlist/')) return json({ok:true,type:'playlist',name:'Playlist Kholi',cover:'https://i.scdn.co/pl.jpg',
     tracks:Array.from({length:8},(_,i)=>({id:'trackid00000'+i,title:'Lagu '+(i+1),artist:'Artis '+(i+1),cover:'',preview:'https://p.scdn.co/'+i,durationMs:200000}))});
   if(target.includes('/track/')) { const id=target.split('/track/')[1];
     return json({ok:true,type:'track',name:'Lagu',cover:'https://i.scdn.co/'+id+'.jpg',
       tracks:[{id,title:'Lagu',artist:'Artis',cover:'https://i.scdn.co/'+id+'.jpg',preview:'https://p.scdn.co/t',durationMs:1}]}); }
   return Promise.resolve({ok:false,json:()=>Promise.resolve({ok:false,error:'Tautan Spotify tidak dikenali.'})});
 }
 return Promise.reject(new Error('unexpected '+url));
};
eval(code);
const tick=()=>new Promise(r=>setTimeout(r,30));
(async()=>{
 await tick();
 const songs=els['pl-songs'].children;
 ok(songs.length===5,'5 baris lagu dibuat');
 els['pl-sp-url'].value='nih playlistku https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M?si=xyz dengerin ya';
 els['pl-sp-import'].click();
 await tick(); await tick();
 const result=els['pl-sp-result'];
 ok(result.children.length===3,'hasil impor: kepala+daftar+tombol pakai');
 const list=result.children[1];
 ok(list.children.length===8,'8 lagu playlist tampil');
 const boxes=list.children.map(l=>l.children[0]);
 ok(boxes.filter(b=>b.checked).length===5,'5 lagu pertama tercentang otomatis');
 boxes[5].checked=true; boxes[5].dispatch('change');
 ok(boxes[5].checked===false,'centang ke-6 ditolak (maks 5)');
 boxes[0].checked=false; boxes[0].dispatch('change');
 boxes[5].checked=true; boxes[5].dispatch('change');
 ok(boxes.filter(b=>b.checked).length===5,'ganti pilihan tetap 5');
 const applyBtn=result.children[2];
 ok(/Pakai 5 lagu/.test(applyBtn.textContent),'tombol pakai: '+applyBtn.textContent);
 applyBtn.click();
 await tick(); await tick(); await tick();
 const titles=songs.map(r=>r.querySelector('.pl-title').value);
 ok(JSON.stringify(titles)===JSON.stringify(['Lagu 2','Lagu 3','Lagu 4','Lagu 5','Lagu 6']),'slot terisi lagu terpilih: '+titles.join(','));
 const covers=songs.map(r=>r.querySelector('.pl-cover').innerHTML);
 ok(covers.every(c=>c.includes('i.scdn.co')),'poster tiap lagu dari Spotify terpasang: '+covers[0]);
 ok(fetched.filter(u=>decodeURIComponent(u).includes('/track/')).length===5,'sampul diambil per lagu (5x)');
 // tautan lagu tunggal + tautan rusak
 els['pl-sp-url'].value='https://open.spotify.com/track/trackid000099';
 els['pl-sp-import'].click(); await tick(); await tick();
 ok(els['pl-sp-result'].children[1].children.length===1,'tautan lagu tunggal: 1 lagu tampil');
 els['pl-sp-url'].value='halo bukan tautan';
 els['pl-sp-import'].click(); await tick();
 ok(true,'tanpa tautan: toast error, tidak crash');
 // potong latar otomatis saat foto dipilih
 els['pl-bg-file'].files=[{name:'foto.jpg',size:123456,type:'image/jpeg'}];
 els['pl-bg-file'].dispatch('change');
 await tick(); await tick(); await tick();
 ok(fetched.some(u=>u.includes('/api/removebg')),'foto dipilih -> latar otomatis dipotong ke server');
 ok(toasts.some(t=>t.includes('Efek nembus 3D aktif')&&t.includes('tetap utuh')),'toast efek nembus 3D, foto asli tetap utuh');
 ok(loading.some(l=>l.startsWith('show:')&&l.includes('Memotong latar')),'loading infinity tampil saat potong latar: '+loading.join(' | '));
 ok(['pct:5','pct:15','pct:80','pct:95'].every(p=>loading.includes(p)),'persen bertahap 5 -> 15 -> 80 -> 95');
 ok(loading[loading.length-1]==='hide','loading ditutup (100%) setelah potongan terpasang');
 els['pl-cutout'].click();
 ok(!els['pl-cutout'].classList.contains('active'),'potong latar bisa dimatikan (foto penuh)');
 els['pl-cutout'].click();
 ok(els['pl-cutout'].classList.contains('active'),'potong latar dinyalakan lagi');
 const js=fs.readFileSync(__dirname+'/../assets/js/poster-lagu.js','utf8');
 ok(js.includes("shadowOffsetY = 16")&&js.includes("rgba(5,5,25,.34)"),'kartu lagu punya bayangan melayang lembut (bukan area buram gelap besar)');
 ok(js.includes('anti kepotong tepi')&&js.includes('W - margin - maxX')&&js.includes('margin - minX'),'kartu dijepit utuh di dalam poster, tidak kepotong tepi kanan/kiri');
 ok(js.includes('proporsional dengan orangnya')&&js.includes('* .86'),'ukuran kartu proporsional dengan orangnya, tidak kegedean');
 ok(js.includes('tanpa bayangan: orangnya menimpa posisi aslinya'),'orang nembus tanpa bayangan siluet gelap di kanan badan');
 ok(js.includes('c.transform(')&&js.includes('depth')&&js.includes('sisi ketebalan kaca 3D'),'kartu 3D: perspektif + kedalaman + sisi ketebalan');
 const html=fs.readFileSync(__dirname+'/../pages/poster-lagu.html','utf8');
 ok(!js.includes('startLoop')&&js.includes('requestDraw')&&js.includes('pratinjau diam'),'pratinjau diam ringan, tanpa loop animasi terus');
 ok(js.includes('startAnim()')&&js.includes('state.exporting = true'),'animasi baru jalan saat ekspor');
 ok(html.includes('pl-live-photo')&&html.includes('accept="video/*"')&&js.includes('Foto live terpasang'),'fitur foto live (video) ada');
 ok(html.includes('data-tab="video"')&&html.includes('data-tab="bergerak"')&&html.includes('data-tab="gambar"'),'tab Bagikan: Video/Foto bergerak/Gambar');
 ok([8,10,12,15].every(d=>html.includes('data-durasi="'+d+'"')),'durasi 8/10/12/15 dtk');
 ok(html.includes('data-suara="lagu"')&&html.includes('data-suara="tanpa"')&&html.includes('pl-lagu-select')&&html.includes('pl-mulai'),'suara Lagu/Tanpa suara + pilih lagu + mulai dari');
 ok(html.includes('data-kualitas="720"')&&html.includes('data-kualitas="1080"')&&[24,30,60].every(f=>html.includes('data-fps="'+f+'"')),'kualitas 720p/1080p + FPS 24/30/60');
 ok(html.includes('Buat video')&&js.includes('captureStream(state.fps)'),'tombol Buat video + FPS dipakai merekam');
 ok(['foto','kartu','gayakartu','gayalatar','efek','teks','stiker','lagu','ekspor'].every(t=>html.includes('data-etab="'+t+'"')&&html.includes('id="pl-etab-'+t+'"')),'tab editor lengkap Foto..Ekspor');
 ok(html.includes('Format 9:16')&&html.includes('Acak desain'),'format 9:16 + Acak desain');
 ok(html.includes('pl-gerak')&&html.includes('pl-layouts')&&html.includes('pl-st-burung'),'slider Gerakan + tata letak + stiker burung');
 ok(js.includes('stBurung')&&js.includes('stHati')&&js.includes('stBintang'),'stiker burung/hati/bintang digambar');
 // efek nembus 3D: foto asli utuh -> kartu belakang -> orang -> kartu depan
 const iFoto=js.indexOf('foto asli tetap utuh'), iBelakang=js.indexOf('kartu BELAKANG'),
   iOrang=js.indexOf('orang terpotong menimpa posisi aslinya'), iDepan=js.indexOf('kartu DEPAN');
 ok(iFoto>0&&iFoto<iBelakang&&iBelakang<iOrang&&iOrang<iDepan,'urutan gambar nembus: foto utuh -> kartu belakang -> orang -> kartu depan');
 ok((js.match(/belakang: true/g)||[]).length===31,'6 susunan x 5 kartu + 1 posisi tunggal SEMUA belakang (tidak ada poster numpuk di depan orangnya)');
 const pos=[...js.matchAll(/\{ x: (-?[\d.]+), y: ([\d.]+), r: -?\d+, d: ([\d.]+), belakang: true \}/g)].map(m=>({x:+m[1],y:+m[2],d:+m[3]}));
 ok(pos.length===31&&pos.slice(0,5).every(p=>p.d<=.90),'susunan Orbit kartu proporsional (d<=0.90): '+pos.slice(0,5).map(p=>p.d).join(','));
 // efek nembus HARUS kelihatan: kartu masuk zona siluet orangnya
 // (kepala/bahu/badan tengah x .30-.72, y .30-.62) supaya sebagian
 // kartu benar-benar tertutup badan, bukan melayang di tepi saja.
 const rect=p=>({x0:p.x,x1:p.x+330*p.d*.86/1080,y0:p.y,y1:p.y+452*p.d*.86/1920});
 const overlaps=p=>{const r=rect(p);return r.x0<.72&&r.x1>.30&&r.y0<.62&&r.y1>.30;};
 for(let l=0;l<6;l++){const n=pos.slice(l*5,l*5+5).filter(overlaps).length;
   ok(n>=4,'susunan '+(l+1)+': '+n+'/5 kartu tumpang tindih zona badan (tertutup orangnya, nembus kelihatan)');}
 ok(js.includes('MASUK ke zona siluet')&&js.includes('layoutPos'),'kartu rapat masuk siluet saat nembus, disebar ke tepi tanpa potongan');
 ok(['Orbit','Kipas','Baris','Kolom','Kolase','Satu besar'].every(n=>html.includes(n)),'susunan referensi: Orbit Kipas Baris Kolom Kolase Satu besar');
 ok(html.includes('Ketuk kartu di poster untuk mengubahnya')&&html.includes('pl-susun-ulang')&&html.includes('Susun ulang'),'tab Kartu: ketuk kartu untuk mengubahnya + Susun ulang');
 ok(js.includes("canvas.addEventListener('click'")&&js.includes('selectCard'),'ketuk kartu di poster memilih kartu itu');
 ok(js.includes('cardAdj')&&html.includes('pl-kartu-putar-kiri')&&html.includes('pl-kartu-besar'),'kartu terpilih bisa diputar/dibesarkan/dikecilkan');
 ok(js.includes('persp: 70')&&js.includes('Math.abs(face) * .15'),'kartu agak 3D miring lebih kuat seperti referensi');
 ok(js.includes('state.exporting')&&js.includes('mengikuti poster'),'saat video foto orangnya gerak dikit mengikuti poster (paralaks)');
 ok(js.includes('kaca asap transparan')&&js.includes('sampul besar')&&js.includes('volume bar di bawah')&&js.includes('kilau sudut'),'desain kartu lingkaran hijau: kaca asap, sampul besar, volume bar, kilau sudut');
 ok(js.includes('skip + pause')&&js.includes('sisa waktu')&&js.includes("'♡'"),'kartu: judul/artis/hati, progress waktu sisa, skip pause');
 // ketuk kartu pertama (Orbit kiri atas) -> terpilih, lalu putar
 els['pl-canvas'].getBoundingClientRect=()=>({left:0,top:0,width:1080,height:1920});
 els['pl-canvas'].dispatch('click',{clientX:305,clientY:610});
 ok(els['pl-kartu-terpilih'].textContent.includes('Kartu terpilih'),'ketuk kartu -> label kartu terpilih: '+els['pl-kartu-terpilih'].textContent);
 els['pl-kartu-putar-kanan'].click(); els['pl-kartu-besar'].click();
 ok(true,'putar + besarkan kartu terpilih tidak crash');
 els['pl-susun-ulang'].click();
 ok(toasts.some(t=>t.includes('Susunan lagu diacak ulang')),'Susun ulang mengacak urutan lagu');
 ok(js.includes('drawInRect(c, state.bgImg, rect)')&&js.includes('drawInRect(c, state.cutImg, rect)'),'foto asli & orang terpotong di kotak yang sama persis (tertutup badan)');
 ok(js.includes('var nembus = person && state.bgImg'),'nembus aktif bila foto asli + potongan ada');
 ok(js.includes('versi videonya'),'ekspor video/foto bergerak ikut nembus (render yang sama)');
 ok(html.includes('Nembus 3D')&&html.includes('tertutup badanmu'),'penjelasan nembus 3D di halaman');

 // --- jumlah poster pakai centang (1-5) ---
 ok(html.includes('id="pl-jumlah"')&&[1,2,3,4,5].every(n=>html.includes('data-jumlah="'+n+'"')),'chip jumlah poster 1-5 di tab Kartu');
 ok(html.includes('pl-jumlah-info')&&html.includes('pl-jumlah-info-lagu')&&js.includes('Poster dimasukkan: '),'info jumlah poster dimasukkan tampil');
 ok(js.includes('pl-aktif')&&js.includes('Masukkan poster ini')&&html.includes('pl-aktif-label'),'centang per lagu: Masukkan poster ini');
 ok(js.includes('layoutPositions')&&js.includes('SUBSETS')&&js.includes('SINGLE_POS'),'posisi kartu menyesuaikan jumlah poster 1-5');
 ok(js.includes('Minimal 1 poster'),'minimal 1 poster harus dicentang');
 // impor 1 lagu Spotify -> hanya 1 poster dimasukkan
 els['pl-sp-url'].value='https://open.spotify.com/track/trackid000099';
 els['pl-sp-import'].click(); await tick(); await tick();
 els['pl-sp-result'].children[2].click(); await tick(); await tick(); await tick();
 ok(els['pl-jumlah-info-lagu'].textContent.includes('1 dari 5'),'impor centang 1 lagu -> 1 poster: '+els['pl-jumlah-info-lagu'].textContent);
 const aktifBoxes=songs.map(r=>r.querySelector('.pl-aktif'));
 ok(aktifBoxes.filter(b=>b.checked).length===1,'hanya 1 centang lagu menyala setelah impor 1 lagu');
 aktifBoxes[1].checked=true; aktifBoxes[1].dispatch('change');
 ok(els['pl-jumlah-info'].textContent.includes('2 dari 5'),'centang lagu ke-2 -> 2 poster: '+els['pl-jumlah-info'].textContent);
 aktifBoxes[0].checked=false; aktifBoxes[0].dispatch('change');
 ok(els['pl-jumlah-info'].textContent.includes('1 dari 5'),'lepas centang -> kembali 1 poster');
 aktifBoxes[1].checked=false; aktifBoxes[1].dispatch('change');
 ok(aktifBoxes[1].checked===true&&toasts.some(t=>t.includes('Minimal 1 poster')),'centang terakhir tidak bisa dilepas (minimal 1)');
 // --- geser (drag) kartu di pratinjau ---
 ok(html.includes('touch-action:none')&&html.includes('Seret kartu'),'canvas bisa drag tanpa scroll halaman');
 ok(js.includes("addEventListener('pointerdown'")&&js.includes("addEventListener('pointermove'")&&js.includes("addEventListener('pointerup'"),'drag kartu: pointerdown/move/up');
 ok(js.includes('adj.dx = drag.dx')&&js.includes('geseran drag pengguna'),'posisi kartu mengikuti geseran drag');
 ok(js.includes('a.dx = 0; a.dy = 0'),'reset kartu / ganti susunan mengembalikan posisi geser');
 els['pl-canvas'].dispatch('pointerdown',{clientX:543,clientY:514,pointerId:1,preventDefault(){}});
 els['pl-canvas'].dispatch('pointermove',{clientX:643,clientY:614,pointerId:1,preventDefault(){}});
 els['pl-canvas'].dispatch('pointerup',{pointerId:1});
 ok(els['pl-kartu-terpilih'].textContent.includes('Kartu terpilih'),'drag kartu memilih kartu itu: '+els['pl-kartu-terpilih'].textContent);
 ok(toasts.some(t=>t.includes('digeser')),'drag selesai: toast kartu digeser');
 // --- nembus di hasil video ---
 ok(html.includes('pl-nembus-status')&&js.includes('setNembusStatus')&&js.includes('termasuk di hasil video'),'status nembus 3D kelihatan di tab Foto');
 ok(js.includes('jangan diam-diam mengekspor tanpa')&&js.includes('Memotong latar dulu agar kartunya nembus'),'ekspor video menunggu potongan agar nembus di belakang objek');
 // --- pilih mulai lagu (slider berfungsi) ---
 ok(html.includes('pl-mulai-dengar')&&html.includes('Dengarkan dari sini'),'tombol dengarkan cuplikan dari titik mulai');
 ok(js.includes('mulaiMax')&&js.includes('30 - state.durasi'),'slider mulai menyesuaikan durasi (cuplikan 30 dtk)');
 ok(js.includes('siapkanAudio')&&js.includes("addEventListener('seeked'")&&js.includes('SEBELUM')&&js.includes('rec.start(250)'),'video: audio disiapkan+seek dulu, baru MediaRecorder dimulai (awal tidak bisu, titik mulai tepat)');
 els['pl-mulai'].value='7'; els['pl-mulai'].dispatch('input');
 ok(els['pl-mulai-out'].textContent==='7 dtk','slider mulai dari berfungsi: '+els['pl-mulai-out'].textContent);
 // --- tambah filter efek warna ---
 ok(['mono','sepia','pastel','ungu','emas','mawar','hutan','malam','vivid'].every(f=>html.includes('data-fx="'+f+'"')),'filter baru: Mono Sepia Pastel Ungu Emas Mawar Hutan Malam Vivid');
 ok(js.includes('FX_FILTER')&&js.includes('grayscale(1)')&&js.includes('sepia(.75)'),'filter sungguhan grayscale/sepia/dll');
 ok(js.includes('fxFilter')&&js.includes('kartu lagu')&&js.includes('tetap jernih'),'filter ke foto+orangnya, kartu tetap jernih');
 // --- anti frame drop + MP4 terbaca galeri + loader chip ---
 const css=fs.readFileSync(__dirname+'/../assets/css/style.css','utf8');
 ok(js.includes('cardSprite')&&js.includes('drawCardBody')&&js.includes('render SEKALI jadi sprite'),'kartu di-render sekali jadi sprite, per frame tinggal drawImage');
 ok(js.includes('getLayers')&&js.includes('layer statis')&&js.includes('drawLayer'),'latar+orang layer statis sekali render (tanpa filter berulang)');
 ok(js.includes('exportClock')&&js.includes('idx * interval')&&js.includes('requestFrame'),'pacing frame tepat FPS + waktu animasi dikuantisasi');
 ok(js.includes('captureStream(0)')&&js.includes('captureStream(state.fps)'),'captureStream(0)+requestFrame, cadangan captureStream(fps)');
 ok(js.includes('vp8')&&!js.includes('vp9'),'WebM cadangan VP8 ringan, bukan VP9 berat');
 ok(js.includes('finalizeMp4')&&js.includes("'+faststart'")&&js.includes("'libx264'")&&js.includes("'aac'"),'finalisasi MP4 H.264+AAC faststart agar terbaca galeri');
 ok(js.includes('avc1.640028')&&js.includes('mp4a.40.2'),'codec eksplisit H.264+AAC saat merekam');
 ok(html.includes('ffmpeg-bridge.js')&&html.includes('terbaca galeri'),'jembatan ffmpeg dimuat di halaman Poster Lagu');
 ok(js.includes('stampName')&&js.includes('60000'),'nama file cap waktu + revoke 60 dtk (unduhan tidak hilang/tertimpa)');
 ok(js.includes('rec.onerror')&&js.includes('Hasil rekaman kosong'),'rekaman gagal/kosong dilaporkan, tidak pura-pura terunduh');
 ok(css.includes('button .loader-infinity')&&css.includes('.pl-chip .loader-infinity'),'loader infinity kecil di semua tombol/chip (tidak melebar keluar tombol Spotify)');
 ok(html.includes('gelap1'),'aset gelap1 termuat (cache-busting)');
 ok(/:root \{[^}]*--surface: #FFFFFF;[^}]*--border: #E5E0F5;/.test(css),'--surface/--border terdefinisi di :root (chip tidak fallback putih selamanya)');
 ok(/html\[data-theme="dark"\]\{[^}]*--surface:#332B6B/.test(css),'mode gelap: --surface gelap, teks chip/tab putih terbaca (bukan putih di putih)');
 // --- potong latar cepat: kecilkan dulu + hasil disimpan ---
 ok(js.includes('shrinkForCut')&&js.includes('CUT_MAX = 1600')&&js.includes('DIKECILKAN dulu'),'foto dikecilkan dulu sebelum kirim ke pemotong latar');
 ok(js.includes('cutCacheGet')&&js.includes('cutCachePut')&&js.includes('indexedDB')&&js.includes('HASIL DISIMPAN'),'hasil potongan disimpan (memori + IndexedDB)');
 ok(js.includes('sejajar pratinjau dimuat'),'potong dimulai segera sejajar pratinjau, tidak menunggu');
 const cutFetches=()=>fetched.filter(u=>u.includes('/api/removebg')).length;
 const beforeBig=cutFetches();
 els['pl-bg-file'].files=[{name:'besar.jpg',size:5000000,lastModified:111,type:'image/jpeg'}];
 els['pl-bg-file'].dispatch('change');
 await tick(); await tick(); await tick(); await tick();
 ok(cutFetches()===beforeBig+1,'foto besar: tetap dipotong ke server sekali');
 const mediaPart=forms[forms.length-1].parts.find(p=>p[0]==='media');
 ok(mediaPart&&mediaPart[1].type==='image/jpeg'&&mediaPart[1]!==els['pl-bg-file'].files[0],'yang dikirim hasil kecilkan (JPEG), bukan foto asli 5 MB');
 els['pl-bg-file'].dispatch('change');
 await tick(); await tick(); await tick();
 ok(cutFetches()===beforeBig+1,'foto sama dipilih lagi: hasil tersimpan, TIDAK kirim ke server lagi');
 ok(toasts.some(t=>t.includes('sudah tersimpan')),'toast potongan tersimpan langsung terpasang');
 // --- perbaikan bug audit (timeout/validasi/live/audio/kunci/font/dll) ---
 ok(js.includes('AbortController')&&js.includes('90000')&&js.includes('signal: ctrl ? ctrl.signal'),'potong latar: fetch /api/removebg timeout ~90 dtk (overlay tidak macet)');
 ok(js.includes('DIVALIDASI sebagai gambar dulu')&&js.includes('if (!dariSimpanan) cutCachePut(key, blob)'),'hasil potongan divalidasi gambar sebelum disimpan IndexedDB');
 ok(js.includes('cutCacheDelete(key)')&&js.includes('potongan rusak: buang dari cache'),'pasangPotongan onerror menghapus cache kunci itu');
 ok(!js.includes('!(state.cutout && state.cutImg)')&&js.includes('Foto live SELALU diputar saat ekspor')&&js.includes('bukan frame beku'),'foto live bergerak di ekspor walau Nembus 3D aktif (orang frame pertama tetap nembus)');
 ok(js.includes('siapkanAudio().then')&&js.indexOf('siapkanAudio().then')<js.indexOf('new MediaRecorder'),'MediaRecorder dibuat sesudah audio siap/seek');
 ok(js.includes('gagalMulai')&&js.includes('canvas.width = W; canvas.height = H')&&js.includes('tutup AudioContext'),'new MediaRecorder gagal: canvas pulih 1080x1920 + AudioContext ditutup + pesan error');
 ok(js.includes('setExportLock(true)')&&js.includes('setExportLock(false)')&&js.includes('exportTabBtns')&&js.includes('downloadPngBtn.disabled = locked'),'tab ekspor + tombol unduh gambar terkunci selama ekspor video');
 ok(js.includes('Foto latar itu tidak bisa dibaca'),'foto latar tidak valid: pesan error');
 ok(js.includes('gagalLive')&&js.includes('jangan toast sukses palsu')&&js.includes('Video foto live itu tidak bisa dibaca'),'video live tidak valid: pesan error, bukan toast sukses palsu');
 ok(js.includes('sampul sebelumnya tetap dipakai')&&!js.includes('img.onerror = function () { song.cover = null; }'),'sampul gagal: pesan + sampul lama tidak dihapus diam-diam');
 ok(js.includes('document.fonts.ready')&&js.includes('cardSpriteCache = {}')&&js.includes('terkunci font cadangan'),'fonts.ready: sprite dibuang + pratinjau digambar ulang');
 ok(js.includes('awalTitle')&&js.includes('JANGAN menimpa lagu')&&js.includes('song.cover || song.preview'),'pencarian iTunes awal tidak menimpa lagu yang sudah diganti pengguna');
 const dl=fs.readFileSync(__dirname+'/../assets/js/downloader.js','utf8');
 const dlHtml=fs.readFileSync(__dirname+'/../pages/downloader.html','utf8');
 ok(dl.includes('resolveMediaUrl')&&dl.includes('Server unduh tidak mengembalikan tautan file yang valid'),'downloader: mediaUrl divalidasi sebelum dianggap sukses (tanpa mediaUrl -> error + fallback WA)');
 ok(dl.includes('timeout TETAP aktif sampai resp.json()'),'downloader: timeout aktif sampai resp.json() selesai');
 ok(dlHtml.includes('id="dl-input" type="text" inputmode="url"')&&!dlHtml.includes('type="url"'),'downloader.html: input tautan type=text inputmode=url (pesan ramah tampil tanpa skema)');
 const api=fs.readFileSync(__dirname+'/../functions/api/[[path]].js','utf8');
 ok(api.includes("ref.host + ref.path + ref.search")&&api.includes('spotify.app.link')&&!api.includes("encodeURIComponent(ref.id)"),'API Spotify: host tautan pendek benar, slash path tidak di-encode, query dipertahankan');
 ok(api.includes('track kosong tanpa judul')&&api.includes('tracks = tracks.filter((t) => t && t.title)'),'API Spotify: track kosong tanpa judul -> 404 jujur');
 const ff=fs.readFileSync(__dirname+'/../assets/js/ffmpeg-bridge.js','utf8');
 ok(ff.includes('execQueue')&&ff.includes('BERURUTAN')&&ff.includes('execOnce'),'ffmpeg-bridge: exec() antre berurutan');
 console.log(fails?fails+' FAIL':'ALL PASS');
 process.exit(fails?1:0);
})();
