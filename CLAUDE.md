# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Bustard is an offline-first PWA for the timetables of Cotral (Lazio buses), ATAC (Rome buses and trams) and the Rome metro. There is no backend: a Rust CLI (`pipeline/`) run by a GitHub Action turns the GTFS feeds into static files on the `data` branch, and the React app (`src/`) downloads them into IndexedDB.

## Commands

App (from the repo root; there is no JS test suite, so type-check + lint are the checks):

```bash
npm run dev          # service worker disabled in dev
npm run build        # tsc -b && vite build
npm run lint         # oxlint
npm run preview      # serves dist/ on :4173; use this to test PWA install/offline
npm run sample-data  # regenerate public/sample-data/ (invented data)
npm run generate-pwa-assets  # rebuild the PNG/ICO icons from the three SVGs in public/
```

Pipeline (from `pipeline/`):

```bash
cargo test --locked
cargo test --locked converts_fixture_feed   # single test, by name
cargo test --locked --test cli              # end-to-end tests only (zip tests/fixtures/mini and run the binary)
cargo run --release -- --input feed.zip --out dist   # without --input it downloads the official feed
cargo run --release -- --network rome --out dist-rome          # ATAC and metro
```

Build-time env vars: `VITE_GTFS_BASE_URL` selects the data source (e.g. `https://raw.githubusercontent.com/nikthewik/bustard/data/`); unset means the sample data. A git-ignored `.env.local` may set it, so check there before assuming which data the dev server shows. `BASE_PATH=/bustard/` is for GitHub Pages.

## Branches

`develop` is the working branch: make and test changes there. Merge into `main` only when the user confirms, because a push to `main` deploys the app to GitHub Pages (`.github/workflows/pages.yml`), unless it only touches `pipeline/**`, the data workflow or Markdown files.

Pull requests to `main` run `.github/workflows/checks.yml` (lint, type-check, build, pipeline tests). Keep its job names, `App checks` and `Pipeline checks`, and don't add path filters: they are meant to be required checks. Merge `develop` with a merge commit, not squash or rebase, so the two branches don't diverge.

Versions are annotated tags on `main` (`v1.2.3`), created only when the user asks; the steps are under "Releases" in the README. The tag must match `version` in `package.json` and have a section in `CHANGELOG.md`, or `.github/workflows/release.yml` fails. Published tags are never moved or deleted: fix mistakes with a new version. The version in `pipeline/Cargo.toml` is separate and not tagged.

## Data flow

1. `pipeline/src/main.rs`: download → `gtfs::load` → `validate::validate` (cleans the feed in place) → `rome::adapt` (only with `--network rome`) → `export::write`. Bad rows are dropped with a warning up to `--max-error-ratio`; past that, the run exits with code 2 and writes nothing. In `Feed`, `trips` and `stop_times` are parallel vectors, and stop times refer to stops by index, so filter or reorder them together.
2. `.github/workflows/gtfs-data.yml` runs daily and publishes to `data` only if a `data_version` changed: Cotral in the root, Rome in `roma/`. If the Rome conversion fails, Cotral is still published and the old `roma/` is kept. That branch is a single force-pushed commit; never edit it by hand. **A push to `main` that touches `pipeline/**` or the workflow also publishes**, so format changes reach clients immediately.
3. `src/data/importer.ts` syncs the two datasets one after the other (`SOURCES`); a failure in one doesn't stop the other. For each it compares `meta.json`'s `data_version` with the stored one and, if different, downloads `bundle.ndjson.gz` (line 1: common tables; then one line per route). If `meta.json` has no `bundle` (the sample data), it falls back to fetching the separate files.
4. New timetables are staged in `route_data_next` and swapped into the live tables in one transaction, so an interrupted sync leaves the old data intact. Both datasets share the same tables: the rows to replace are recognized by the `rm:` prefix of Rome ids (`clearSource`). Favorites and recent searches are not in `datasetTables()` and survive updates.
5. Pages read only from IndexedDB, through `useLiveQuery` and the functions in `src/data/`; they never fetch timetables themselves. `timetable.ts` has the shared building blocks (active services, routes of a stop, boarding positions, terminus, arrivals), used by `queries.ts` (departures, journeys, trips), `stopSearch.ts` (stop picker), `directions.ts` (where the buses of a stop go) and `nearby.ts` (Home). Trips with changes come from `connections.ts`, which loads the data, and `planner.ts`, a RAPTOR-style search with no database access.

