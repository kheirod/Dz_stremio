# DZ Stremio 🇩🇿 (starter v0.1)

Public Stremio add-on prototype for Algerian YouTube programmes. It searches public, embeddable YouTube videos and presents them in seven Arabic-language catalogs. It does **not** download or rehost video.

## Setup
1. Install Node.js 18+.
2. Run `npm install`.
3. Create a YouTube Data API v3 key in Google Cloud Console, enable the API and set `YOUTUBE_API_KEY` in your environment (see `.env.example`; the app does not auto-load `.env`).
4. Run `npm start` (or `PORT=7000 YOUTUBE_API_KEY=... npm start`).
5. For local testing, add `http://127.0.0.1:7000/manifest.json` in Stremio's add-on installation UI, where supported.
6. For public use, deploy this Node service to an HTTPS hosting provider and share `https://YOUR-HOST/manifest.json`. Keep the API key server-side and configure API quotas/restrictions.

## Important limitations
- Prototype, not yet hosted or published. It searches by Algerian programme keywords; results may include irrelevant uploads or unauthorized copies. A public launch should use a maintained allowlist of verified official/licensed channels and a moderation process.
- Results are individual videos, not grouped into seasons/episodes. Episode grouping and freshness feeds are planned.
- YouTube playback requires a compatible Stremio client and video embedding permission; some clients or videos may fail.
- YouTube search.list consumes significant quota (typically 100 units/request); implement shared caching, rate limiting, pagination tokens, and channel indexing before a large public launch.
- Check YouTube API Services Terms, policies, attribution and player restrictions before distribution.
- Requires a public HTTPS server for use by others. No server or API key is included.
