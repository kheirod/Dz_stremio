const { addonBuilder, serveHTTP } = require('stremio-addon-sdk');
const key = process.env.YOUTUBE_API_KEY;
const categories = [
  ['series','مسلسلات جزائرية','مسلسل جزائري الحلقة'],
  ['comedy','كوميديا جزائرية','كوميديا جزائرية حلقة'],
  ['talk','برامج حوارية','برنامج حواري جزائري'],
  ['cooking','طبخ جزائري','برنامج طبخ جزائري'],
  ['religion','برامج دينية','برنامج ديني جزائري'],
  ['movies','أفلام جزائرية','فيلم جزائري كامل'],
  ['archive','أرشيف التلفزيون','التلفزيون الجزائري أرشيف']
];
const manifest = {id:'dz.stremio.youtube.shows',version:'0.1.0',name:'DZ Stremio 🇩🇿',description:'فهرس البرامج الجزائرية المجانية المنشورة على يوتيوب',resources:['catalog','meta','stream'],types:['movie'],idPrefixes:['dzyt:'],catalogs:categories.map(([id,name])=>({type:'movie',id,name,extra:[{name:'search',isRequired:false},{name:'skip',isRequired:false}]}))};
const builder = new addonBuilder(manifest);
const cache = new Map();
async function yt(endpoint, params) {
  if (!key) throw Error('YOUTUBE_API_KEY is missing');
  const url = new URL('https://www.googleapis.com/youtube/v3/'+endpoint);
  Object.entries({...params,key}).forEach(([k,v])=>url.searchParams.set(k,String(v)));
  const r=await fetch(url); if(!r.ok) throw Error('YouTube API '+r.status+': '+(await r.text()).slice(0,200));
  return r.json();
}
function item(id, title, description, poster) {return {id:'dzyt:'+id,type:'movie',name:title,description:description||'',poster:poster||undefined,background:poster||undefined};}
builder.defineCatalogHandler(async ({id,extra={}})=>{
  const cat=categories.find(c=>c[0]===id); if(!cat)return {metas:[]};
  const query=extra.search?String(extra.search).slice(0,100):cat[2];
  const skip=Math.min(Math.max(parseInt(extra.skip||0,10)||0,0),200);
  const cacheKey=id+'|'+query+'|'+skip;
  if(cache.has(cacheKey)&&Date.now()-cache.get(cacheKey).time<1800000)return {metas:cache.get(cacheKey).items};
  try {
    // Search only embeddable public videos. Skip uses page windows, capped to limit API usage.
    let token; let data;
    for(let page=0;page<=Math.floor(skip/25);page++){
      data=await yt('search',{part:'snippet',q:query,type:'video',videoEmbeddable:'true',videoSyndicated:'true',maxResults:25,order:'relevance',pageToken:token||''});
      token=data.nextPageToken; if(!token)break;
    }
    const metas=(data.items||[]).map(x=>item(x.id.videoId,x.snippet.title,x.snippet.description,x.snippet.thumbnails?.high?.url||x.snippet.thumbnails?.medium?.url));
    cache.set(cacheKey,{time:Date.now(),items:metas});return {metas};
  }catch(e){console.error(e.message);return {metas:[]};}
});
builder.defineMetaHandler(async ({id})=>{
  const videoId=id.slice(5);if(!/^[\w-]{11}$/.test(videoId))return {meta:null};
  try {const r=await yt('videos',{part:'snippet,status',id:videoId});const v=r.items?.[0];if(!v||!v.status?.embeddable)return {meta:null};
    return {meta:item(videoId,v.snippet.title,v.snippet.description,v.snippet.thumbnails?.high?.url)};
  }catch(e){console.error(e.message);return {meta:null};}
});
builder.defineStreamHandler(async ({id})=>{
  const videoId=id.slice(5);return {streams:/^[\w-]{11}$/.test(videoId)?[{name:'YouTube',ytId:videoId}]:[]};
});
serveHTTP(builder.getInterface(),{port:Number(process.env.PORT)||7000});
console.log('DZ Stremio running on port '+(process.env.PORT||7000));
