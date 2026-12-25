# DZ Stremio v0.4: Series & Films Only

Upload all five files to the **root** of your existing GitHub repo and replace older versions. In Render, deploy latest commit. Do not add any API key.

Tests:
- `/manifest.json` should say 0.4.0.
- `/catalog/series/series.json` lists recognized series (if recent RSS titles match).
- `/catalog/movie/movies.json` lists candidate films (if recent RSS uploads match).

Only two catalogs are exposed: Algerian series and Algerian films. Series are grouped using editable title aliases in `series.json`, with numbered episodes only. Film candidates are filtered by title words. Source channels are listed in `channels.json`.

**Limitations**: RSS usually exposes only ~15 newest uploads per channel. Historical playlists are NOT imported, and no persistent database is included yet. Thus empty or incomplete catalogs do not mean a deployment failure. RSS has no duration or license field; film detection is provisional and needs manual review. Some videos may not permit embedding. Avoid adding uploads without publication rights; this add-on only links to YouTube videos.

Stremio may cache the old manifest; refresh or reinstall after deployment. For a comprehensive library, next phase requires curated playlist/video IDs and a persistent catalog rather than relying on RSS alone.
