/* StikerKu Creator Studio — Template Promosi UMKM (100% client-side)
 * Redesain 13 Des 2026 meniru GAYA poster UMKM referensi Kholi:
 * tipografi raksasa memenuhi poster, foto produk jadi pahlawan,
 * badge harga bulat mencolok, latar pekat kontras, ornamen vektor
 * sendiri (daun/bintang/biji kopi), pita tagline, footer WA besar.
 * Bukan menyalin karya/brand/foto orang. */
(function(){
'use strict';
var TEMPLATES=[
 {id:'kuliner-1',cat:'Kuliner/Warung',name:'Geprek Merah',free:true,layout:'geprek',bg:'#C8102E',bg2:'#8F0A20',accent:'#FFC531',ink:'#FFF6E5',dark:'#4A020E'},
 {id:'kuliner-2',cat:'Kuliner/Warung',name:'Kuliner Malam',free:false,layout:'malam',bg:'#170B33',bg2:'#2A1454',accent:'#FFC531',ink:'#FFFFFF',dark:'#170B33'},
 {id:'fashion-1',cat:'Fashion',name:'Butik Lembut',free:true,layout:'butik',bg:'#FFF1E6',bg2:'#FBD9C8',accent:'#C2185B',ink:'#4A1030',dark:'#4A1030'},
 {id:'fashion-2',cat:'Fashion',name:'Fashion Bold',free:false,layout:'bold',bg:'#111111',bg2:'#232323',accent:'#FFD60A',ink:'#FFFFFF',dark:'#111111'},
 {id:'jasa-1',cat:'Jasa',name:'Jasa Terpercaya',free:true,layout:'jasa',bg:'#0B4F9E',bg2:'#073A75',accent:'#FFC531',ink:'#FFFFFF',dark:'#06294F'},
 {id:'jasa-2',cat:'Jasa',name:'Jasa Pro',free:false,layout:'pro',bg:'#062B2B',bg2:'#0B3D3A',accent:'#2DD4BF',ink:'#FFFFFF',dark:'#04201F'},
 {id:'online-1',cat:'Toko Online',name:'Olshop Ungu',free:true,layout:'olshop',bg:'#5B21B6',bg2:'#3B1478',accent:'#FFC531',ink:'#FFFFFF',dark:'#2A0E57'},
 {id:'online-2',cat:'Toko Online',name:'Segar Manis',free:false,layout:'segar',bg:'#FFF8E7',bg2:'#149A4C',accent:'#0E8A43',ink:'#0B5C2C',dark:'#06351B'},
 {id:'diskon-1',cat:'Promo Diskon',name:'Menu Merah',free:false,layout:'menu',bg:'#B3001B',bg2:'#7F0013',accent:'#FFC531',ink:'#FFF6E5',dark:'#4A020E'},
 {id:'diskon-2',cat:'Promo Diskon',name:'Mentai Kuning',free:false,layout:'mentai',bg:'#FFB800',bg2:'#FF9500',accent:'#191919',ink:'#191919',dark:'#191919'},
 {id:'katalog-1',cat:'Katalog Harga',name:'Kopi Cokelat',free:false,layout:'kopi',bg:'#6B3A12',bg2:'#4A2708',accent:'#FFC531',ink:'#FFF6E5',dark:'#2E1804'},
 {id:'katalog-2',cat:'Katalog Harga',name:'Snack Stall',free:false,layout:'snack',bg:'#FFF3D6',bg2:'#FFE3A3',accent:'#E85D04',ink:'#7A2E00',dark:'#4A1D00'}
];
var state={tpl:TEMPLATES[0],img:null,size:'feed',imgUrl:null};
function $(id){return document.getElementById(id);}
/* Global Premium yang benar adalah window.StikerPremium (premium.js). */
function isPremium(){try{return !!(window.StikerPremium&&window.StikerPremium.isPremium());}catch(e){return false;}}
function toast(type,msg){try{if(window.StikerUI)window.StikerUI.toast(type,msg);}catch(e){}}
var ANTON='"Anton","Plus Jakarta Sans",sans-serif';
var FRED='"Fredoka","Plus Jakarta Sans",sans-serif';
var JKT='"Plus Jakarta Sans",sans-serif';
var SCRIPT='"Pacifico","Plus Jakarta Sans",cursive';
function F(ctx,fam,weight,size){ctx.font=weight+' '+Math.round(size)+'px '+fam;}
function fit(ctx,text,fam,weight,size,maxW,minSize){
 var s=size;F(ctx,fam,weight,s);
 while(s>(minSize||20)&&ctx.measureText(text).width>maxW){s-=3;F(ctx,fam,weight,s);}
 return s;}
/* Pecah teks jadi baris-baris yang muat maxW pada ukuran font saat ini. */
function wrapLines(ctx,text,maxW,maxLines){
 var words=String(text||'').trim().split(/\s+/).filter(Boolean),lines=[],line='';
 for(var i=0;i<words.length;i++){var w=words[i];
  while(ctx.measureText(w).width>maxW&&w.length>1){
   var cut=w.length-1;while(cut>1&&ctx.measureText(w.slice(0,cut)).width>maxW)cut--;
   if(line){lines.push(line);line='';}lines.push(w.slice(0,cut));w=w.slice(cut);}
  var t=line?line+' '+w:w;
  if(ctx.measureText(t).width>maxW&&line){lines.push(line);line=w;}else line=t;}
 if(line)lines.push(line);
 return lines.slice(0,maxLines||4);}
/* Judul raksasa: cari ukuran font terbesar agar semua baris muat
 * maxW x maxH, gambar rata align dari y (baseline baris pertama).
 * Mengembalikan tinggi total terpakai. */
function bigTitle(ctx,text,x,y,maxW,maxH,align,color,fam,weight,maxSize,shadow){
 var txt=String(text||'').toUpperCase();
 var size=maxSize,lines=[],lh=0;
 while(size>28){
  F(ctx,fam,weight,size);lines=wrapLines(ctx,txt,maxW,4);lh=size*0.98;
  var widest=0;lines.forEach(function(l){widest=Math.max(widest,ctx.measureText(l).width);});
  if(widest<=maxW&&lines.length*lh<=maxH)break;
  size-=6;}
 F(ctx,fam,weight,size);ctx.textAlign=align;ctx.textBaseline='alphabetic';
 lines.forEach(function(l,i){
  if(shadow){ctx.fillStyle=shadow;ctx.fillText(l,x+size*0.045,y+i*lh+size*0.055);}
  ctx.fillStyle=color;ctx.fillText(l,x,y+i*lh);});
 return lines.length*lh;}
function rr(ctx,x,y,w,h,r){ctx.beginPath();
 if(ctx.roundRect){ctx.roundRect(x,y,w,h,r);return;}
 ctx.moveTo(x+r,y);ctx.arcTo(x+w,y,x+w,y+h,r);ctx.arcTo(x+w,y+h,x,y+h,r);
 ctx.arcTo(x,y+h,x,y,r);ctx.arcTo(x,y,x+w,y,r);ctx.closePath();}
function shapePath(ctx,shape,x,y,w,h){
 ctx.beginPath();
 if(shape==='circle'||shape==='oval'){ctx.ellipse(x+w/2,y+h/2,w/2,h/2,0,0,7);}
 else if(shape==='arch'){var r=w/2;
  ctx.moveTo(x,y+h);ctx.lineTo(x,y+r);ctx.arc(x+r,y+r,r,Math.PI,0);
  ctx.lineTo(x+w,y+h);ctx.closePath();}
 else if(shape==='round'){rr(ctx,x,y,w,h,Math.min(48,w/6));}
 else{ctx.rect(x,y,w,h);}}
function drawCover(ctx,img,x,y,w,h){var s=Math.max(w/img.width,h/img.height),dw=img.width*s,dh=img.height*s;
 ctx.drawImage(img,x+(w-dw)/2,y+(h-dh)/2,dw,dh);}
/* Foto produk besar jadi pahlawan; tanpa foto tampil placeholder
 * berpola yang tetap terlihat seperti poster, bukan kartu kosong. */
function photo(ctx,d,x,y,w,h,shape,border,borderW){
 var t=d.t;
 ctx.save();
 if(borderW){ctx.save();ctx.translate(0,10);shapePath(ctx,shape,x,y,w,h);
  ctx.fillStyle='rgba(0,0,0,.28)';ctx.fill();ctx.restore();}
 shapePath(ctx,shape,x,y,w,h);ctx.clip();
 if(state.img){drawCover(ctx,state.img,x,y,w,h);}
 else{
  var g=ctx.createLinearGradient(x,y,x+w,y+h);
  g.addColorStop(0,t.accent);g.addColorStop(1,t.bg2);
  ctx.fillStyle=g;ctx.fillRect(x,y,w,h);
  ctx.globalAlpha=.22;ctx.fillStyle='#FFFFFF';
  for(var i=0;i<7;i++){ctx.beginPath();
   ctx.arc(x+w*(0.12+0.13*i),y+h*(i%2?0.24:0.72),Math.min(w,h)*0.11,0,7);ctx.fill();}
  ctx.globalAlpha=1;ctx.fillStyle='rgba(255,255,255,.95)';ctx.textAlign='center';
  fit(ctx,'📷 FOTO PRODUKMU',FRED,600,Math.min(58,w/8),w-70,26);
  ctx.fillText('📷 FOTO PRODUKMU',x+w/2,y+h/2+8);
  F(ctx,JKT,700,Math.min(34,w/14));ctx.globalAlpha=.9;
  ctx.fillText('unggah foto biar posternya hidup',x+w/2,y+h/2+58);ctx.globalAlpha=1;}
 ctx.restore();
 if(borderW){shapePath(ctx,shape,x,y,w,h);ctx.strokeStyle=border;ctx.lineWidth=borderW;ctx.stroke();}}
function sparkle(ctx,x,y,r,color){ctx.save();ctx.translate(x,y);ctx.fillStyle=color;ctx.beginPath();
 for(var i=0;i<8;i++){var a=i*Math.PI/4,rad=i%2?r*0.32:r;
  var px=Math.cos(a)*rad,py=Math.sin(a)*rad;
  if(i===0)ctx.moveTo(px,py);else ctx.lineTo(px,py);}
 ctx.closePath();ctx.fill();ctx.restore();}
function leaf(ctx,x,y,s,rot,color){ctx.save();ctx.translate(x,y);ctx.rotate(rot);
 ctx.fillStyle=color;ctx.beginPath();ctx.moveTo(0,-s);
 ctx.quadraticCurveTo(s*0.9,-s*0.2,0,s);ctx.quadraticCurveTo(-s*0.9,-s*0.2,0,-s);
 ctx.fill();ctx.strokeStyle='rgba(0,0,0,.25)';ctx.lineWidth=3;
 ctx.beginPath();ctx.moveTo(0,-s*0.85);ctx.lineTo(0,s*0.85);ctx.stroke();ctx.restore();}
function bean(ctx,x,y,s,rot,color){ctx.save();ctx.translate(x,y);ctx.rotate(rot);
 ctx.fillStyle=color;ctx.beginPath();ctx.ellipse(0,0,s*0.72,s,0,0,7);ctx.fill();
 ctx.strokeStyle='rgba(0,0,0,.45)';ctx.lineWidth=s*0.14;ctx.beginPath();
 ctx.moveTo(0,-s*0.92);ctx.quadraticCurveTo(s*0.42,0,0,s*0.92);ctx.stroke();ctx.restore();}
function dots(ctx,x,y,w,h,gap,r,color,alpha){ctx.save();ctx.globalAlpha=alpha;ctx.fillStyle=color;
 for(var yy=y;yy<y+h;yy+=gap)for(var xx=x;xx<x+w;xx+=gap){
  ctx.beginPath();ctx.arc(xx,yy,r,0,7);ctx.fill();}
 ctx.restore();}
function rays(ctx,cx,cy,r,color,alpha){ctx.save();ctx.globalAlpha=alpha;ctx.fillStyle=color;
 for(var i=0;i<24;i+=2){var a1=i*Math.PI/12,a2=(i+1)*Math.PI/12;
  ctx.beginPath();ctx.moveTo(cx,cy);
  ctx.lineTo(cx+Math.cos(a1)*r,cy+Math.sin(a1)*r);
  ctx.lineTo(cx+Math.cos(a2)*r,cy+Math.sin(a2)*r);ctx.closePath();ctx.fill();}
 ctx.restore();}
function waves(ctx,W,y,h,color,alpha){ctx.save();ctx.globalAlpha=alpha;ctx.fillStyle=color;
 ctx.beginPath();ctx.moveTo(0,y);
 for(var x=0;x<=W;x+=20)ctx.lineTo(x,y+Math.sin(x/130)*26);
 ctx.lineTo(W,y+h);ctx.lineTo(0,y+h);ctx.closePath();ctx.fill();ctx.restore();}
/* Pita tagline ala poster geprek/dimsum. */
function ribbon(ctx,cx,y,w,h,fill,text,textColor){
 ctx.save();ctx.translate(cx,y);
 ctx.fillStyle='rgba(0,0,0,.25)';
 ctx.beginPath();ctx.moveTo(-w/2-34,10);ctx.lineTo(-w/2+8,10);ctx.lineTo(-w/2+8,h-6);
 ctx.lineTo(-w/2-34,h-6);ctx.lineTo(-w/2-8,h/2);ctx.closePath();ctx.fill();
 ctx.beginPath();ctx.moveTo(w/2+34,10);ctx.lineTo(w/2-8,10);ctx.lineTo(w/2-8,h-6);
 ctx.lineTo(w/2+34,h-6);ctx.lineTo(w/2+8,h/2);ctx.closePath();ctx.fill();
 ctx.fillStyle=fill;rr(ctx,-w/2,0,w,h,14);ctx.fill();
 ctx.fillStyle=textColor;ctx.textAlign='center';
 fit(ctx,text,FRED,600,h*0.52,w-60,24);
 ctx.fillText(text,0,h*0.68);ctx.restore();}
/* Badge harga bulat mencolok dengan ring putus-putus. */
function priceBadge(ctx,cx,cy,r,fill,ring,textColor,main,sub,rot){
 ctx.save();ctx.translate(cx,cy);ctx.rotate(rot||0);
 ctx.fillStyle='rgba(0,0,0,.3)';ctx.beginPath();ctx.arc(6,10,r,0,7);ctx.fill();
 ctx.fillStyle=fill;ctx.beginPath();ctx.arc(0,0,r,0,7);ctx.fill();
 ctx.strokeStyle=ring;ctx.lineWidth=5;ctx.setLineDash([12,10]);
 ctx.beginPath();ctx.arc(0,0,r-14,0,7);ctx.stroke();ctx.setLineDash([]);
 ctx.fillStyle=textColor;ctx.textAlign='center';
 if(sub){F(ctx,JKT,800,r*0.26);ctx.fillText(sub,0,-r*0.34);}
 fit(ctx,main,ANTON,400,r*(sub?0.62:0.72),r*1.66,30);
 ctx.fillText(main,0,r*(sub?0.34:0.26));ctx.restore();}
function starBadge(ctx,cx,cy,r,fill,textColor,main,sub){
 ctx.save();ctx.translate(cx,cy);ctx.rotate(-0.18);ctx.fillStyle=fill;ctx.beginPath();
 for(var i=0;i<24;i++){var a=i*Math.PI/12,rad=i%2?r*0.8:r;
  var px=Math.cos(a)*rad,py=Math.sin(a)*rad;
  if(i===0)ctx.moveTo(px,py);else ctx.lineTo(px,py);}
 ctx.closePath();ctx.fill();ctx.fillStyle=textColor;ctx.textAlign='center';
 if(sub){F(ctx,JKT,800,r*0.24);ctx.fillText(sub,0,-r*0.3);}
 fit(ctx,main,ANTON,400,r*0.6,r*1.5,28);ctx.fillText(main,0,r*0.32);ctx.restore();}
/* Harga coret dicoret miring di dekat badge/harga. */
function coretText(ctx,text,x,y,size,color,align){
 if(!text)return;ctx.save();ctx.textAlign=align||'center';ctx.globalAlpha=.85;
 fit(ctx,text,JKT,700,size,420,26);ctx.fillStyle=color;
 ctx.fillText(text,x,y);
 var w=ctx.measureText(text).width;
 var sx=align==='left'?x:(align==='right'?x-w:x-w/2);
 ctx.strokeStyle=color;ctx.lineWidth=6;ctx.beginPath();
 ctx.moveTo(sx-6,y-size*0.28);ctx.lineTo(sx+w+6,y-size*0.42);ctx.stroke();
 ctx.restore();}
/* Footer WA besar di dasar poster. */
function waFooter(ctx,d,barColor,textColor){
 var W=d.W,H=d.H,h=d.story?118:100;
 ctx.fillStyle=barColor;ctx.fillRect(0,H-h,W,h);
 if(!d.wa){ctx.fillStyle=textColor;ctx.textAlign='center';
  fit(ctx,d.nama.toUpperCase(),ANTON,400,52,W-160,28);
  ctx.fillText(d.nama.toUpperCase(),W/2,H-h/2+18);return;}
 ctx.fillStyle='#25D366';ctx.beginPath();ctx.arc(84,H-h/2,36,0,7);ctx.fill();
 ctx.fillStyle='#FFFFFF';ctx.textAlign='center';F(ctx,JKT,800,40);
 ctx.fillText('☎',84,H-h/2+14);
 ctx.fillStyle=textColor;ctx.textAlign='left';
 var label='PESAN SEKARANG  '+d.wa;
 fit(ctx,label,ANTON,400,58,W-210,30);
 ctx.fillText(label,142,H-h/2+20);}
function bgGrad(ctx,d){var g=ctx.createLinearGradient(0,0,0,d.H);
 g.addColorStop(0,d.t.bg);g.addColorStop(1,d.t.bg2);
 ctx.fillStyle=g;ctx.fillRect(0,0,d.W,d.H);}
function namaPill(ctx,d,cx,y,fill,textColor){
 var txt=d.nama.toUpperCase();ctx.save();ctx.textAlign='center';
 fit(ctx,txt,JKT,800,40,640,24);
 var w=ctx.measureText(txt).width+76;
 ctx.fillStyle=fill;rr(ctx,cx-w/2,y-42,w,62,31);ctx.fill();
 ctx.fillStyle=textColor;ctx.fillText(txt,cx,y);ctx.restore();}
/* Badge utama: diskon bila diisi, selain itu harga promo. */
function mainBadge(ctx,d,cx,cy,r,fill,ring,textColor,rot){
 if(d.diskon)priceBadge(ctx,cx,cy,r,fill,ring,textColor,d.diskon,'DISKON',rot);
 else if(d.harga)priceBadge(ctx,cx,cy,r,fill,ring,textColor,d.harga,'CUMA',rot);}
var LAYOUTS={
/* 1 Geprek Merah: judul bertumpuk raksasa, pita, foto lengkung besar. */
geprek:function(ctx,d){var W=d.W,H=d.H,t=d.t;bgGrad(ctx,d);
 dots(ctx,40,40,W-80,H-200,86,5,'#FFFFFF',.14);
 leaf(ctx,90,150,44,-.7,'rgba(255,197,49,.85)');leaf(ctx,W-90,210,38,.8,'rgba(255,197,49,.7)');
 sparkle(ctx,W-130,110,30,t.accent);sparkle(ctx,120,H*0.42,24,t.accent);
 namaPill(ctx,d,W/2,86,t.accent,t.dark);
 var th=bigTitle(ctx,d.judul,W/2,d.story?300:248,W-110,d.story?470:300,'center',t.ink,ANTON,400,d.story?215:152,'rgba(0,0,0,.35)');
 ribbon(ctx,W/2,(d.story?820:512),Math.min(760,W-260),72,'#FFF6E5','PEDASNYA NENDANG, HARGANYA BERSAHABAT',t.dark);
 var py=d.story?940:618,ph=H-py-(d.story?170:150);
 photo(ctx,d,56,py,W-112,ph,'arch','#FFF6E5',12);
 mainBadge(ctx,d,196,py+66,132,t.accent,'#FFFFFF',t.dark,-.12);
 coretText(ctx,d.coret,W-250,py-24,46,'#FFF6E5','center');
 waFooter(ctx,d,'rgba(0,0,0,.42)','#FFFFFF');},
/* 2 Kuliner Malam: tipografi raksasa di belakang foto lingkaran. */
malam:function(ctx,d){var W=d.W,H=d.H,t=d.t;bgGrad(ctx,d);
 dots(ctx,50,50,W-100,H-220,92,5,t.accent,.2);
 sparkle(ctx,110,180,34,t.accent);sparkle(ctx,W-120,300,26,'#FFFFFF');
 sparkle(ctx,W-160,H-330,30,t.accent);
 namaPill(ctx,d,W/2,86,'rgba(255,255,255,.14)','#FFFFFF');
 bigTitle(ctx,d.judul,W/2,d.story?330:282,W-90,d.story?560:300,'center','rgba(255,255,255,.92)',ANTON,400,d.story?230:155,'rgba(255,197,49,.35)');
 var pr=d.story?430:272,cy=d.story?1180:688;
 photo(ctx,d,W/2-pr,cy-pr,pr*2,pr*2,'circle',t.accent,14);
 mainBadge(ctx,d,W-215,cy-pr+70,138,t.accent,t.dark,t.dark,.14);
 coretText(ctx,d.coret,215,cy-pr+66,46,'#FFFFFF','center');
 ctx.fillStyle=t.accent;ctx.textAlign='center';
 fit(ctx,'BUKA TIAP HARI · SIAP ANTAR',FRED,600,44,W-200,26);
 if(d.story)ctx.fillText('BUKA TIAP HARI · SIAP ANTAR',W/2,H-190);
 waFooter(ctx,d,'rgba(0,0,0,.5)','#FFFFFF');},
/* 3 Butik Lembut: krem elegan, foto lengkung kanan, skrip nama. */
butik:function(ctx,d){var W=d.W,H=d.H,t=d.t;bgGrad(ctx,d);
 ctx.fillStyle='rgba(194,24,91,.1)';ctx.beginPath();ctx.arc(W-60,80,330,0,7);ctx.fill();
 ctx.beginPath();ctx.arc(30,H-240,260,0,7);ctx.fill();
 leaf(ctx,96,H-330,42,-.6,'rgba(194,24,91,.5)');sparkle(ctx,150,190,26,t.accent);
 var pw=d.story?640:520,px=W-pw-56,py=d.story?330:210,ph=H-py-(d.story?230:190);
 photo(ctx,d,px,py,pw,ph,'arch','#FFFFFF',12);
 ctx.fillStyle=t.accent;ctx.textAlign='left';
 fit(ctx,d.nama,SCRIPT,400,72,560,36);
 ctx.fillText(d.nama,64,d.story?210:170);
 bigTitle(ctx,d.judul,64,d.story?400:340,500,d.story?620:430,'left',t.ink,ANTON,400,d.story?150:128,null);
 coretText(ctx,d.coret,64,H-(d.story?470:360),48,t.ink,'left');
 if(d.harga){ctx.fillStyle=t.accent;ctx.textAlign='left';
  fit(ctx,d.harga,ANTON,400,104,470,44);
  ctx.fillText(d.harga,64,H-(d.story?360:262));}
 if(d.diskon)starBadge(ctx,d.story?190:452,d.story?H-620:252,104,t.accent,'#FFFFFF',d.diskon,'DISKON');
 waFooter(ctx,d,t.accent,'#FFFFFF');},
/* 4 Fashion Bold: hitam, pita kuning diagonal, foto tinggi kanan. */
bold:function(ctx,d){var W=d.W,H=d.H,t=d.t;bgGrad(ctx,d);
 ctx.save();ctx.translate(W/2,H/2);ctx.rotate(-0.32);
 ctx.fillStyle=t.accent;ctx.fillRect(-W,H*0.16,W*2,110);ctx.restore();
 dots(ctx,46,H-430,420,300,74,6,t.accent,.35);
 var pw=d.story?560:470,px=W-pw-48,py=d.story?300:170,ph=H-py-(d.story?220:180);
 photo(ctx,d,px,py,pw,ph,'round',t.accent,10);
 namaPill(ctx,d,300,92,t.accent,t.dark);
 bigTitle(ctx,d.judul,58,d.story?360:310,505,d.story?700:420,'left','#FFFFFF',ANTON,400,d.story?168:128,'rgba(255,214,10,.4)');
 coretText(ctx,d.coret,58,H-(d.story?500:380),48,'#FFFFFF','left');
 if(d.harga){ctx.fillStyle=t.accent;ctx.textAlign='left';
  fit(ctx,d.harga,ANTON,400,112,500,46);
  ctx.fillText(d.harga,58,H-(d.story?385:282));}
 if(d.diskon)starBadge(ctx,d.story?205:452,d.story?H-660:238,108,t.accent,t.dark,d.diskon,'DISKON');
 waFooter(ctx,d,t.accent,t.dark);},
/* 5 Jasa Terpercaya: biru pekat, judul besar, foto bawah, chip ceklis. */
jasa:function(ctx,d){var W=d.W,H=d.H,t=d.t;bgGrad(ctx,d);
 dots(ctx,44,44,W-88,420,84,5,'#FFFFFF',.16);
 ctx.fillStyle='rgba(255,197,49,.9)';ctx.beginPath();ctx.arc(W-90,90,190,0,7);ctx.fill();
 namaPill(ctx,d,320,92,'rgba(255,255,255,.16)','#FFFFFF');
 bigTitle(ctx,d.judul,58,d.story?330:292,W-116,d.story?520:300,'left','#FFFFFF',ANTON,400,d.story?190:150,'rgba(0,0,0,.3)');
 var chips=['✓ BERGARANSI','✓ CEPAT','✓ JELAS'],cx=58;
 ctx.textAlign='left';
 chips.forEach(function(ch){F(ctx,JKT,800,34);
  var w=ctx.measureText(ch).width+52;
  ctx.fillStyle='rgba(255,255,255,.16)';rr(ctx,cx,d.story?760:566,w,58,29);ctx.fill();
  ctx.fillStyle='#FFFFFF';ctx.fillText(ch,cx+26,(d.story?760:566)+40);cx+=w+18;});
 var py=d.story?880:656,ph=H-py-(d.story?180:150);
 photo(ctx,d,56,py,W-112,ph,'round','#FFFFFF',12);
 mainBadge(ctx,d,W-205,py+58,130,t.accent,'#FFFFFF',t.dark,.12);
 coretText(ctx,d.coret,240,py+54,46,'#FFFFFF','center');
 waFooter(ctx,d,'rgba(0,0,0,.42)','#FFFFFF');},
/* 6 Jasa Pro: teal gelap, aksen neon, foto oval. */
pro:function(ctx,d){var W=d.W,H=d.H,t=d.t;bgGrad(ctx,d);
 dots(ctx,46,46,W-92,H-240,90,5,t.accent,.18);
 sparkle(ctx,W-130,170,32,t.accent);sparkle(ctx,120,H-360,26,t.accent);
 namaPill(ctx,d,W/2,90,'rgba(45,212,191,.18)','#FFFFFF');
 bigTitle(ctx,d.judul,W/2,d.story?320:282,W-110,d.story?520:300,'center','#FFFFFF',FRED,700,d.story?180:138,'rgba(45,212,191,.45)');
 var pw=W-180,ph=d.story?760:372,py=H-ph-(d.story?260:222);
 photo(ctx,d,90,py,pw,ph,'oval',t.accent,12);
 mainBadge(ctx,d,205,py+40,128,t.accent,t.dark,t.dark,-.12);
 coretText(ctx,d.coret,W-245,py+40,46,'#FFFFFF','center');
 ribbon(ctx,W/2,H-(d.story?225:195),Math.min(720,W-300),64,t.accent,'PROFESIONAL · RAPI · BERGARANSI',t.dark);
 waFooter(ctx,d,'rgba(0,0,0,.5)','#FFFFFF');},
/* 7 Olshop Ungu: ungu pekat, kartu foto miring, badge bintang. */
olshop:function(ctx,d){var W=d.W,H=d.H,t=d.t;bgGrad(ctx,d);
 dots(ctx,44,44,W-88,H-220,88,5,'#FFFFFF',.15);
 sparkle(ctx,110,240,32,t.accent);sparkle(ctx,W-120,150,26,'#FFFFFF');
 namaPill(ctx,d,W/2,90,t.accent,t.dark);
 bigTitle(ctx,d.judul,W/2,d.story?320:282,W-110,d.story?500:300,'center','#FFFFFF',ANTON,400,d.story?195:150,'rgba(0,0,0,.35)');
 var pw=d.story?780:720,ph=d.story?820:392,px=(W-pw)/2,py=H-ph-(d.story?240:196);
 ctx.save();ctx.translate(W/2,py+ph/2);ctx.rotate(-0.035);ctx.translate(-W/2,-(py+ph/2));
 ctx.fillStyle='#FFFFFF';rr(ctx,px-18,py-18,pw+36,ph+36,40);ctx.fill();
 photo(ctx,d,px,py,pw,ph,'round',null,0);ctx.restore();
 if(d.diskon)starBadge(ctx,W-205,py+30,138,t.accent,t.dark,d.diskon,'DISKON');
 else if(d.harga)starBadge(ctx,W-205,py+30,138,t.accent,t.dark,d.harga,'CUMA');
 coretText(ctx,d.coret,225,py-26,48,'#FFFFFF','center');
 waFooter(ctx,d,'rgba(0,0,0,.45)','#FFFFFF');},
/* 8 Segar Manis: krem atas, gelombang hijau bawah, foto lingkaran. */
segar:function(ctx,d){var W=d.W,H=d.H,t=d.t;
 ctx.fillStyle=t.bg;ctx.fillRect(0,0,W,H);
 dots(ctx,50,50,W-100,360,92,5,t.accent,.18);
 waves(ctx,W,H*(d.story?0.52:0.46),H,t.bg2,1);
 leaf(ctx,100,170,44,-.7,'rgba(20,154,76,.55)');leaf(ctx,W-100,250,38,.8,'rgba(20,154,76,.45)');
 ctx.save();ctx.translate(W/2,d.story?180:150);ctx.rotate(-0.04);
 ctx.fillStyle=t.accent;rr(ctx,-300,-62,600,104,52);ctx.fill();
 ctx.fillStyle='#FFFFFF';ctx.textAlign='center';
 fit(ctx,d.nama.toUpperCase(),FRED,700,54,540,30);
 ctx.fillText(d.nama.toUpperCase(),0,20);ctx.restore();
 bigTitle(ctx,d.judul,W/2,d.story?430:348,W-120,d.story?480:290,'center',t.accent,FRED,700,d.story?190:142,'rgba(11,92,44,.25)');
 ribbon(ctx,W/2,d.story?760:566,Math.min(780,W-240),72,'#FFC531','SEGAR · MANIS · BIKIN NAGIH',t.dark);
 var pr=d.story?400:232,cy=H-(d.story?560:308);
 photo(ctx,d,W/2-pr,cy-pr,pr*2,pr*2,'circle','#FFFFFF',14);
 photo(ctx,d,44,cy-30,238,238,'circle','#FFFFFF',10);
 photo(ctx,d,W-282,cy-30,238,238,'circle','#FFFFFF',10);
 mainBadge(ctx,d,205,cy-pr+30,126,'#FFC531','#FFFFFF',t.dark,-.12);
 coretText(ctx,d.coret,W-235,cy-pr-22,46,'#FFFFFF','center');
 waFooter(ctx,d,'rgba(0,0,0,.35)','#FFFFFF');},
/* 9 Menu Merah: daftar menu multi-produk + foto lingkaran berbingkai. */
menu:function(ctx,d){var W=d.W,H=d.H,t=d.t;bgGrad(ctx,d);
 dots(ctx,44,44,W-88,H-220,90,5,'#FFFFFF',.12);
 namaPill(ctx,d,W/2,88,t.accent,t.dark);
 bigTitle(ctx,d.nama,W/2,d.story?292:268,W-110,d.story?300:260,'center',t.ink,ANTON,400,d.story?175:160,'rgba(0,0,0,.35)');
 ctx.fillStyle=t.accent;ctx.textAlign='center';
 fit(ctx,d.judul,SCRIPT,400,58,W-320,32);
 ctx.fillText(d.judul,W/2,d.story?470:420);
 var items=String(d.judul||'').split(/[+,]/).map(function(s){return s.trim();}).filter(Boolean);
 if(items.length<2)items=[d.judul,'Paket Hemat','Menu Favorit'];
 items=items.slice(0,4);
 var ly=d.story?620:522,lh=d.story?128:92;
 ctx.textAlign='left';
 items.forEach(function(it,i){var y=ly+i*lh;
  ctx.fillStyle=t.accent;F(ctx,JKT,800,34);ctx.fillText('★',64,y);
  ctx.fillStyle='#FFFFFF';fit(ctx,it.toUpperCase(),JKT,800,46,560,28);
  ctx.fillText(it.toUpperCase(),118,y);
  ctx.strokeStyle='rgba(255,255,255,.45)';ctx.lineWidth=4;ctx.setLineDash([2,12]);
  ctx.beginPath();ctx.moveTo(118,y+26);ctx.lineTo(700,y+26);ctx.stroke();ctx.setLineDash([]);
  if(d.harga){ctx.fillStyle=t.accent;ctx.textAlign='right';
   fit(ctx,d.harga,ANTON,400,54,300,30);ctx.fillText(d.harga,W-64,y);ctx.textAlign='left';}});
 var pr=d.story?300:168,cy=H-(d.story?470:262);
 photo(ctx,d,W-pr*2-56,cy-pr,pr*2,pr*2,'circle',t.accent,14);
 if(d.diskon)starBadge(ctx,W-150,cy-pr-6,104,t.accent,t.dark,d.diskon,'DISKON');
 coretText(ctx,d.coret,225,cy-pr+44,46,'#FFFFFF','center');
 waFooter(ctx,d,'rgba(0,0,0,.45)','#FFFFFF');},
/* 10 Mentai Kuning: kuning pekat, judul hitam gemuk, foto oval. */
mentai:function(ctx,d){var W=d.W,H=d.H,t=d.t;bgGrad(ctx,d);
 rays(ctx,W/2,H*0.62,W*0.95,'#FFFFFF',.14);
 sparkle(ctx,110,220,36,'#FFFFFF');sparkle(ctx,W-120,330,30,'#FFFFFF');
 sparkle(ctx,W-150,H-380,34,'#FFFFFF');sparkle(ctx,130,H-300,26,'#FFFFFF');
 namaPill(ctx,d,W/2,90,'#191919','#FFC531');
 bigTitle(ctx,d.judul,W/2,d.story?340:300,W-100,d.story?540:310,'center','#191919',FRED,700,d.story?215:158,'rgba(255,255,255,.55)');
 var pw=W-140,ph=d.story?780:352,py=H-ph-(d.story?280:228);
 ctx.fillStyle='rgba(0,0,0,.18)';ctx.beginPath();
 ctx.ellipse(W/2,py+ph+44,pw*0.42,44,0,0,7);ctx.fill();
 photo(ctx,d,70,py,pw,ph,'oval','#FFFFFF',14);
 mainBadge(ctx,d,W-210,py+70,140,'#191919','#FFC531','#FFFFFF',.1);
 coretText(ctx,d.coret,240,py+64,48,'#191919','center');
 ribbon(ctx,W/2,H-(d.story?230:200),Math.min(700,W-320),66,'#191919','ENAK · GURIH · BIKIN NAGIH','#FFC531');
 waFooter(ctx,d,'#191919','#FFC531');},
/* 11 Kopi Cokelat: panel teks kiri, foto tinggi kanan, biji kopi. */
kopi:function(ctx,d){var W=d.W,H=d.H,t=d.t;bgGrad(ctx,d);
 ctx.fillStyle='#FFF6E5';ctx.fillRect(W*0.56,0,W*0.44,H);
 bean(ctx,W*0.68,150,52,.5,'#5A3410');bean(ctx,W*0.86,240,42,-.4,'#7A4A1A');
 bean(ctx,W*0.64,H-300,46,.9,'#5A3410');bean(ctx,120,H-260,40,-.7,'rgba(255,246,229,.35)');
 namaPill(ctx,d,300,92,'rgba(255,246,229,.16)','#FFF6E5');
 bigTitle(ctx,d.judul,56,d.story?360:330,W*0.5,d.story?760:520,'left','#FFF6E5',ANTON,400,d.story?175:148,null);
 ctx.fillStyle='rgba(255,246,229,.85)';ctx.textAlign='left';
 F(ctx,JKT,600,36);var desc=wrapLines(ctx,'Rasa juara, harga bersahabat. Dibuat segar setiap hari untuk kamu.',W*0.46,4);
 F(ctx,JKT,600,36);if(d.story)desc.forEach(function(l,i){ctx.fillText(l,56,H-520+i*48);});
 coretText(ctx,d.coret,56,H-(d.story?350:270),48,'#FFF6E5','left');
 if(d.harga){ctx.fillStyle=t.accent;ctx.textAlign='left';
  fit(ctx,d.harga,ANTON,400,108,W*0.48,44);
  ctx.fillText(d.harga,56,H-(d.story?245:175));}
 var pw=W*0.4,px=W-pw-44,py=d.story?420:300,ph=H-py-(d.story?240:210);
 photo(ctx,d,px,py,pw,ph,'round','#6B3A12',10);
 if(d.diskon)starBadge(ctx,W-190,py+10,124,t.accent,t.dark,d.diskon,'DISKON');
 waFooter(ctx,d,'rgba(0,0,0,.5)','#FFF6E5');},
/* 12 Snack Stall: krem sunburst, judul oranye outline, kartu menu. */
snack:function(ctx,d){var W=d.W,H=d.H,t=d.t;bgGrad(ctx,d);
 rays(ctx,W/2,240,W,'#FFFFFF',.35);
 leaf(ctx,84,120,40,-.8,'rgba(20,154,76,.6)');leaf(ctx,W-84,150,36,.9,'rgba(20,154,76,.5)');
 namaPill(ctx,d,W/2,88,t.accent,'#FFFFFF');
 bigTitle(ctx,d.judul,W/2,d.story?330:292,W-110,d.story?500:300,'center',t.accent,FRED,700,d.story?205:152,'rgba(122,46,0,.35)');
 ribbon(ctx,W/2,d.story?720:556,Math.min(720,W-320),68,'#E85D04','YUMMY · SEGAR · HARGA PELAJAR','#FFFFFF');
 var cw=(W-150)/2,ch=d.story?560:252,cy=d.story?850:656;
 [56,56+cw+38].forEach(function(x,i){
  ctx.fillStyle='#FFFFFF';rr(ctx,x-10,cy-10,cw+20,ch+92,36);ctx.fill();
  photo(ctx,d,x,cy,cw,ch,'round',null,0);
  ctx.fillStyle='#FFC531';rr(ctx,x+16,cy+ch+16,cw-32,58,16);ctx.fill();
  ctx.fillStyle=t.dark;ctx.textAlign='center';
  var lab=(i===0?(d.harga||'PROMO'):'FAVORIT');
  fit(ctx,lab,ANTON,400,42,cw-70,26);ctx.fillText(lab,x+cw/2,cy+ch+57);});
 if(d.diskon)starBadge(ctx,W-190,cy-30,120,'#C8102E','#FFFFFF',d.diskon,'DISKON');
 coretText(ctx,d.coret,225,cy-118,46,t.ink,'center');
 waFooter(ctx,d,'#7A2E00','#FFF3D6');}
};
function render(){
 var c=$('um-canvas');if(!c)return;
 var story=state.size==='story';
 var W=1080,H=story?1920:1080;c.width=W;c.height=H;
 var ctx=c.getContext('2d'),t=state.tpl;
 var d={ctx:ctx,t:t,W:W,H:H,story:story,
  nama:($('um-nama').value||'Nama Usaha').slice(0,40),
  judul:($('um-judul').value||'Promo Spesial Hari Ini!').slice(0,60),
  harga:($('um-harga').value||'').slice(0,20),
  coret:($('um-coret').value||'').slice(0,20),
  diskon:($('um-diskon').value||'').slice(0,8),
  wa:($('um-wa').value||'').slice(0,20)};
 ctx.textBaseline='alphabetic';
 (LAYOUTS[t.layout]||LAYOUTS.geprek)(ctx,d);
 if(!isPremium()){ctx.fillStyle='rgba(0,0,0,.5)';F(ctx,JKT,700,32);
  ctx.textAlign='right';ctx.fillText('Dibuat di StikerKu.id',W-36,H-(story?140:122));}
}
function buildTemplates(){
 var box=$('um-templates');box.innerHTML='';
 TEMPLATES.forEach(function(t){
  var b=document.createElement('button');b.type='button';b.className='um-tpl'+(t===state.tpl?' active':'');
  b.setAttribute('aria-pressed',t===state.tpl?'true':'false');
  b.innerHTML='<span class="um-swatch" style="background:linear-gradient(135deg,'+t.bg+','+t.bg2+');border-color:'+t.accent+'"></span>'+
   '<strong>'+t.name+'</strong><small>'+t.cat+(t.free?' · Gratis':' · ⭐ Premium')+'</small>';
  b.onclick=function(){
   if(!t.free&&!isPremium()){$('um-lock').hidden=false;$('um-lock').scrollIntoView({behavior:'smooth'});return;}
   $('um-lock').hidden=true;
   state.tpl=t;buildTemplates();render();};
  box.appendChild(b);});
}
function download(type){
 /* Cek ulang Premium SAAT unduh: template Premium yang dipilih selagi
  * Premium aktif tidak boleh terunduh sebagai Premium setelah berakhir. */
 if(!state.tpl.free&&!isPremium()){
  $('um-lock').hidden=false;
  try{$('um-lock').scrollIntoView({behavior:'smooth'});}catch(e){}
  toast('error','Template Premium tidak bisa diunduh karena Premium sudah berakhir. Pilih template gratis atau aktifkan Premium lagi ya ⭐');
  buildTemplates();render();
  return;}
 render(); /* watermark mengikuti status Premium terkini */
 var c=$('um-canvas');
 if(type==='sticker'){var s=document.createElement('canvas');s.width=s.height=512;
  var x=s.getContext('2d');
  /* Seluruh poster dimuat utuh (letterbox warna template). */
  x.fillStyle=state.tpl.bg;x.fillRect(0,0,512,512);
  var sc=Math.min(512/c.width,512/c.height),dw=c.width*sc,dh=c.height*sc;
  x.drawImage(c,(512-dw)/2,(512-dh)/2,dw,dh);
  s.toBlob(function(b){
   if(!b){toast('error','Gagal membuat stiker. Coba unduh PNG saja ya.');return;}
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
  if(isPremium())$('um-lock').hidden=true;
  else if(!state.tpl.free)$('um-lock').hidden=false;
  buildTemplates();render();});
 if(document.fonts&&document.fonts.ready)document.fonts.ready.then(render);
}
document.addEventListener('DOMContentLoaded',init);
window.StikerKuUMKM={templates:TEMPLATES};
})();
