// DZ Stremio v0.9.0 — فهرس الأفلام والمسلسلات الجزائرية
// يعمل دون مكتبات خارجية (Node 18+)
const http = require("http");
const fs = require("fs");
const path = require("path");

const VERSION = "0.9.0";
const PORT = process.env.PORT || 7000;
const RAW = "https://raw.githubusercontent.com/kheirod/Dz_stremio/main";
const DEFAULT_DATE = new Date("2000-01-01").toISOString();
const MIN_SECONDS = 15 * 60; // أقل من 15 دقيقة = مقطع وليس حلقة كاملة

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
const playlistsRaw = load("playlists.json", { playlists: [], episodes: [] });

const norm = s => String(s || "").toLowerCase()
  .replace(/[\u064B-\u0652]/g, "").replace(/[إأآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي")
  .replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const BAD = /trailer|promo|برومو|إعلان|اعلان|مقتطف|best of|اقوى مشاهد|اقوي مشاهد|كواليس|#shorts/i;

// ---------- الفهرس المرجعي ----------
const editorialList = asArray(editorialRaw, ["items", "works", "catalog", "metas"]);
const counters = { series: 0, movie: 0 };
const editorial = editorialList.map(it => {
  const t = String(it.type || it.kind || "").toLowerCase();
  const type = /movie|film|فيلم/.test(t) ? "movie" : "series";
  counters[type]++;
  const id = it.id && /^dz-(series|movie)-\d+/.test(it.id) ? it.id : `dz-${type}-${String(counters[type]).padStart(3, "0")}`;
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

// ---------- مطابقة الأسماء ----------
const seriesDefs = asArray(seriesRaw, ["series", "items"]).map(s => {
  const aliases = [s.name, s.title, s.id, ...(s.aliases || s.keywords || [])].filter(Boolean);
  return { key: s.id || s.name, aliases, target: findWork(aliases) };
});
function findWork(names, type = "series") {
  const ns = (names || []).map(norm).filter(n => n.length > 1);
  if (!ns.length) return null;
  const pool = editorial.filter(x => x.type === type);
  const e = pool.find(x => x.aliases.some(a => ns.includes(norm(a))))
    || pool.find(x => x.aliases.some(a => norm(a).length > 2 && ns.some(n => n.includes(norm(a)) || norm(a).includes(n))));
  return e ? e.id : null;
}
function matchSeries(text, key) {
  if (key) {
    const d = seriesDefs.find(s => norm(s.key) === norm(key) || s.aliases.some(a => norm(a) === norm(key)));
    if (d && d.target) return d.target;
    const id = findWork([key]); if (id) return id;
  }
  const t = norm(text);
  for (const d of seriesDefs) if (d.target && d.aliases.some(a => norm(a).length > 2 && t.includes(norm(a)))) return d.target;
  return null;
}
function parseSE(title) {
  const t = String(title);
  const s = t.match(/(?:الموسم|saison|season)\s*0*(\d+)|\bS0*(\d+)\s*EP?/i);
  const e = t.match(/(?:الحلقة|episode|épisode|\bep)\s*[:.]?\s*0*(\d+)/i);
  return { season: s ? +(s[1] || s[2]) : 0, episode: e ? +e[1] : 0 };
}

// ---------- مخزن الحلقات ----------
const episodes = {};
const extraMovies = [];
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

// seed.json (الملف القديم)
const seedItems = [
  ...asArray(seedRaw, ["episodes", "videos", "items"]),
  ...(Array.isArray(seedRaw.series) ? seedRaw.series : []),
  ...(Array.isArray(seedRaw.movies) ? seedRaw.movies.map(m => ({ ...m, type: "movie" })) : [])
];
for (const it of seedItems) {
  if (Array.isArray(it.episodes) || Array.isArray(it.videos)) {
    const sid = matchSeries(it.name || it.title, it.series || it.id || it.name);
    for (const ep of (it.episodes || it.videos)) {
      const se = parseSE(ep.title || "");
      addEpisode(sid, { ytId: ytOf(ep), title: ep.title || `الحلقة ${ep.episode}`,
        season: +(ep.season || se.season || 1), episode: +(ep.episode || se.episode || 1), released: ep.released });
    }
    continue;
  }
  const yt = ytOf(it); if (!yt || BAD.test(it.title || "")) continue;
  if (/movie|film/i.test(it.type || it.domain || "")) {
    const mid = findWork([it.title, it.name], "movie");
    if (mid && !byId[mid].youtube) byId[mid].youtube = yt;
    else if (!mid) extraMovies.push({ id: `dzyt:${yt}`, type: "movie", name: it.title || it.name,
      poster: it.poster || `https://i.ytimg.com/vi/${yt}/hqdefault.jpg`, description: it.description || "" });
  } else {
    const se = parseSE(it.title || "");
    addEpisode(matchSeries(it.title || "", it.series || it.show || it.seriesId),
      { ytId: yt, title: it.title || "حلقة", season: +(it.season || se.season || 1), episode: +(it.episode || se.episode || 1), released: it.released });
  }
}

// playlists.json: حلقات مفردة موثقة
for (const ep of (playlistsRaw.episodes || [])) {
  addEpisode(findWork(ep.names || [ep.series]), { ytId: ep.ytId, title: ep.title || `الحلقة ${ep.episode}`,
    season: +ep.season || 1, episode: +ep.episode || 1, released: ep.released });
}
// playlists.json: أفلام موثقة
for (const mv of (playlistsRaw.movies || [])) {
  const mid = findWork(mv.names || [mv.title], "movie");
  if (mid) byId[mid].youtube = mv.ytId;
}

// ---------- قوائم التشغيل ----------
const plDefs = asArray(playlistsRaw, ["playlists"]).map(p => ({ ...p, target: findWork(p.names || [p.series]) }));
const toSec = t => String(t || "").split(":").reduce((a, b) => a * 60 + (+b || 0), 0);
function walk(o, fn) { if (!o || typeof o !== "object") return; fn(o); for (const k in o) walk(o[k], fn); }

async function getJSON(url) {
  const c = new AbortController(); const t = setTimeout(() => c.abort(), 10000);
  try { return await (await fetch(url, { signal: c.signal })).json(); } finally { clearTimeout(t); }
}
async function playlistViaApi(pid, key) {
  const out = []; let page = "";
  do {
    const r = await getJSON(`https://www.googleapis.com/youtube/v3/playlistItems?part=snippet&maxResults=50&playlistId=${pid}&key=${key}${page ? "&pageToken=" + page : ""}`);
    if (r.error) throw new Error(r.error.message);
    for (const it of r.items || []) out.push({ ytId: it.snippet.resourceId.videoId, title: it.snippet.title, released: it.snippet.publishedAt });
    page = r.nextPageToken || "";
  } while (page && out.length < 500);
  for (let i = 0; i < out.length; i += 50) {
    const r = await getJSON(`https://www.googleapis.com/youtube/v3/videos?part=contentDetails&id=${out.slice(i, i + 50).map(x => x.ytId).join(",")}&key=${key}`);
    for (const v of r.items || []) {
      const m = v.contentDetails.duration.match(/P(?:\d+D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/) || [];
      const x = out.find(o => o.ytId === v.id); if (x) x.seconds = (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0);
    }
  }
  return out;
}
async function playlistViaPage(pid) {
  const c = new AbortController(); const t = setTimeout(() => c.abort(), 12000);
  const html = await (await fetch(`https://www.youtube.com/playlist?list=${pid}&hl=ar`, { signal: c.signal,
    headers: { "Accept-Language": "ar,fr;q=0.8,en;q=0.6", "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)", "Cookie": "CONSENT=YES+1; SOCS=CAI" } })).text();
  clearTimeout(t);
  const m = html.match(/var ytInitialData\s*=\s*(\{.+?\});\s*<\/script>/s);
  if (!m) return [];
  const out = [];
  walk(JSON.parse(m[1]), o => {
    const r = o.playlistVideoRenderer;
    if (r && r.videoId) out.push({ ytId: r.videoId, title: (r.title?.runs || []).map(x => x.text).join("") || r.title?.simpleText || "",
      seconds: +r.lengthSeconds || toSec(r.lengthText?.simpleText) });
    const l = o.lockupViewModel;
    if (l && l.contentId && /VIDEO/.test(l.contentType || "")) {
      let dur = ""; walk(l, z => { if (z.thumbnailBadgeViewModel?.text) dur = z.thumbnailBadgeViewModel.text; });
      out.push({ ytId: l.contentId, title: l.metadata?.lockupMetadataViewModel?.title?.content || "", seconds: toSec(dur) });
    }
  });
  return out;
}
let plLoaded = 0;
async function loadPlaylists() {
  if (plLoaded && Date.now() - plLoaded < 6 * 3600 * 1000) return;
  plLoaded = Date.now();
  const key = process.env.YOUTUBE_API_KEY;
  await Promise.all(plDefs.filter(p => p.target && p.playlist).map(async p => {
    try {
      const vids = key ? await playlistViaApi(p.playlist, key) : await playlistViaPage(p.playlist);
      let added = 0;
      for (const v of vids) {
        if (BAD.test(v.title)) continue;
        if (v.seconds && v.seconds < MIN_SECONDS) continue;
        const se = parseSE(v.title);
        if (!se.episode) continue;
        addEpisode(p.target, { ytId: v.ytId, title: v.title, season: +p.season || se.season || 1, episode: se.episode, released: v.released });
        added++;
      }
      console.log(`قائمة ${p.names?.[0] || p.playlist} م${p.season}: ${added}/${vids.length} حلقة`);
    } catch (e) { console.log(`فشل قائمة ${p.playlist}: ${e.message}`); plLoaded = Date.now() - 6 * 3600 * 1000 + 10 * 60 * 1000; }
  }));
}
loadPlaylists();

async function episodesFor(seriesId) {
  await loadPlaylists();
  const seen = new Set(); const list = [];
  for (const v of (episodes[seriesId] || [])) {
    const k = `${v.season}x${v.episode}`; if (seen.has(k)) continue; seen.add(k); list.push(v);
  }
  return list;
}

// ---------- الاستجابات ----------
const validDate = d => { const t = new Date(d); return d && !isNaN(t) ? t.toISOString() : DEFAULT_DATE; };
const preview = e => ({ id: e.id, type: e.type, name: e.name, poster: e.poster, posterShape: "poster",
  description: e.description, ...(e.year ? { releaseInfo: e.year } : {}) });
const NO_LINK = "\n\nهذا العمل ضمن أرشيف السينما والدراما الجزائرية. لا يتوفر رابط مشاهدة موثق حاليًا.";

async function showMeta(type, id) {
  if (id.startsWith("dzyt:")) {
    const yt = id.slice(5); const m = extraMovies.find(x => x.id === id);
    return { meta: { id, type: "movie", name: m ? m.name : "فيديو", poster: m ? m.poster : `https://i.ytimg.com/vi/${yt}/hqdefault.jpg`,
      background: `https://i.ytimg.com/vi/${yt}/maxresdefault.jpg`, description: m ? m.description : "" } };
  }
  const e = byId[id];
  if (!e) return { meta: null };
  const meta = { ...preview(e), background: e.background || e.poster };
  if (e.type === "movie") {
    meta.description = e.description + (e.youtube ? "\n\nمتاح للمشاهدة عبر YouTube." : NO_LINK);
    return { meta };
  }
  let videos = (await episodesFor(id))
    .sort((a, b) => a.season - b.season || a.episode - b.episode)
    .map(v => ({ id: `dzyt:${v.ytId}`, title: v.title, season: v.season || 1, episode: v.episode || 1,
      released: validDate(v.released), thumbnail: `https://i.ytimg.com/vi/${v.ytId}/hqdefault.jpg` }));
  if (!videos.length) {
    meta.description = e.description + NO_LINK;
    videos = [{ id: `${id}:info`, title: "ℹ️ لا تتوفر حلقات حاليًا – اضغط للبحث في YouTube",
      season: 1, episode: 1, released: DEFAULT_DATE, overview: e.description, thumbnail: e.poster }];
  } else meta.description = e.description + `\n\n${videos.length} حلقة متاحة للمشاهدة عبر YouTube.`;
  meta.videos = videos;
  return { meta };
}
const ytStreams = yt => ({ streams: [
  { name: "DZ Stremio", title: "▶️ YouTube", ytId: yt },
  { name: "DZ Stremio", title: "🔗 فتح في YouTube", externalUrl: `https://www.youtube.com/watch?v=${yt}` }] });
function showStream(type, id) {
  if (id.startsWith("dzyt:")) return ytStreams(id.slice(5).split(":")[0]);
  const e = byId[id.replace(/:info$/, "").split(":")[0]];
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
  description: "فهرس الأفلام والمسلسلات الجزائرية القديمة والحديثة، مع الحلقات الكاملة من YouTube عند توفرها.",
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
http.createServer(async (req, res) => {
  try {
    if (req.method === "OPTIONS") return send(res, 200, {});
    const url = decodeURIComponent(req.url.split("?")[0]);
    if (url === "/" || url === "/manifest.json") return send(res, 200, manifest);
    if (url === "/debug.json") { await loadPlaylists();
      return send(res, 200, Object.fromEntries(Object.entries(episodes).map(([k, v]) => [`${k} ${byId[k]?.name}`, v.length]))); }
    const m = url.match(/^\/(catalog|meta|stream)\/(movie|series)\/([^/]+?)(?:\/([^/]+?))?\.json$/);
    if (!m) return send(res, 404, { err: "not found" });
    const [, resource, type, id, extra] = m;
    if (resource === "catalog") return send(res, 200, await showCatalog(type, id, parseExtra(extra)));
    if (resource === "meta") return send(res, 200, await showMeta(type, id));
    if (resource === "stream") return send(res, 200, showStream(type, id));
  } catch (e) { console.error(e); send(res, 500, { err: e.message }); }
}).listen(PORT, () => console.log(`DZ Stremio v${VERSION} على المنفذ ${PORT} — ${editorial.length} عمل`));
