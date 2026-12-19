// Parser preset Alight Motion XML -> proyek internal JSON (Fase 3)
// Struktur dibaca dari file asli di assets/preset-files/*.xml
import fs from 'fs';
export function parseAM(xml){
  const scene=xml.match(/<scene([^>]*)>/);
  const attr=s=>{const o={};for(const m of s.matchAll(/(\w+)="([^"]*)"/g))o[m[1]]=m[2];return o};
  const sc=attr(scene?scene[1]:'');
  const layers=[];
  for(const m of xml.matchAll(/<(shape|image|video|text|audio|group)([^>]*)>/g)){
    const a=attr(m[2]);layers.push({type:m[1],id:a.id||null,label:a.label||a.title||null,
      startTime:+a.startTime||0,endTime:+a.endTime||0});
  }
  const effects=[...xml.matchAll(/<effect[^>]*id="([^"]+)"/g)].map(m=>m[1]);
  const media=[...xml.matchAll(/<media[^>]*type="([^"]+)"/g)].map(m=>m[1]);
  const keyframes=(xml.match(/<kf\b/g)||[]).length;
  return {version:1,title:sc.title||'',width:+sc.width||720,height:+sc.height||1280,
    totalTime:+sc.totalTime||0,fps:+sc.fps||30,bgcolor:sc.bgcolor||'#ff000000',
    layers,effects,media,keyframes,
    support:{layers:layers.length,effects:effects.length,
      unsupportedEffects:effects.filter(e=>!/transform|opacity|scale|rotate|translate/i.test(e))}};
}
if(process.argv[2]){const xml=fs.readFileSync(process.argv[2],'utf8');
  console.log(JSON.stringify(parseAM(xml),null,2));}
