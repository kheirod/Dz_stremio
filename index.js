const { addonBuilder, serveHTTP } = require('stremio-addon-sdk');
const { XMLParser } = require('fast-xml-parser');
const channels = require('./channels.json');
const categories = [
 ['series','مسلسلات جزائرية'],['comedy','كوميديا جزائرية'],
 ['talk','برامج حوارية'],['cooking','طبخ جزائري'],
 ['religion','برامج دينية'],['movies','أفلام جزائرية'],
 ['archive','أرشيف التلفزيون'],['latest','أحدث الإصدارات']
];
const manifest={id:'dz.stremio.youtube.shows',version:'0.2.0',name:'DZ Stremio 🇩🇿',description:'البرامج الجزائرية المجانية من قنوات يوتيوب المختارة',resources:['catalog','meta','stream'],types:['movie'],idPrefixes:['dzyt:'],catalogs:categories.map(([id,name])=>({type:'movie',id,name,extra:[{name:'search',isRequired:false}]}))};
const builder=new addonBuilder(manifest);
const parser=new XMLParser({ignoreAttributes:false,attributeNamePrefix:'@_',removeNSPrefix:true});
let snapshot={time:0,items:[]};
function arr(x){return x==null?[]:Array.isArray(x)?x:[x]}
function validChannel(c){return /^UC[A-Za-z0-9_-]{22}$/.test(c.id)&&categories.some(x=>x[0]===c.category)}
async function feed(c){
 const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),10000);
 try{
  const url='https://www.youtube.com/feeds/videos.xml?channel_id='+encodeURIComponent(c.id);
  const response=await fetch(url,{signal:controller.signal});if(!response.ok)throw Error('HTTP '+response.status);
  const parsed=parser.parse(await response.text());
  return arr(parsed.feed?.entry).map(e=>{
   const id=String(e.videoId||'');if(!/^[\w-]{11}$/.test(id))return null;
   const title=String(e.title||'');const description=String(e.group?.description||'');
   return {id:'dzyt:'+id,type:'movie',name:title,description,poster:'https://i.ytimg.com/vi/'+id+'/hqdefault.jpg',background:'https://i.ytimg.com/vi/'+id+'/hqdefault.jpg',category:c.category,channel:c.name||String(e.author?.name||''),published:String(e.published||'')};
  }).filter(Boolean);
 }finally{clearTimeout(timer)}
}
async function allItems(){
 if(Date.now()-snapshot.time<900000)return snapshot.items;
 const results=await Promise.allSettled(channels.filter(validChannel).map(feed));
 const unique=new Map();for(const r of results)if(r.status==='fulfilled')for(const x of r.value)unique.set(x.id,x);
 const items=[...unique.values()].sort((a,b)=>b.published.localeCompare(a.published));
 if(items.length||!snapshot.items.length)snapshot={time:Date.now(),items};
 else snapshot.time=Date.now();
 return snapshot.items;
}
function meta(x){const {category,channel,published,...m}=x;return m}
builder.defineCatalogHandler(async ({id,extra={}})=>{
 const items=await allItems();const search=String(extra.search||'').toLocaleLowerCase().trim();
 return {metas:items.filter(x=>(id==='latest'||x.category===id)&&(!search||(x.name+' '+x.description+' '+x.channel).toLocaleLowerCase().includes(search))).slice(0,100).map(meta)};
});
builder.defineMetaHandler(async ({id})=>({meta:(await allItems()).find(x=>x.id===id)?meta((await allItems()).find(x=>x.id===id)):null}));
builder.defineStreamHandler(async ({id})=>{const video=id.slice(5);return {streams:/^[\w-]{11}$/.test(video)?[{name:'YouTube',ytId:video}]:[]}});
serveHTTP(builder.getInterface(),{port:Number(process.env.PORT)||7000});