The single bundle is deliberate: fetching route files one by one meant thousands of requests per sync, which is slow and risks raw.githubusercontent.com rate limits.

## Changing the data format

The format is specified in `pipeline/README.md` and implemented in several places that must stay in step: `pipeline/src/export.rs`, `src/data/types.ts`, `src/data/importer.ts` and `scripts/make-sample-data.mjs`.

- Bundle layout changes: bump `BUNDLE_FORMAT` in `export.rs`. It is hashed into `data_version`; without the bump, unchanged timetables would not be republished.
- There are two schemas: 1 for Cotral, 2 (compact, see `pipeline/README.md`) for Rome. Installed apps read Cotral as schema 1, so keep it.
- Breaking changes: bump the schema constant in `export.rs` and the matching `schema` in `importer.ts`. The app refuses any other version and keeps its saved data.
- Clients re-import only when `data_version` changes. The sample data has hardcoded ones (`sample-2`, and `sample-1` for Rome), so change it in the script when the sample data changes. Likewise, changing only what the importer stores does not refresh existing clients.
- IndexedDB schema changes: add a new `this.version(n)` in `src/data/db.ts`; don't edit existing versions.

## Domain conventions

- Dates are integers `YYYYMMDD`. Times are seconds after midnight of the service day and can exceed 86400. Service `days` is a bitmask with Monday = 1 … Sunday = 64.
- A trip's `pattern` indexes into its route's `patterns` (stop id sequences), and `departures[i]` belongs to stop `i` of that pattern. Arrival is `departures[i] - dwell[i]`; `dwell` is `null` when it is always zero.
- Route ids are not safe file names: use the route's `file` field for `routes/<file>.json`.
- Cotral omits the headsign; `queries.ts` falls back to the name of the trip's last stop.
- Three networks (`src/data/networks.ts`): `cotral`, `atac` (all city buses and trams, whatever the operator) and `metro`. Get them with `stopNetwork` and `routeNetwork`, never from the agency.
- ATAC names are upper case and abbreviated (`P.ZA VENEZIA (MA)`): `cityName` in `names.ts` expands them. `headsignOf` gives the destination of any trip.
- A metro station is a single stop, with its lines in `stop.metro`. The pipeline merges the platforms and fixes the names.
- The metro timetable is often published late: `estimate_metro` in `rome.rs` fills the missing days from the usual ones, and `meta.json` says from which day each line is estimated. Wherever metro times appear, show it: `useEstimates` and `EstimateNote` (a line in the facts on the Home cards).
- Rome trips have no id in the data: the importer derives one from line, terminus and times. Don't show it as a trip number.
- Always read services through `serviceDays`, which includes yesterday's trips after midnight: ATAC and metro run past 24:00 every day.
- `planner.ts` allows up to three vehicles. `connections.ts` loads only the lines near the two ends plus the whole metro, so it misses trips that need a bus, another bus and then something else. Loading every line would be too slow on a phone.
- Raw Cotral stop names look like `ARTENA | Campo Sportivo # 1021`, and route names end in `# <code>`. Never show them directly: use `stopLabel` (one line), `stopHeading` (title and detail) or `routeName` in `src/data/names.ts`. Pass the user's nicknames (`useNicknames()`, stored as `nickname` on stop favorites) to `stopLabel` so that custom names appear.
- Cotral lists each side of a road as its own stop, with the same name and a different code. `src/data/groups.ts` treats same-named stops within 150 m as one: search, departures and journeys work on the whole group (`stopGroup`), while results carry the exact `stop` to board at. Favorites and nicknames belong to the single saved stop, never to the opposite one, and the map keeps stops separate.
- The feed does not say whether a trip uses the motorway. `pipeline/src/motorway.rs` works it out by matching shapes with OpenStreetMap geometry (`pipeline/data/motorways.json`) and exports a `motorways` list per trip: `[]` means none, `null` or missing means unknown, and the UI then shows nothing.
- `src/data/favoritesBackup.ts` exports and imports favorites as JSON (`app`, `type`, `version`, `favorites`). Imports merge: they never remove favorites, and the file's nickname wins. Files already exported must stay readable, so bump its `VERSION` only for breaking changes and keep reading the older ones. On touch devices export goes through the share sheet, because downloads in an installed iOS app open a preview with no way back.
- The Home title is the direction of the front card (`directionName`): the destination's town or, when boarding in that same town, the destination stop.
- `src/data/nearby.ts` picks the Home trips by waiting time plus walking time. `pickCards` returns up to five, in display order: the most convenient trip near the user (only with a position), saved journeys, favorite stops, then varied alternatives (other destinations from the same stop, the opposite side, other stops). Repeats (same journey, or same stop and destination at a later time) always go last. Cards leave within an hour (saved journeys within three); if nothing does, the hour counts from the first trip. With a position, favorites count only within 5 km and if reachable on foot in time, with a single card for stops beyond 1.5 km; without one, all trips come from favorites. After the favorites, each network (Cotral, ATAC, Metro) not shown yet gets a card, because frequent city buses would hide the others. Cards of a saved journey end at the stop to get off at (`alight`), not at the terminus. Saved journeys may also get a card with changes (`savedConnections.ts`, `JourneyCard`), computed apart because it is slower and placed after the first card, so that the front one doesn't change. Other cards are always a single vehicle, because the destination isn't known. It works with absolute timestamps and also checks yesterday's service, for trips after midnight.
- Cotral publishes no explicit license: keep the "Dati: Cotral S.p.A." credit (Home footer) and don't present the data as official. Rome data is CC BY-SA: keep the credit to Roma Servizi per la Mobilità and the license link next to it.

