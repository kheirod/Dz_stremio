// DZ Stremio v1.0.0 — مسلسلات جزائرية من قوائم تشغيل YouTube رسمية
// المتغيرات: YT_API_KEY (اختياري لكن موصى به), PORT, ADDON_ID
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 7000;
const YT_KEY = process.env.YT_API_KEY || '';
const ADDON_ID = process.env.ADDON_ID || 'org.kheirod.dzstremio'; // ضع معرّف الإضافة القديم إن كان مختلفًا
const CACHE_MS = 6 * 3600 * 1000;

const DATA = JSON.parse(fs.readFileSync(path.join(__dirname, 'playlists.json'), 'utf8'));
const RULES = DATA.episode_rules || {};
const EXCLUDE = (RULES.exclude_title_keywords || []).map(s => s.toLowerCase());
const MIN_DUR = RULES.min_duration_sec || 300;

// ---------- تجميع المواسم في مسلسلات ----------
const slug = s => (s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const SERIES = {};
for (const p of DATA.series) {
  if (!p.playlist_id || p.name === 'غير معروف') continue;
  const id = 'dz:' + (slug(p.name_fr) || p.playlist_id);
  if (!SERIES[id]) SERIES[id] = { id, name: p.name, name_fr: p.name_fr, channel: p.channel, years: [], seasons: [], description: p.description, poster: p.poster };
  const s = SERIES[id];
  if (p.year) s.years.push(p.year);
  if (p.poster) s.poster = p.poster;
  if (p.description) s.description = p.description;
  s.seasons.push(p);
}
for (const s of Object.values(SERIES)) s.seasons.sort((a, b) => a.season - b.season);

// ---------- استخراج رقم الحلقة ----------
const WORDS = { 'الأولى':1,'الاولى':1,'الاولي':1,'الثانية':2,'الثالثة':3,'الرابعة':4,'الخامسة':5,'السادسة':6,'السابعة':7,'الثامنة':8,'التاسعة':9,'العاشرة':10 };
const LAST = /(الأخيرة|الاخيرة|final|finale|dernier)/i;
function episodeNumber(title) {
  let m = title.match(/(?:episode|épisode|ep)\s*\.?\s*(\d{1,3})\b/i); if (m) return +m[1];
  m = title.match(/الحلقة[^\d|]{0,40}?(\d{1,3})/); if (m) return +m[1];
  m = title.match(/(\d{1,3})\s*-\s*الحلقة/); if (m) return +m[1];
  for (const [w, n] of Object.entries(WORDS)) if (title.includes('الحلقة ' + w)) return n;
  return null;
}
function excluded(title, extra = []) {
  const t = title.toLowerCase();
  return EXCLUDE.some(k => t.includes(k)) || extra.some(k => title.includes(k));
}

// ---------- جلب قوائم التشغيل ----------
const cache = {};
const isoDur = d => { const m = (d || '').match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/); return m ? (+m[1]||0)*3600 + (+m[2]||0)*60 + (+m[3]||0) : 0; };

async function fetchApi(pl) {
  const items = []; let page = '';
  do {
    const u = `https://www.googleapis.com/youtube/v3/playlistItems?part=snippet&maxResults=50&playlistId=${pl}&key=${YT_KEY}${page ? '&pageToken=' + page : ''}`;
    const j = await (await fetch(u)).json();
    if (j.error) throw new Error(j.error.message);
    for (const it of j.items || []) {
      const vid = it.snippet?.resourceId?.videoId; if (!vid) continue;
      items.push({ id: vid, title: it.snippet.title, date: it.snippet.publishedAt, thumb: it.snippet.thumbnails?.high?.url });
    }
    page = j.nextPageToken || '';
  } while (page);
  for (let i = 0; i < items.length; i += 50) {
    const ids = items.slice(i, i + 50).map(x => x.id).join(',');
    const j = await (await fetch(`https://www.googleapis.com/youtube/v3/videos?part=contentDetails&id=${ids}&key=${YT_KEY}`)).json();
    const d = {}; for (const v of j.items || []) d[v.id] = isoDur(v.contentDetails.duration);
    items.slice(i, i + 50).forEach(x => { x.dur = d[x.id] ?? null; });
  }
  return items;
}

