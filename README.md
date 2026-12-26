# DZ Stremio v0.7 - Algerian Cinema & Drama Catalog

**Purpose:** Show all 52 reference series and 52 reference films, even without a verified streaming link. The existing YouTube playback handler is preserved. This is a metadata library and NOT a promise that all titles are playable.

## Install
Upload the seven files in this ZIP to the root of the same GitHub repository, replacing the old files. Render > Manual Deploy > Deploy latest commit. Do not remove the existing addon. Test:
- `/manifest.json` should report 0.7.0
- `/catalog/series/series.json` should include 52 editorial series
- `/catalog/movie/movies.json` should include 52 editorial films plus available YouTube candidates
- `/meta/series/dz-series-046.json` should show El Mirage with its seeded episode
- `/meta/movie/dz-movie-001.json` should show the Battle of Algiers with no stream

## Behavior
Catalog entries have stable IDs (`dz-series-001` and `dz-movie-001` etc.). Editorial series with available episodes include them in the series metadata. Titles without a verified source have no playable episodes/streams and explicitly say so. Existing `dzshow:` and `dzyt:` routes still work for legacy library links. The invalid empty `released` date fix remains in place.

Posters are used only when a verified URL is available, otherwise Stremio uses its default missing-art display. A large number of summaries are pending verification. Do not claim those titles are streamable. YouTube RSS remains incomplete and is only a discovery source.

The editorial list contains 104 entries and has not been independently audited for every title, date, or rights status. Review before public promotion.
