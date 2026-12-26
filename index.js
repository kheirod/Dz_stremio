const {addonBuilder,serveHTTP}=require('stremio-addon-sdk');
const {XMLParser}=require('fast-xml-parser');
const channels=require('./channels.json'),shows=require('./series.json'),seed=require('./seed.json'),editorial=require('./catalog_review.json');
const manifest={id:'dz.stremio.youtube.shows',version:'0.7.1',name:'DZ Stremio 🇩🇿',description:'مسلسلات وأفلام جزائرية من مصادر مختارة',resources:['catalog','meta','stream'],types:['series','movie'],idPrefixes:['dzshow:','dzyt:','dz-series-','dz-movie-'],catalogs:[{type:'series',id:'series',name:'مسلسلات جزائرية',extra:[{name:'search',isRequired:false}]},{type:'movie',id:'movies',name:'أفلام جزائرية',extra:[{name:'search',isRequired:false}]}]};
const b=new addonBuilder(manifest),parser=new XMLParser({ignoreAttributes:false,removeNSPrefix:true});let cache={at:0,videos:[]};
const arr=x=>x==null?[]:Array.isArray(x)?x:[x];
const norm=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[\u064b-\u065f\u0640]/g,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const includes=(s,a)=>a.some(t=>norm(s).includes(norm(t)));
const digit=s=>Number(String(s).replace(/[٠-٩]/g,c=>'٠١٢٣٤٥٦٧٨٩'.indexOf(c)).replace(/[۰-۹]/g,c=>'۰۱۲۳۴۵۶۷۸۹'.indexOf(c)));
function number(t,pattern){const m=String(t).match(pattern);return m?digit(m[1]):null}
function episode(t){return number(t,/(?:الحلقة|episode|ep\.?|épisode)\s*[:#-]?\s*([0-9٠-٩۰-۹]{1,3})/i)}
function season(t){return number(t,/(?:الموسم|saison|season)\s*[:#-]?\s*([0-9٠-٩۰-۹]{1,2})/i)||1}
async function fetchFeed(c){const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),12000);try{const r=await fetch('https://www.youtube.com/feeds/videos.xml?channel_id='+c.id,{signal:controller.signal});if(!r.ok)throw Error('HTTP '+r.status);const xml=parser.parse(await r.text());return arr(xml.feed?.entry).map(e=>{const id=String(e.videoId||'');return /^[\w-]{11}$/.test(id)?{id,title:String(e.title||''),published:String(e.published||''),description:String(e.group?.description||''),poster:'https://i.ytimg.com/vi/'+id+'/hqdefault.jpg',category:c.category,channel:c.name}:null}).filter(Boolean)}finally{clearTimeout(timeout)}}
async function videos(){if(Date.now()-cache.at<900000)return cache.videos;const valid=channels.filter(c=>/^UC[A-Za-z0-9_-]{22}$/.test(c.id));const res=await Promise.allSettled(valid.map(fetchFeed));const map=new Map();res.forEach((r,i)=>{if(r.status==='rejected')console.error('RSS ERROR',valid[i].name,r.reason?.message);else r.value.forEach(v=>{if(!map.has(v.id))map.set(v.id,v)})});seed.movies.forEach(m=>{if(!map.has(m.videoId))map.set(m.videoId,{id:m.videoId,title:m.title,description:'فيلم من مصدر سينمائي مختار',published:'',poster:'https://i.ytimg.com/vi/'+m.videoId+'/hqdefault.jpg',category:'movies',channel:m.source})});seed.series.forEach(s=>s.episodes.forEach(e=>{if(!map.has(e.videoId))map.set(e.videoId,{id:e.videoId,title:e.title,description:'حلقة مختارة من أرشيف المسلسل',published:'',poster:'https://i.ytimg.com/vi/'+e.videoId+'/hqdefault.jpg',category:'series',channel:s.name})}));const next=[...map.values()].sort((a,b)=>b.published.localeCompare(a.published));cache={at:Date.now(),videos:next.length?next:cache.videos};return cache.videos}
function showEntries(all){return shows.map(s=>{const eps=all.filter(v=>includes(v.title,s.aliases)&&episode(v.title)!==null&&!includes(v.title,['برومو','promo','teaser','إعلان','اعلان','ملخص','shorts','مقطع'])).map(v=>({...v,ep:episode(v.title),season:season(v.title)}));const uniq=new Map();eps.forEach(v=>{const k=v.season+':'+v.ep;if(!uniq.has(k))uniq.set(k,v)});const saved=seed.series.find(z=>z.id===s.id);if(saved) saved.episodes.forEach(e=>{const v=all.find(x=>x.id===e.videoId);if(v)uniq.set(e.season+':'+e.episode,{...v,season:e.season,ep:e.episode})});return {show:s,episodes:[...uniq.values()].sort((a,b)=>a.season-b.season||a.ep-b.ep)}}).filter(x=>x.episodes.length)}
function showMeta(x,full=false){const first=x.episodes[0];return {id:'dzshow:'+x.show.id,type:'series',name:x.show.name,poster:first.poster,posterShape:'landscape',description:'الحلقات المكتشفة من المصادر المختارة؛ الأرشيف غير مكتمل بعد.',...(full?{videos:x.episodes.map(v=>({id:'dzyt:'+v.id,title:v.title,season:v.season,episode:v.ep,...(v.published && Number.isFinite(Date.parse(v.published)) ? {released:new Date(v.published).toISOString()} : {})}))}:{})}}
function isFilm(v){if(seed.movies.some(m=>m.videoId===v.id))return true;const t=v.title;return v.category==='movies'&&includes(t,['فيلم','film','long métrage','long-métrage'])&&!includes(t,['trailer','teaser','برومو','اعلان','إعلان','making of','مقتطف','مقطع','extrait','short','bande annonce','وثائقي','documentaire'])}
function filmMeta(v){return {id:'dzyt:'+v.id,type:'movie',name:v.title,poster:v.poster,posterShape:'landscape',description:v.description}}
const byEditorialId=new Map(editorial.items.map(x=>[x.id,x]));
function editorialMeta(item, full=false){
 const isSeries=item.type==='series';
 const show=isSeries?showEntriesCache.find(x=>norm(x.show.name)===norm(item.name)):null;
 const playable=show&&show.episodes.length?showMeta(show,full):null;
 const noStream='هذا العمل ضمن أرشيف السينما والدراما الجزائرية. لا يتوفر رابط مشاهدة موثق حاليًا.';
 const description=(item.description&&!item.description.includes('قيد التوثيق')?item.description+'\n\n':'')+(playable?'حلقات متاحة للمشاهدة عبر YouTube.':noStream);
 const result={id:item.id,type:item.type,name:item.name,description,
  ...(item.poster?{poster:item.poster,posterShape:'poster'}:playable?{poster:playable.poster,posterShape:playable.posterShape}:{}),
  ...(item.background?{background:item.background}:playable&&playable.background?{background:playable.background}:{}),
  ...(item.releaseYear?{releaseInfo:String(item.releaseYear)}:{}),
  ...(Array.isArray(item.genres)&&item.genres.length?{genres:item.genres}:{})};
 if(full&&isSeries)result.videos=playable&&playable.videos?playable.videos:[];
 return result;
}
let showEntriesCache=[];
b.defineCatalogHandler(async ({type,id,extra={}})=>{
 const q=norm(extra.search||'');
 if(type==='series'&&id==='series'){
  const all=await videos();showEntriesCache=showEntries(all);
  const catalog=editorial.items.filter(x=>x.type==='series').map(x=>editorialMeta(x));
  const names=new Set(catalog.map(x=>norm(x.name)));
  const additional=showEntriesCache.filter(x=>!names.has(norm(x.show.name))).map(x=>showMeta(x));
  return {metas:[...catalog,...additional].filter(x=>!q||norm(x.name).includes(q))};
 }
 if(type==='movie'&&id==='movies'){
  const catalog=editorial.items.filter(x=>x.type==='movie').map(x=>editorialMeta(x));
  const all=await videos();const playable=all.filter(isFilm).map(filmMeta);
  return {metas:[...catalog,...playable].filter(x=>!q||norm(x.name).includes(q))};
 }
 return {metas:[]};
});
b.defineMetaHandler(async ({type,id})=>{
 const item=byEditorialId.get(id);
 if(item&&item.type===type){
  if(type==='series'){const all=await videos();showEntriesCache=showEntries(all);}
  return {meta:editorialMeta(item,true)};
 }
 const all=await videos();
 if(type==='series'&&id.startsWith('dzshow:')){
  const x=showEntries(all).find(x=>x.show.id===id.slice(7));return {meta:x?showMeta(x,true):null};
 }
 if(type==='movie'&&id.startsWith('dzyt:')){
  const x=all.find(v=>v.id===id.slice(5)&&isFilm(v));return {meta:x?filmMeta(x):null};
 }
 return {meta:null};
});
b.defineStreamHandler(async ({id})=>{const yt=id.startsWith('dzyt:')?id.slice(5):'';return {streams:/^[\w-]{11}$/.test(yt)?[{name:'YouTube',ytId:yt}]:[]}});
serveHTTP(b.getInterface(),{port:Number(process.env.PORT)||7000});