async function fetchHtml(pl) { // بديل بدون مفتاح API (أول ~100 فيديو)
  const html = await (await fetch(`https://www.youtube.com/playlist?list=${pl}&hl=ar`, { headers: { 'Accept-Language': 'ar,fr;q=0.8' } })).text();
  const items = [];
  const re = /"playlistVideoRenderer":\{"videoId":"([\w-]{11})"[\s\S]*?"title":\{"runs":\[\{"text":"((?:[^"\\]|\\.)*)"\}[\s\S]*?(?:"lengthSeconds":"(\d+)")?/g;
  let m; while ((m = re.exec(html))) items.push({ id: m[1], title: JSON.parse('"' + m[2] + '"'), dur: m[3] ? +m[3] : null });
  return items;
}

async function loadPlaylist(p) {
  const c = cache[p.playlist_id];
  if (c && Date.now() - c.t < CACHE_MS) return c.eps;
  let raw = [];
  try { raw = YT_KEY ? await fetchApi(p.playlist_id) : await fetchHtml(p.playlist_id); }
  catch (e) { console.error('playlist', p.playlist_id, e.message); if (c) return c.eps; }
  const byNum = {}; const lasts = [];
  for (const v of raw) {
    if (!v.title || /deleted video|private video|فيديو خاص|فيديو محذوف/i.test(v.title)) continue;
    if (excluded(v.title, p.exclude_video_titles || [])) continue;
    if (v.dur !== null && v.dur < MIN_DUR) continue;
    const n = episodeNumber(v.title);
    if (n) { if (!byNum[n]) byNum[n] = v; }
    else if (LAST.test(v.title)) lasts.push(v);
  }
  const nums = Object.keys(byNum).map(Number);
  let max = nums.length ? Math.max(...nums) : 0;
  for (const v of lasts) byNum[++max] = v;
  const eps = Object.keys(byNum).map(Number).sort((a, b) => a - b).map(n => ({ n, ...byNum[n] }));
  cache[p.playlist_id] = { t: Date.now(), eps };
  return eps;
}

// ---------- Stremio ----------
const manifest = {
  id: ADDON_ID, version: '1.0.0', name: 'DZ Stremio',
  description: 'مسلسلات جزائرية من قوائم التشغيل الرسمية على YouTube',
  resources: ['catalog', 'meta', 'stream'], types: ['series'], idPrefixes: ['dz:'],
  catalogs: [{ type: 'series', id: 'dz-series', name: 'مسلسلات جزائرية', extra: [{ name: 'search' }, { name: 'skip' }] }],
  behaviorHints: { configurable: false }
};

async function seriesPoster(s) {
  if (s.poster) return s.poster;
  const c = cache[s.seasons[0].playlist_id];
  const v = c?.eps?.[0];
  return v ? `https://i.ytimg.com/vi/${v.id}/hqdefault.jpg` : undefined;
}
function seriesDesc(s) {
  const seasons = s.seasons.length > 1 ? `${s.seasons.length} مواسم` : 'موسم واحد';
  return (s.description ? s.description + '\n\n' : '') + `مسلسل جزائري — ${seasons}. المصدر: ${s.channel || 'YouTube'}.`;
}
const norm = t => (t || '').toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه');

async function catalog(extra) {
  let list = Object.values(SERIES);
  if (extra.search) { const q = norm(extra.search); list = list.filter(s => norm(s.name).includes(q) || norm(s.name_fr).includes(q)); }
  list.sort((a, b) => Math.max(0, ...b.years) - Math.max(0, ...a.years));
  const skip = +extra.skip || 0;
  const metas = [];
  for (const s of list.slice(skip, skip + 100)) metas.push({
    id: s.id, type: 'series', name: s.name, poster: await seriesPoster(s), posterShape: 'landscape',
    description: seriesDesc(s), releaseInfo: s.years.length ? String(Math.min(...s.years)) : undefined
  });
  return { metas };
}

async function meta(id) {
  const s = SERIES[id]; if (!s) return { meta: null };
  const videos = [];
  for (const p of s.seasons) {
    const eps = await loadPlaylist(p);
    for (const e of eps) videos.push({
      id: `${id}:${p.season}:${e.n}`, title: `${s.name} — الموسم ${p.season} الحلقة ${e.n}`,
      season: p.season, episode: e.n, thumbnail: `https://i.ytimg.com/vi/${e.id}/hqdefault.jpg`,
      released: e.date || new Date(Date.UTC(p.year || 2000, 0, e.n)).toISOString()
    });
  }
  const poster = await seriesPoster(s);
  return { meta: { id, type: 'series', name: s.name, poster, posterShape: 'landscape', background: poster?.replace('hqdefault', 'maxresdefault'),
    description: seriesDesc(s), releaseInfo: s.years.length ? String(Math.min(...s.years)) : undefined, videos } };
}

async function stream(id) {
  const [, slugId, season, ep] = id.split(':');
  const s = SERIES['dz:' + slugId]; if (!s) return { streams: [] };
  const p = s.seasons.find(x => x.season == season); if (!p) return { streams: [] };
  const e = (await loadPlaylist(p)).find(x => x.n == ep); if (!e) return { streams: [] };
  return { streams: [
    { ytId: e.id, name: 'YouTube', title: e.title },
    { externalUrl: `https://www.youtube.com/watch?v=${e.id}`, name: 'YouTube', title: 'فتح في تطبيق YouTube' }
  ] };
}

// ---------- الخادم ----------
function send(res, obj, code = 200) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'max-age=3600' });
  res.end(JSON.stringify(obj));
}
const server = http.createServer(async (req, res) => {
  try {
    const u = decodeURIComponent(req.url.split('?')[0]);
    if (u === '/' || u === '/manifest.json') return send(res, manifest);
    let m;
    if ((m = u.match(/^\/catalog\/series\/dz-series(?:\/(.+))?\.json$/))) {
      const extra = Object.fromEntries((m[1] || '').split('&').filter(Boolean).map(kv => kv.split('=')));
      return send(res, await catalog(extra));
    }
    if ((m = u.match(/^\/meta\/series\/(.+)\.json$/))) return send(res, await meta(m[1]));
    if ((m = u.match(/^\/stream\/series\/(.+)\.json$/))) return send(res, await stream(m[1]));
    if (u === '/health') return send(res, { ok: true, series: Object.keys(SERIES).length, cached: Object.keys(cache).length, apiKey: !!YT_KEY });
    send(res, { error: 'not found' }, 404);
  } catch (e) { console.error(e); send(res, { error: e.message }, 500); }
});

if (require.main === module) {
  server.listen(PORT, () => {
    console.log(`DZ Stremio on :${PORT} — ${Object.keys(SERIES).length} series, API key: ${!!YT_KEY}`);
    (async () => { for (const s of Object.values(SERIES)) for (const p of s.seasons) await loadPlaylist(p); console.log('cache warmed'); })();
  });
}
module.exports = { episodeNumber, excluded, SERIES, loadPlaylist, cache, server };
