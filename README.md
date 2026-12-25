# DZ Stremio v0.2: RSS edition

No Google Cloud account or YouTube API key needed. This is a starter, not a populated library.

## Configure
Edit `channels.json`: replace the placeholder with a real public YouTube channel ID (24 characters starting UC). Add more entries, one per channel, with a `name` and `category` from: `series`, `comedy`, `talk`, `cooking`, `religion`, `movies`, `archive`. A channel may be listed more than once under different categories, but that does not classify its individual videos. Prefer dedicated programme channels; manually review content and rights before publishing.

## Run / deploy
Use Node.js 18+. `npm install` then `npm start`. On Render create a Web Service from this repository; build command `npm install`, start command `npm start`, Node runtime. The service reads `PORT` from the host. Install in Stremio using the deployed HTTPS `/manifest.json` URL.

## Limits
- YouTube Atom feeds typically contain only ~15 latest videos per channel. No full history, search across all YouTube, or seasons/episodes yet.
- The app fetches feeds every 15 minutes per process, but stores only an in-memory snapshot. Restarts discard prior data. Add a database to build a historical library.
- Some videos disallow embedded playback, and Stremio client support differs.
- RSS feeds are undocumented and may change. Network errors may leave catalogs empty.
- Respect YouTube terms and content owners; link to authorized/publicly shared videos, do not download/rehost them.
- Before a large public release: channel verification, per-video categorization, moderation, persistent storage, monitoring and testing.
