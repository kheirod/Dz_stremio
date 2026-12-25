# DZ Stremio v0.5 - non-empty seed + RSS

Upload all six files to repository root, deploy latest commit on Render, then test `/catalog/series/series.json` and `/catalog/movie/movies.json`.

The `seed.json` file contains one explicitly identified episode (El Mirage S1 E12, previously observed in the user's own catalog) and one film (Hier, des Temoins, observed in the user's catalog). These are starter entries, **not a complete archive**. The live RSS source continues to supply recent uploads; film title heuristics can still produce false positives, so review them before public promotion.

Add *verified* episode IDs and film IDs to `seed.json` for a stable catalog. YouTube RSS does not provide a complete archive or duration metadata. No database, automatic playlist importer, or legal rights verification is included. YouTube playback may be restricted by its owner. Stremio may require reinstall/refresh after the version update.
