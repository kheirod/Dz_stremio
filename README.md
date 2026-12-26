# DZ Stremio v0.6 metadata foundation

This update is built from the six uploaded files and retains the corrected `released` logic. Upload the six files in this ZIP to the root of the existing GitHub repository, replacing older files; `catalog_review.json` is new. Render: Deploy latest commit.

The editorial file contains 52 series and 52 movies as a **reference inventory**, not 104 playable entries. Only shows with discovered or seeded episodes, and films with discovered or seeded video IDs, are displayed. This avoids dead cards. The app uses verified editorial summaries where available; otherwise it gives a transparent short placeholder. For images, it uses YouTube thumbnail images for playable items, not fake official posters. Future verified official poster URLs can be added as `poster` and `background` fields to `series.json` entries.

Tests: `/manifest.json` should report 0.6.0; `/catalog/series/series.json`; `/catalog/movie/movies.json`; `/meta/series/dzshow%3Amirage.json`. Dates remain omitted when unknown. No database or full archive importer yet. Do not interpret an empty result as a missing source. Preserve copyright and embedding restrictions.
