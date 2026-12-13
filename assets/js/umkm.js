/* StikerKu Creator Studio — Template Promosi UMKM (100% client-side) */
(function(){
'use strict';
var TEMPLATES=[
 {id:'kuliner-1',cat:'Kuliner/Warung',name:'Warung Ceria',free:true,bg:'#FFF3D6',accent:'#E85D04',dark:'#3D1D00',style:'top'},
 {id:'kuliner-2',cat:'Kuliner/Warung',name:'Kuliner Malam',free:false,bg:'#1B1035',accent:'#FFC531',dark:'#FFFFFF',style:'bottom'},
 {id:'fashion-1',cat:'Fashion',name:'Butik Lembut',free:true,bg:'#FDE7F3',accent:'#C2185B',dark:'#4A1030',style:'top'},
 {id:'fashion-2',cat:'Fashion',name:'Fashion Bold',free:false,bg:'#111111',accent:'#FFD60A',dark:'#FFFFFF',style:'side'},
 {id:'jasa-1',cat:'Jasa',name:'Jasa Terpercaya',free:true,bg:'#E3F2FD',accent:'#1565C0',dark:'#0D2B4D',style:'top'},
 {id:'jasa-2',cat:'Jasa',name:'Jasa Pro',free:false,bg:'#0F2E2E',accent:'#2DD4BF',dark:'#FFFFFF',style:'bottom'},
 {id:'online-1',cat:'Toko Online',name:'Olshop Ungu',free:true,bg:'#EFE9FF',accent:'#7C3AED',dark:'#2A1454',style:'top'},
 {id:'online-2',cat:'Toko Online',name:'Olshop Segar',free:false,bg:'#E8FDF0',accent:'#00A651',dark:'#06351B',style:'side'},
 {id:'diskon-1',cat:'Promo Diskon',name:'Sale Merah',free:false,bg:'#D90429',accent:'#FFC531',dark:'#FFFFFF',style:'bottom'},
 {id:'diskon-2',cat:'Promo Diskon',name:'Flash Sale',free:false,bg:'#FFC531',accent:'#D90429',dark:'#3D1D00',style:'top'},
 {id:'katalog-1',cat:'Katalog Harga',name:'Katalog Bersih',free:false,bg:'#FFFFFF',accent:'#7C3AED',dark:'#1B1035',style:'side'},
 {id:'katalog-2',cat:'Katalog Harga',name:'Katalog Kayu',free:false,bg:'#F5E6CC',accent:'#8D5524',dark:'#3B2410',style:'top'}
];
var state={tpl:TEMPLATES[0],img:null,size:'feed',imgUrl:null};
function $(id){return document.getElementById(id);}
/* Global Premium yang benar adalah window.StikerPremium (premium.js).
 * Dulu tertulis StikerKuPremium sehingga pengguna Premium tidak pernah
 * dikenali: template Premium selalu terkunci & watermark selalu tampil. */
function isPremium(){try{return !!(window.StikerPremium&&window.StikerPremium.isPremium());}catch(e){return false;}}
function toast(type,msg){try{if(window.StikerUI)window.StikerUI.toast(type,msg);}catch(e){}}
function setFont(ctx,weight,size){ctx.font=weight+' '+size+'px "Plus Jakarta Sans",sans-serif';}
/* Kecilkan font sampai teks muat maxW (nama/harga/WA panjang tidak keluar kanvas). */
function fitFont(ctx,text,weight,size,maxW,minSize){
 var s=size;setFont(ctx,weight,s);
 while(s>(minSize||24)&&ctx.measureText(text).width>maxW){s-=4;setFont(ctx,weight,s);}
 return s;}
function wrap(ctx,text,x,y,maxW,lh,maxLines){var words=String(text||'').split(/\s+/),line='',lines=[];
 for(var i=0;i<words.length;i++){var w=words[i];
  /* Kata tunggal lebih lebar dari kanvas: potong per karakter. */
  while(ctx.measureText(w).width>maxW&&w.length>1){
   var cut=w.length-1;while(cut>1&&ctx.measureText(w.slice(0,cut)).width>maxW)cut--;
   if(line){lines.push(line);line='';}lines.push(w.slice(0,cut));w=w.slice(cut);}
  var t=line?line+' '+w:w;
  if(ctx.measureText(t).width>maxW&&line){lines.push(line);line=w;}else line=t;}
 if(line)lines.push(line);lines=lines.slice(0,maxLines||3);
 lines.forEach(function(l,i){ctx.fillText(l,x,y+i*lh);});return lines.length*lh;}
function drawCover(ctx,img,x,y,w,h){var s=Math.max(w/img.width,h/img.height),dw=img.width*s,dh=img.height*s;
 ctx.save();ctx.beginPath();ctx.rect(x,y,w,h);ctx.clip();ctx.drawImage(img,x+(w-dw)/2,y+(h-dh)/2,dw,dh);ctx.restore();}
/* roundRect belum ada di Safari lama (<16): fallback rect biasa. */
function pill(ctx,x,y,w,h,r){ctx.beginPath();
 if(ctx.roundRect){ctx.roundRect(x,y,w,h,r);return;}
 ctx.rect(x,y,w,h);}
function render(){
 var c=$('um-canvas');if(!c)return;
 var story=state.size==='story';
 var W=1080,H=story?1920:1080;c.width=W;c.height=H;
 var ctx=c.getContext('2d'),t=state.tpl;
 var nama=$('um-nama').value||'Nama Usaha',judul=$('um-judul').value||'Promo Spesial Hari Ini!',
  harga=$('um-harga').value||'',coret=$('um-coret').value||'',diskon=$('um-diskon').value||'',wa=$('um-wa').value||'';
 ctx.fillStyle=t.bg;ctx.fillRect(0,0,W,H);
 ctx.fillStyle=t.accent;ctx.beginPath();ctx.arc(W,0,W*0.42,0,7);ctx.fill();
 ctx.globalAlpha=.18;ctx.beginPath();ctx.arc(0,H,W*0.35,0,7);ctx.fill();ctx.globalAlpha=1;
 /* Tata letak dijamin muat (audit 13 Des): dulu foto 520px di feed
  * mendorong harga coret/harga keluar kanvas (y>1080) dan tombol WA
  * menimpa judul. Sekarang ruang teks dipesan tetap di bawah foto. */
 var photoY=story?190:150;
 var photoH=story?(t.style==='bottom'?940:980):(t.style==='bottom'?400:380);
 var photoX=t.style==='side'?150:60,photoW=t.style==='side'?W-300:W-120;
 if(state.img){drawCover(ctx,state.img,photoX,photoY,photoW,photoH);}
 else{ctx.fillStyle='rgba(0,0,0,.08)';ctx.fillRect(photoX,photoY,photoW,photoH);
  ctx.fillStyle=t.dark;setFont(ctx,700,44);ctx.textAlign='center';
  ctx.fillText('📷 Foto produkmu di sini',W/2,photoY+photoH/2);}
 ctx.textAlign='center';ctx.fillStyle=t.dark;
 var namaTxt=nama.toUpperCase().slice(0,40);
 fitFont(ctx,namaTxt,800,54,W-160,30);
 ctx.fillText(namaTxt,W/2,story?125:105);
 var ty=photoY+photoH+(story?105:80);
 var judulSize=story?76:64,judulLh=story?90:76;
 setFont(ctx,800,judulSize);
 ty+=wrap(ctx,judul,W/2,ty,W-160,judulLh,2);
 if(coret){var coretTxt=coret.slice(0,20);
  fitFont(ctx,coretTxt,600,story?48:42,W-240,28);ctx.globalAlpha=.65;
  var cw=ctx.measureText(coretTxt).width;ctx.fillText(coretTxt,W/2,ty+6);
  ctx.strokeStyle=t.accent;ctx.lineWidth=6;ctx.beginPath();
  ctx.moveTo(W/2-cw/2,ty-10);ctx.lineTo(W/2+cw/2,ty-10);ctx.stroke();ctx.globalAlpha=1;ty+=story?66:56;}
 if(harga){ctx.fillStyle=t.accent;var hargaTxt=harga.slice(0,20);
  fitFont(ctx,hargaTxt,800,story?96:80,W-160,40);
  ctx.fillText(hargaTxt,W/2,ty+(story?78:66));ty+=story?118:96;}
 if(wa){ctx.fillStyle='#25D366';var label='💬 Order: '+wa.slice(0,20);
  fitFont(ctx,label,800,46,W-220,28);
  var bw=Math.min(W-120,ctx.measureText(label).width+90);
  var pillY=H-(story?210:150);
  pill(ctx,W/2-bw/2,pillY,bw,84,42);ctx.fill();
  ctx.fillStyle='#06351B';ctx.fillText(label,W/2,pillY+56);}
 if(diskon){ctx.save();ctx.translate(W-190,story?320:270);ctx.rotate(.25);
  ctx.fillStyle=t.accent;ctx.beginPath();ctx.arc(0,0,125,0,7);ctx.fill();
  ctx.fillStyle='#fff';fitFont(ctx,diskon.slice(0,8),800,58,210,30);
  ctx.fillText(diskon.slice(0,8),0,20);ctx.restore();}
 if(!isPremium()){ctx.fillStyle='rgba(0,0,0,.45)';setFont(ctx,700,34);
  ctx.textAlign='right';ctx.fillText('Dibuat di StikerKu.id',W-40,H-36);}
}
function buildTemplates(){
 var box=$('um-templates');box.innerHTML='';
 TEMPLATES.forEach(function(t){
  var b=document.createElement('button');b.type='button';b.className='um-tpl'+(t===state.tpl?' active':'');
  b.setAttribute('aria-pressed',t===state.tpl?'true':'false');
  b.innerHTML='<span class="um-swatch" style="background:'+t.bg+';border-color:'+t.accent+'"></span>'+
   '<strong>'+t.name+'</strong><small>'+t.cat+(t.free?' · Gratis':' · ⭐ Premium')+'</small>';
  b.onclick=function(){
   if(!t.free&&!isPremium()){$('um-lock').hidden=false;$('um-lock').scrollIntoView({behavior:'smooth'});return;}
   $('um-lock').hidden=true;
   state.tpl=t;buildTemplates();render();};
  box.appendChild(b);});
}
function download(type){
 var c=$('um-canvas');
 if(type==='sticker'){var s=document.createElement('canvas');s.width=s.height=512;
  var x=s.getContext('2d');
  /* Seluruh poster dimuat utuh (letterbox warna template): dulu story
   * dipotong kotak atas sehingga harga & nomor WA hilang dari stiker. */
  x.fillStyle=state.tpl.bg;x.fillRect(0,0,512,512);
  var sc=Math.min(512/c.width,512/c.height),dw=c.width*sc,dh=c.height*sc;
  x.drawImage(c,(512-dw)/2,(512-dh)/2,dw,dh);
  s.toBlob(function(b){
   if(!b){toast('error','Gagal membuat stiker. Coba unduh PNG saja ya.');return;}
   /* Safari lama membalas PNG walau diminta WebP: nama ikut isi asli. */
   save(b,b.type==='image/webp'?'stiker-promo-umkm.webp':'stiker-promo-umkm.png');
  },'image/webp',.9);return;}
 c.toBlob(function(b){
  if(!b){toast('error','Gagal membuat poster. Coba lagi sebentar ya.');return;}
  save(b,'poster-promo-umkm-'+state.size+'.png');},'image/png');
}
function save(blob,name){var a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;
 document.body.appendChild(a);a.click();a.remove();
 setTimeout(function(){URL.revokeObjectURL(a.href);},4000);}
function setSize(size){state.size=size;
 $('um-size-feed').setAttribute('aria-pressed',size==='feed'?'true':'false');
 $('um-size-story').setAttribute('aria-pressed',size==='story'?'true':'false');
 render();}
function init(){
 buildTemplates();setSize('feed');
 ['um-nama','um-judul','um-harga','um-coret','um-diskon','um-wa'].forEach(function(id){
  $(id).addEventListener('input',render);});
 $('um-file').addEventListener('change',function(e){var f=e.target.files[0];if(!f)return;
  if(f.type&&f.type.indexOf('image/')!==0){toast('error','Berkas itu bukan gambar. Pilih foto produk ya.');e.target.value='';return;}
  if(f.size>20*1024*1024){toast('error','Foto terlalu besar (maks 20 MB). Pakai foto yang lebih kecil ya.');e.target.value='';return;}
  var url=URL.createObjectURL(f),img=new Image();
  img.onload=function(){if(state.imgUrl)URL.revokeObjectURL(state.imgUrl);
   state.imgUrl=url;state.img=img;render();};
  img.onerror=function(){URL.revokeObjectURL(url);
   toast('error','Foto tidak bisa dibaca. Coba foto lain ya.');};
  img.src=url;});
 $('um-size-feed').onclick=function(){setSize('feed');};
 $('um-size-story').onclick=function(){setSize('story');};
 $('um-dl-png').onclick=function(){download('png');};
 $('um-dl-sticker').onclick=function(){download('sticker');};
 document.addEventListener('stikerku:premium-changed',function(){
  if(isPremium())$('um-lock').hidden=true;buildTemplates();render();});
 /* Font poster mungkin belum termuat saat render pertama: gambar ulang
  * sesudah font siap agar pratinjau & unduhan tidak memakai font cadangan. */
 if(document.fonts&&document.fonts.ready)document.fonts.ready.then(render);
}
document.addEventListener('DOMContentLoaded',init);
window.StikerKuUMKM={templates:TEMPLATES};
})();