## Code conventions

- `src/pages/` composes the pages; `src/components/` has the shared pieces (`PageHead`, `ListSection`, `TwoLines`, `TripRow`, `Notice`, `IconButton`, `DateField`…) and `src/hooks/` the hooks that don't read the database. Reuse them before writing new markup.
- Build links with `src/links.ts` and journey ids (`from>to`) with `src/data/journeyId.ts`.
- Icons get `aria-hidden` from the `IconContext` in `App.tsx`. An icon that carries meaning on its own needs `role="img"`, `aria-hidden={false}` and a label, like the star in `StopPicker`.
- Stops may lack coordinates: narrow them with `hasPosition` (`src/data/geo.ts`) instead of using `!`.
- UI text, route paths (`/cerca`, `/fermata/:stopId`) and comments in the app are in Italian; the pipeline (code, comments), all Markdown docs, workflows and commit messages are in English.
- The app uses `HashRouter`.
- Going back must restore the page as the user left it. Keep page state (search fields, date, side of the road) in the URL with `useUrlParams`, updating all the parameters in one call (two calls in a row both start from the old URL, so the first is lost); `src/hooks/useScrollMemory.ts` restores the scroll position per URL, and `MapPage` keeps its view and open stop in the module-level `saved` object (`src/components/map/view.ts`).
- `TripPage` groups the stops far from the user's journey behind "Altre N fermate" rows: before boarding and after alighting it shows only the nearest stop and the terminus. Open groups are kept in the URL (`prima=1`, `dopo=1`). "Viaggio" is the user's part (boarding to alighting), "corsa" the whole run. The UI also says "corse" for saved journeys (from–to pairs); "tratta" is used only in code comments, to tell them from single trips.
- `src/hooks/usePosition.ts` holds the user's position for all pages, in memory only. What is saved (`localStorage`) is the consent: on iOS the permission reads as "prompt" at every launch even when granted, so with the saved consent the app locates without waiting for a tap. A refusal clears it.
- `suggestStops` (`src/data/stopSearch.ts`) feeds the stop picker in three groups: nearby, favorites, others; a nearby favorite appears in both of the first two, with the star in one and the position icon in the other. Nearby stops are only for "Da", and there the two sides of a road stay separate, with their directions; each network in the area gets at least one, or the many city stops would hide Cotral and the metro. In "A", before typing, only stops reachable from "Da" without changing, on the chosen date and from the chosen time (`reachableStops`, which must agree with `journeysBetween`); while typing, these come first ("Senza cambi") and the others follow, because they may be reached with a change. Never by position there. On iPhone the keyboard covers the page without resizing it: `useVisibleRoom` keeps the list above it, so check changes to the picker in the simulator with the keyboard open.
- While Home looks for the position and the trips it shows `NextBusPlaceholder`, which reuses the markup classes of `CardDeck` and `NextBusCard` to keep the page from jumping: when their layout changes, change it too. Cards in the deck are all as tall as the tallest: `.route-line` stretches to fill.
- Motorway trips are marked with `MotorwayBadge` (green, with the road name, e.g. "A24", or "AUTOSTRADA" if unknown).
- `MapPage` is lazy-loaded to keep Leaflet out of the main bundle; import Leaflet only there and in `src/components/map/`.
- The service worker precaches only the app shell (plus a limited OSM tile cache). Timetables belong in IndexedDB, not in Workbox caches.

