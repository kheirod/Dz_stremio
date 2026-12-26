// DZ Stremio v0.8.2 — فهرس الأفلام والمسلسلات الجزائرية
// يعمل دون مكتبات خارجية (Node 18+)
const http = require("http");
const fs = require("fs");
const path = require("path");

const VERSION = "0.8.2";
const PORT = process.env.PORT || 7000;
const RAW = "https://raw.githubusercontent.com/kheirod/Dz_stremio/main";
const DEFAULT_DATE = new Date("2000-01-01").toISOString();

// ---------- تحميل الملفات ----------
function load(file, fallback) {
  try { return JSON.parse(fs.readFileSync(path.join(__dirname, file), "utf8")); }
  catch (e) { console.log(`تعذر قراءة ${file}: ${e.message}`); return fallback; }
}
const asArray = (x, keys) => {
  if (Array.isArray(x)) return x;
  if (x && typeof x === "object") for (const k of keys) if (Array.isArray(x[k])) return x[k];
  return [];
};
const editorialRaw = load("catalog_review.json", []);
const seedRaw = load("seed.json", {});
const seriesRaw = load("series.json", []);
const channelsRaw = load("channels.json", []);

const norm = s => String(s || "").toLowerCase()
  .replace(/[\u064B-\u0652]/g, "").replace(/[إأآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي")
  .replace(/[^\p{L}\p{N}]+/gu, " ").trim();

// ---------- الفهرس المرجعي ----------
const editorialList = asArray(editorialRaw, ["items", "works", "catalog", "metas"]);
const counters = { series: 0, movie: 0 };
const editorial = editorialList.map(it => {
  const t = String(it.type || it.kind || "").toLowerCase();
  const type = /movie|film|فيلم/.test(t) ? "movie" : "series";
  counters[type]++;
  const id = it.id && /^dz-(series|movie)-\d+/.test(it.id)
    ? it.id : `dz-${type}-${String(counters[type]).padStart(3, "0")}`;
  const name = it.name || it.title_ar || it.title || it.arabic_title || id;
  const year = it.year || it.releaseInfo || "";
  const label = type === "movie" ? "فيلم جزائري" : "مسلسل جزائري";
  return {
    ...it, id, type, name, year: String(year || ""),
    aliases: [name, it.title, it.title_fr, it.title_en, it.original_title, ...(it.aliases || [])].filter(Boolean),
    description: it.description || it.summary ||
      `${label}${year ? ` (${year})` : ""}، من أعمال السينما والدراما الجزائرية. ملخص القصة قيد الإعداد.`,
    poster: it.poster || `${RAW}/posters/${id}.jpg`,
    youtube: it.youtube || it.ytId || it.youtubeId || null
  };
});
const byId = Object.fromEntries(editorial.map(e => [e.id, e]));

// ---------- series.json: ربط المرادفات بالأعمال ----------
const seriesDefs = asArray(seriesRaw, ["series", "items"]).map(s => {
  const aliases = [s.name, s.title, s.id, ...(s.aliases || s.keywords || [])].filter(Boolean);
  const target = editorial.find(e => e.type === "series" &&
    e.aliases.some(a => aliases.some(b => norm(a) && norm(a) === norm(b))));
  return { key: s.id || s.name, aliases, target: target ? target.id : null };
});
function matchSeries(text, key) {
  if (key) {
    const d = seriesDefs.find(s => norm(s.key) === norm(key) || s.aliases.some(a => norm(a) === norm(key)));
    if (d && d.target) return d.target;
    const e = editorial.find(x => x.type === "series" && x.aliases.some(a => norm(a) === norm(key)));
    if (e) return e.id;
  }
  const t = norm(text);
  for (const d of seriesDefs) if (d.target && d.aliases.some(a => norm(a).length > 2 && t.includes(norm(a)))) return d.target;
  return null;
}
function parseSE(title) {
  const t = String(title);
  const s = t.match(/(?:الموسم|saison|season|s)\s*0*(\d+)/i);
  const e = t.match(/(?:الحلقة|episode|épisode|ep|e)\s*0*(\d+)/i);
  return { season: s ? +s[1] : 1, episode: e ? +e[1] : 0 };
}

// ---------- seed.json ----------
const episodes = {};   // dz-series-xxx -> [videos]
const extraMovies = []; // أفلام YouTube غير موجودة في الفهرس
function addEpisode(seriesId, v) {
  if (!seriesId || !v.ytId) return;
  episodes[seriesId] = episodes[seriesId] || [];
  if (episodes[seriesId].some(x => x.ytId === v.ytId)) return;
  episodes[seriesId].push(v);
}
const ytOf = x => {
  const raw = x.ytId || x.youtubeId || x.videoId || x.youtube || x.yt || x.id || "";
  const m = String(raw).match(/(?:v=|youtu\.be\/|dzyt:)?([A-Za-z0-9_-]{11})$/);
  return m ? m[1] : null;
};
const seedItems = [
  ...asArray(seedRaw, ["episodes", "videos", "items"]),
  ...(Array.isArray(seedRaw.series) ? seedRaw.series : []),
  ...(Array.isArray(seedRaw.movies) ? seedRaw.movies.map(m => ({ ...m, type: "movie" })) : [])
];
for (const it of seedItems) {
  if (Array.isArray(it.episodes) || Array.isArray(it.videos)) { // مسلسل بداخله حلقات
    const sid = matchSeries(it.name || it.title, it.series || it.id || it.name);
    for (const ep of (it.episodes || it.videos)) {
      const yt = ytOf(ep); const se = parseSE(ep.title || "");
      addEpisode(sid, { ytId: yt, title: ep.title || `الحلقة ${ep.episode}`,
        season: +(ep.season || se.season || 1), episode: +(ep.episode || se.episode || 1), released: ep.released });
    }
    continue;
  }
  const yt = ytOf(it); if (!yt) continue;
  const isMovie = /movie|film/i.test(it.type || it.domain || "");
  if (isMovie) {
    const e = editorial.find(x => x.type === "movie" && x.aliases.some(a => norm(it.title).includes(norm(a)) && norm(a).length > 2));
    if (e && !e.youtube) e.youtube = yt;
    else if (!e) extraMovies.push({ id: `dzyt:${yt}`, type: "movie", name: it.title || it.name, poster: it.poster || `https://i.ytimg.com/vi/${yt}/hqdefault.jpg`, description: it.description || "" });
  } else {
    const sid = matchSeries(it.title || "", it.series || it.show || it.seriesId);
    const se = parseSE(it.title || "");
    addEpisode(sid, { ytId: yt, title: it.title || "حلقة", season: +(it.season || se.season), episode: +(it.episode || se.episode || 1), released: it.released || it.published });
  }
}

// ---------- RSS من قنوات YouTube (أحدث الفيديوهات فقط) ----------
const channels = asArray(channelsRaw, ["channels", "items"]);
let rssCache = { time: 0, items: [] };
async function fetchRSS() {
  if (Date.now() - rssCache.time < 30 * 60 * 1000) return rssCache.items;
  const items = [];
  await Promise.all(channels.map(async ch => {
    const cid = ch.channelId || ch.channel_id || ch.id; if (!cid) return;
    try {
      const ctrl = new AbortController(); const tm = setTimeout(() => ctrl.abort(), 8000);
      const xml = await (await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${cid}`, { signal: ctrl.signal })).text();
      clearTimeout(tm);
      for (const entry of xml.split("<entry>").slice(1)) {
        const yt = (entry.match(/<yt:videoId>([^<]+)/) || [])[1];
        const title = ((entry.match(/<title>([^<]+)/) || [])[1] || "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'");
        const published = (entry.match(/<published>([^<]+)/) || [])[1];
        if (yt) items.push({ ytId: yt, title, published, domain: ch.domain || ch.type || "series" });
      }
    } catch (e) { console.log(`RSS فشل ${cid}: ${e.message}`); }
  }));
  rssCache = { time: Date.now(), items };
  return items;
}
async function episodesFor(seriesId) {
  const list = [...(episodes[seriesId] || [])];
  for (const r of await fetchRSS()) {
    if (!/series|مسلسل/i.test(r.domain)) continue;
    if (matchSeries(r.title) !== seriesId || list.some(x => x.ytId === r.ytId)) continue;
    const se = parseSE(r.title);
    list.push({ ytId: r.ytId, title: r.title, season: se.season, episode: se.episode || list.length + 1, released: r.published });
  }
  return list;
}

// ---------- بناء الاستجابات ----------
const validDate = d => { const t = new Date(d); return d && !isNaN(t) ? t.toISOString() : DEFAULT_DATE; };
function preview(e) {
  return { id: e.id, type: e.type, name: e.name, poster: e.poster, posterShape: "poster",
    description: e.description, ...(e.year ? { releaseInfo: e.year } : {}) };
}
async function showMeta(type, id) {
  if (id.startsWith("dzyt:")) {
    const yt = id.slice(5);
    const m = extraMovies.find(x => x.id === id);
    return { meta: { id, type: "movie", name: m ? m.name : "فيديو", poster: m ? m.poster : `https://i.ytimg.com/vi/${yt}/hqdefault.jpg`,
      background: `https://i.ytimg.com/vi/${yt}/maxresdefault.jpg`, description: m ? m.description : "" } };
  }
  const e = byId[id];
  if (!e) return { meta: null };
  const meta = { ...preview(e), background: e.background || e.poster };

  if (e.type === "movie") {
    meta.description = e.description + (e.youtube ? "\n\nمتاح للمشاهدة عبر YouTube." :
      "\n\nهذا العمل ضمن أرشيف السينما والدراما الجزائرية. لا يتوفر رابط مشاهدة موثق حاليًا.");
    return { meta };
  }

  let videos = (await episodesFor(id))
    .sort((a, b) => a.season - b.season || a.episode - b.episode)
    .map(v => ({ id: `dzyt:${v.ytId}`, title: v.title, season: v.season || 1, episode: v.episode || 1,
      released: validDate(v.released), thumbnail: `https://i.ytimg.com/vi/${v.ytId}/hqdefault.jpg` }));

  if (videos.length === 0) {
    meta.description = e.description + "\n\nهذا العمل ضمن أرشيف السينما والدراما الجزائرية. لا يتوفر رابط مشاهدة موثق حاليًا.";
    videos = [{ id: `${id}:info`, title: "ℹ️ لا تتوفر حلقات حاليًا – اضغط للبحث في YouTube",
      season: 1, episode: 1, released: DEFAULT_DATE, overview: e.description, thumbnail: e.poster }];
  } else {
    meta.description = e.description + "\n\nحلقات متاحة للمشاهدة عبر YouTube.";
  }
  meta.videos = videos;
  return { meta };
}
function ytStreams(yt) {
  return { streams: [
    { name: "DZ Stremio", title: "▶️ YouTube", ytId: yt },
    { name: "DZ Stremio", title: "🔗 فتح في YouTube", externalUrl: `https://www.youtube.com/watch?v=${yt}` }
  ] };
}
function showStream(type, id) {
  if (id.startsWith("dzyt:")) return ytStreams(id.slice(5).split(":")[0]);
  const baseId = id.replace(/:info$/, "").split(":")[0];
  const e = byId[baseId];
  if (!e) return { streams: [] };
  if (e.type === "movie" && e.youtube) return ytStreams(e.youtube);
  const q = encodeURIComponent(`${e.name} ${e.type === "movie" ? "فيلم" : "مسلسل"} جزائري`);
  return { streams: [{ name: "DZ Stremio", title: "🔎 البحث في YouTube", externalUrl: `https://www.youtube.com/results?search_query=${q}` }] };
}
async function showCatalog(type, catId, extra) {
  let list = editorial.filter(e => e.type === type).map(preview);
  if (type === "movie") list = list.concat(extraMovies.map(m => ({ ...m, posterShape: "poster" })));
  if (extra.search) { const q = norm(extra.search); list = list.filter(m => norm(m.name).includes(q)); }
  const skip = parseInt(extra.skip || 0, 10) || 0;
  return { metas: list.slice(skip, skip + 100) };
}

const manifest = {
  id: "org.kheirod.dzstremio", // ⚠️ إذا كان المعرّف في ملفك القديم مختلفًا، ضع القديم هنا
  version: VERSION,
  name: "DZ Stremio",
  description: "فهرس الأفلام والمسلسلات الجزائرية القديمة والحديثة، مع روابط YouTube عند توفرها.",
  resources: ["catalog", "meta", "stream"],
  types: ["movie", "series"],
  idPrefixes: ["dz-series-", "dz-movie-", "dzyt:", "dzshow:"],
  catalogs: [
    { type: "series", id: "dz-series", name: "مسلسلات جزائرية", extra: [{ name: "search" }, { name: "skip" }] },
    { type: "movie", id: "dz-movies", name: "أفلام جزائرية", extra: [{ name: "search" }, { name: "skip" }] }
  ],
  behaviorHints: { configurable: false }
};

// ---------- الخادم ----------
function send(res, code, obj) {
  res.writeHead(code, { "Content-Type": "application/json; charset=utf-8", "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "*", "Cache-Control": "max-age=600" });
  res.end(JSON.stringify(obj));
}
function parseExtra(s) {
  const out = {}; if (!s) return out;
  for (const p of s.split("&")) { const [k, v] = p.split("="); out[decodeURIComponent(k)] = decodeURIComponent(v || ""); }
  return out;
}
const server = http.createServer(async (req, res) => {
  try {
    if (req.method === "OPTIONS") return send(res, 200, {});
    const url = decodeURIComponent(req.url.split("?")[0]);
    if (url === "/" || url === "/manifest.json") return send(res, 200, manifest);
    const m = url.match(/^\/(catalog|meta|stream)\/(movie|series)\/([^/]+?)(?:\/([^/]+?))?\.json$/);
    if (!m) return send(res, 404, { err: "not found" });
    const [, resource, type, id, extra] = m;
    if (resource === "catalog") return send(res, 200, await showCatalog(type, id, parseExtra(extra)));
    if (resource === "meta") return send(res, 200, await showMeta(type, id));
    if (resource === "stream") return send(res, 200, showStream(type, id));
  } catch (e) { console.error(e); send(res, 500, { err: e.message }); }
});
server.listen(PORT, () => console.log(`DZ Stremio v${VERSION} على المنفذ ${PORT} — ${editorial.length} عمل`));
