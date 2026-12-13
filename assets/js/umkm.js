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
var state={tpl:TEMPLATES[0],img:null,size:'feed'};
function $(id){return document.getElementById(id);}
function isPremium(){try{return window.StikerKuPremium&&window.StikerKuPremium.isPremium();}catch(e){return false;}}
function wrap(ctx,text,x,y,maxW,lh,maxLines){var words=String(text||'').split(/\s+/),line='',lines=[];
 for(var i=0;i<words.length;i++){var t=line?line+' '+words[i]:words[i];
  if(ctx.measureText(t).width>maxW&&line){lines.push(line);line=words[i];}else line=t;}
 if(line)lines.push(line);lines=lines.slice(0,maxLines||3);
 lines.forEach(function(l,i){ctx.fillText(l,x,y+i*lh);});return lines.length*lh;}
function drawCover(ctx,img,x,y,w,h){var s=Math.max(w/img.width,h/img.height),dw=img.width*s,dh=img.height*s;
 ctx.save();ctx.beginPath();ctx.rect(x,y,w,h);ctx.clip();ctx.drawImage(img,x+(w-dw)/2,y+(h-dh)/2,dw,dh);ctx.restore();}
function render(){
 var c=$('um-canvas');if(!c)return;
 var W=1080,H=state.size==='story'?1920:1080;c.width=W;c.height=H;
 var ctx=c.getContext('2d'),t=state.tpl;
 var nama=$('um-nama').value||'Nama Usaha',judul=$('um-judul').value||'Promo Spesial Hari Ini!',
  harga=$('um-harga').value||'',coret=$('um-coret').value||'',diskon=$('um-diskon').value||'',wa=$('um-wa').value||'';
 ctx.fillStyle=t.bg;ctx.fillRect(0,0,W,H);
 ctx.fillStyle=t.accent;ctx.beginPath();ctx.arc(W,0,W*0.42,0,7);ctx.fill();
 ctx.globalAlpha=.18;ctx.beginPath();ctx.arc(0,H,W*0.35,0,7);ctx.fill();ctx.globalAlpha=1;
 var photoH=state.size==='story'?980:520,photoY=t.style==='bottom'?90:300;
 if(state.img){drawCover(ctx,state.img,60,photoY,W-120,photoH);}
 else{ctx.fillStyle='rgba(0,0,0,.08)';ctx.fillRect(60,photoY,W-120,photoH);
  ctx.fillStyle=t.dark;ctx.font='700 44px "Plus Jakarta Sans",sans-serif';ctx.textAlign='center';
  ctx.fillText('📷 Foto produkmu di sini',W/2,photoY+photoH/2);}
 ctx.textAlign='center';ctx.fillStyle=t.dark;
 ctx.font='800 54px "Plus Jakarta Sans",sans-serif';
 ctx.fillText(nama.toUpperCase().slice(0,28),W/2,120);
 var ty=t.style==='bottom'?photoY+photoH+130:photoY+photoH+110;
 ctx.font='800 76px "Plus Jakarta Sans",sans-serif';
 ty+=wrap(ctx,judul,W/2,ty,W-160,88,2);
 if(coret){ctx.font='600 48px "Plus Jakarta Sans",sans-serif';ctx.globalAlpha=.65;
  var cw=ctx.measureText(coret).width;ctx.fillText(coret,W/2,ty+10);
  ctx.strokeStyle=t.accent;ctx.lineWidth=6;ctx.beginPath();
  ctx.moveTo(W/2-cw/2,ty-8);ctx.lineTo(W/2+cw/2,ty-8);ctx.stroke();ctx.globalAlpha=1;ty+=70;}
 if(harga){ctx.fillStyle=t.accent;ctx.font='800 92px "Plus Jakarta Sans",sans-serif';
  ctx.fillText(harga.slice(0,20),W/2,ty+70);ty+=110;}
 if(wa){ctx.fillStyle='#25D366';var label='💬 Order: '+wa;
  ctx.font='800 46px "Plus Jakarta Sans",sans-serif';var bw=ctx.measureText(label).width+90;
  ctx.beginPath();ctx.roundRect(W/2-bw/2,H-150,bw,84,42);ctx.fill();
  ctx.fillStyle='#06351B';ctx.fillText(label,W/2,H-94);}
 if(diskon){ctx.save();ctx.translate(W-190,250);ctx.rotate(.25);
  ctx.fillStyle=t.accent;ctx.beginPath();ctx.arc(0,0,130,0,7);ctx.fill();
  ctx.fillStyle='#fff';ctx.font='800 58px "Plus Jakarta Sans",sans-serif';
  ctx.fillText(diskon.slice(0,8),0,20);ctx.restore();}
 if(!isPremium()){ctx.fillStyle='rgba(0,0,0,.45)';ctx.font='700 34px "Plus Jakarta Sans",sans-serif';
  ctx.textAlign='right';ctx.fillText('Dibuat di StikerKu.id',W-40,H-36);}
}
function buildTemplates(){
 var box=$('um-templates');box.innerHTML='';
 TEMPLATES.forEach(function(t){
  var b=document.createElement('button');b.type='button';b.className='um-tpl'+(t===state.tpl?' active':'');
  b.innerHTML='<span class="um-swatch" style="background:'+t.bg+';border-color:'+t.accent+'"></span>'+
   '<strong>'+t.name+'</strong><small>'+t.cat+(t.free?' · Gratis':' · ⭐ Premium')+'</small>';
  b.onclick=function(){
   if(!t.free&&!isPremium()){$('um-lock').hidden=false;$('um-lock').scrollIntoView({behavior:'smooth'});return;}
   state.tpl=t;buildTemplates();render();};
  box.appendChild(b);});
}
function download(type){
 var c=$('um-canvas');
 if(type==='sticker'){var s=document.createElement('canvas');s.width=s.height=512;
  var x=s.getContext('2d');x.drawImage(c,0,0,c.width,c.width,0,0,512,512);
  s.toBlob(function(b){save(b,'stiker-promo-umkm.webp');},'image/webp',.9);return;}
 c.toBlob(function(b){save(b,'poster-promo-umkm-'+state.size+'.png');},'image/png');
}
function save(blob,name){var a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;a.click();
 setTimeout(function(){URL.revokeObjectURL(a.href);},4000);}
function init(){
 buildTemplates();render();
 ['um-nama','um-judul','um-harga','um-coret','um-diskon','um-wa'].forEach(function(id){
  $(id).addEventListener('input',render);});
 $('um-file').addEventListener('change',function(e){var f=e.target.files[0];if(!f)return;
  var img=new Image();img.onload=function(){state.img=img;render();};
  img.src=URL.createObjectURL(f);});
 $('um-size-feed').onclick=function(){state.size='feed';render();};
 $('um-size-story').onclick=function(){state.size='story';render();};
 $('um-dl-png').onclick=function(){download('png');};
 $('um-dl-sticker').onclick=function(){download('sticker');};
 document.addEventListener('stikerku:premium-changed',function(){buildTemplates();render();});
}
document.addEventListener('DOMContentLoaded',init);
window.StikerKuUMKM={templates:TEMPLATES};
})();