## Design

All styles are in `src/index.css`, with the tokens at the top.

- Colors come from the app icon and have a dark variant. The icon has three hand-edited sources in `public/`: `favicon.svg` (rounded), `icon.svg` (iOS, full square) and `maskable-icon.svg` (Android). Change them together, then run `generate-pwa-assets`.
- iOS paints the notch and bottom areas with a single color. So `--bar` must match `theme-color` in `index.html` (light and dark) and, for the light value, the manifest colors in `vite.config.ts`, and the page gradient (`--bg`) must start and end with it. In the installed app iOS reads that color only at launch: if the theme changes while the app is open, the notch area stays the old color until it is reopened. Updating the meta tag from JavaScript doesn't help.
- Only `.app-main` scrolls; the page itself must never be taller than the screen. The room for the tab bar at its end is `.app-main::after`, not bottom padding: Safari can leave that padding out of the scrollable area, hiding the end of the page behind the bar. Don't use `100vh`: in the installed iOS app it includes the status bar, so the page would scroll by that much, taking the header away and pushing the map controls under the tab bar. `display-mode: standalone` doesn't match when installing from the dev server, so test this with a production build.
- The look follows Liquid Glass, with one material in three forms: blurred (`--glass`) only for what floats over content (tab bar, back button, map controls, popups, dialogs); translucent (`--surface`, no `backdrop-filter`, to keep scrolling smooth) for cards, lists and page controls; tinted (with `--shine`) for primary buttons and badges. Home cards are opaque (`--solid`), because others lie under them in the deck, with a light veil of the network color at the top (`--veil-amount`, `--veil-base`); cards with changes have none. Signs keep their own colors on them: no white chips or borders. Controls inside a surface use `--fill`, not another glass layer.
- Each network has one color (`--cotral`, `--atac`, `--metro`, `--metro-a/b/c`), the same in both themes and everywhere: badges, signs, map, veil of the Home cards, filters. It must carry white text and stand out on the map and on dark surfaces. ATAC is a plum burgundy, to stay apart from the red of the M. Route colors in the feed are ignored on purpose (Cotral uses the same one for every route, ATAC has none).
- The color of a network comes from one class, `cotral`, `atac`, `metro` or `metro-a/b/c` (`routeClass` and `lineClass` in `networks.ts`), which sets `--net` (that color) and `--line` (the same for thin strokes and text, lighter in the dark theme). Don't color networks in any other way; only the bus dots on the map, drawn on canvas, repeat the values in `markers.ts`.
- Buses and trams are round, the metro is square: `RouteBadge` for lines, `NetworkIcon` for stops. The red M (`MetroSign`) always comes with the letters of the lines beside it. On the map metro stations are DOM markers outside the groups, shrinking to small colored squares from afar. Windows and popups over other content use `--dense`.
- The current choice in the tab bar and in the network filters is see-through: colored text on a tint (`--tint` for the tabs and "Tutti"; `--net` with `--pick-amount` and `--pick-ink` for a network, stronger so that the networks don't look alike), never a solid fill.
- Yellow (`--signal`) marks where to board and the favorites. Small yellow text is unreadable on light surfaces: use `--star` for text there.
- The tab bar and the network filter on the map fold down to the current choice (`useFold`): tapping it opens the others; choosing, tapping outside or Esc folds it back. The tab bar folds to the left, the filter to the right, and `--map-bottom` and `--fade` give the freed space back to the page. Detail pages keep the tab they were opened from.
- Don't animate `opacity` on small elements that change state, like the deck dots: on iOS the old one can stay lit. Change the color instead.
- Spacing comes from tokens (`--gap` between blocks, `--pad` inside surfaces, `--row`, `--near`), radii from `--radius` and `--capsule`. `.page` spaces its children with `gap`: don't add margins to them. The header, status line and pages share the same 640px column, left-aligned.
- Button labels never wrap, and `names.ts` keeps short parentheses like "(Metro B)" on one line. Check layouts down to 320px wide.
- Leaflet's stylesheet loads after ours and wins at equal specificity: prefix map overrides with `.map.leaflet-container`.
- Icons come from `react-icons` (`io5` first, outline by default and filled when active).
