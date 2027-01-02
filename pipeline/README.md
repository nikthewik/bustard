# bustard-gtfs

A Rust CLI that downloads a GTFS feed (Cotral, or Rome with `--network rome`), validates it
and converts it into compact static JSON files that the Bustard PWA loads into IndexedDB.

The `GTFS data` workflow (`.github/workflows/gtfs-data.yml`) runs it every day and
on demand, and publishes the result to the `data` branch. The PWA can read the files from:

```
https://raw.githubusercontent.com/nikthewik/bustard/data/<file>
```

Cotral is in the root of the branch and Rome in `roma/`, each with its own `meta.json`, so that
they update independently. If the Rome feed cannot be converted, the workflow keeps the files
already published.

(raw.githubusercontent.com sends `Access-Control-Allow-Origin: *`, so `fetch()` works from any origin.)

## Sources and licenses

### Cotral

- Official feed: `http://travel.mob.cotralspa.it:7777/GTFS/GTFS_COTRAL.zip`, as listed in the
  [Transitland atlas](https://github.com/transitland/transitland-atlas/blob/main/feeds/cotralspa.it.dmfr.json).
  Only plain HTTP works; the HTTPS endpoint on port 4443 serves a certificate for another host.
- Fallback: `https://proxy.busone.app/cotral/gtfs.zip`, a community mirror listed in the
  [Mobility Database](https://mobilitydatabase.org/feeds/gtfs/mdb-3386). It is only used when
  the official server cannot be reached; `meta.json` records which one was used.
- Cotral does not publish an explicit license for the feed. Show "Dati: Cotral S.p.A." in the
  app and do not present the data as official.

### Rome

- Official feed: `https://romamobilita.it/sites/default/files/rome_static_gtfs.zip`, about 69 MB and
  updated almost daily, published by
  [Roma Servizi per la Mobilità](https://romamobilita.it/sistemi-e-tecnologie/open-data/). It covers
  Atac, the other city bus operators, trams and metro A, B, B1 and C, but not Metromare, Roma Nord
  or trains.
- License: [CC BY-SA](https://dati.comune.roma.it/catalog/dataset/c_h501-d-9000). Credit the
  publisher and share the converted files under the same license.

### Motorways

- `data/motorways.json` holds the motorway geometry, © OpenStreetMap contributors (ODbL). It comes
  from the Overpass query `way["highway"="motorway"](40.7,11.2,43.1,14.3);out tags geom;`, keeping
  A1, A1dir, A12, A24, A25, A90 and A91, simplified to 4 m. It rarely needs refreshing.

## Usage

```sh
cargo run --release -- --out dist                 # download the official feed
cargo run --release -- --input feed.zip --out dist  # use a local zip
cargo run --release -- --network rome --out dist-rome  # the Rome feed
cargo run --release -- --help
```

The run fails (exit code 2) and writes nothing when the feed does not pass validation:

- a required file or column is missing (`agency`, `stops`, `routes`, `trips`, `stop_times`, and
  `calendar` or `calendar_dates`);
- more than `--max-error-ratio` (default 1%) of the rows of any check are bad: duplicate ids,
  references to unknown trips/stops/routes/services, unparsable times, stops without coordinates…
  (below that share, bad rows are dropped and listed as warnings in `report.json`);
- fewer stops/routes/trips than `--min-stops`/`--min-routes`/`--min-trips`;
- every service date is in the past (unless `--allow-expired`).

Missing times at intermediate stops are interpolated. Routes without valid trips are left out.

## Output format (schema_version 1)

Tables use a columnar layout to save space: `{"fields": [...], "rows": [[...], ...]}`, where each
row lists its values in the order of `fields`. Empty optional values are `null`.
Dates are integers `YYYYMMDD`. Times are seconds after midnight of the service day and can go
past 86400 for trips after midnight, as in GTFS.

| File | Content |
| --- | --- |
| `meta.json` | Version and summary. Download it first and compare `data_version` with the stored one to know whether anything changed. |
| `bundle.ndjson.gz` | All the timetable data in one file, which is what the PWA downloads (see below). |
| `agencies.json` | `id, name, url, timezone, lang, phone` |
| `stops.json` | `id, code, name, lat, lon, location_type, parent`. `lat`/`lon` are `null` when the feed has no valid position. |
| `routes.json` | `id, agency, short_name, long_name, type, color, text_color, file, trips, has_shape`. Sorted by line number. `file` is the name of the route's files below. |
| `services.json` | `id, days, start, end, added, removed`: `calendar.txt` and `calendar_dates.txt` merged. `days` is a bitmask, Monday = 1, Tuesday = 2 … Sunday = 64. `added`/`removed` are exception dates. |
| `stop_routes.json` | `{ "<stop_id>": ["<route_id>", ...] }`: which routes serve each stop, to know which route files to load for a stop. |
| `routes/<file>.json` | Trips and stop times of one route (see below). |
| `shapes/<file>.json` | `{ "<shape_id>": "<encoded polyline>" }` for the route, Google polyline format, precision 5. Only when `has_shape` is true. |
| `report.json` | Validation warnings of this run. Not part of `data_version`. |

### `meta.json`

```json
{
  "schema_version": 1,
  "data_version": "f6ee5d8b2f9d94df",
  "generated_at": "2026-12-07T03:31:12Z",
  "source": { "url": "http://…/GTFS_COTRAL.zip", "sha256": "…", "bytes": 17304712 },
  "feed_info": { "publisher_name": "…", "publisher_url": "…", "lang": "it", "start_date": 20261201, "end_date": 20261231, "version": "…" },
  "bundle": { "file": "bundle.ndjson.gz", "bytes": 3700000 },
  "coverage": { "start": 20261201, "end": 20270131 },
  "counts": { "agencies": 1, "stops": 9000, "routes": 4000, "trips": 100000, "stop_times": 3000000, "patterns": 4000, "services": 1, "shape_files": 4000 }
}
```

Rome may also have `"estimated": { "rm:MEA": 20270101 }`: for each metro line, the first day with
estimated times (see [Estimated metro times](#estimated-metro-times)). Without it, all times are official.

`data_version` is a hash of all the data files and of the bundle format: it changes only when one of them does.

### `bundle.ndjson.gz`

Gzipped text with one JSON value per line, so that it can be read without parsing it all at once:

1. `{ "data_version", "stops", "routes", "services", "stop_routes" }`: the content of the files with
   the same names. `data_version` must match `meta.json`; if not, one of the two is a stale cached copy.
2. every following line is the content of one `routes/<file>.json`, as many as the rows of `routes`.

Shapes and agencies are not included.

### `routes/<file>.json`

```json
{
  "route": "R10",
  "patterns": [["S1", "S2"], ["S2", "S1"]],
  "trips": {
    "fields": ["id", "service", "headsign", "short_name", "direction", "pattern", "shape", "departures", "dwell", "motorways"],
    "rows": [
      ["T1", "FER", "Frascati", null, 0, 0, "SH1", [21600, 22860], [0, 60], ["A1"]]
    ]
  }
}
```

- `patterns` are the distinct stop sequences of the route; a trip's `pattern` is an index into it.
- `departures[i]` is the departure time at `patterns[pattern][i]`.
- `dwell` is `null` when arrival equals departure at every stop; otherwise
  `arrival[i] = departures[i] - dwell[i]`.
- `motorways` lists the motorways the trip uses for at least 2 km, longest stretch first. It is
  empty when there are none and `null` when the trip has no shape. The feed does not say this:
  it is computed by matching the shape with `data/motorways.json`. Names are OpenStreetMap `ref`s;
  `A1dir` is the branch towards Rome and `A90` the Grande Raccordo Anulare.
- Trips are sorted by their first departure.

To list the departures from a stop on a date: read `stop_routes[stop]`, load those route files,
keep trips whose service runs on that date (`days` bit for the weekday and `start <= date <= end`,
or the date is in `added`, and not in `removed`), and read the time at every position of the
stop in the trip's pattern.

## Compact format (schema_version 2)

Used for Rome. The files are the same as above, with these differences (see `src/rome.rs`):

- Every id starts with `rm:`, because 233 route ids also exist in the Cotral feed.
- `stops.json` has the fields `id, code, name, lat, lon, metro`. The platforms of a metro station
  are merged into one stop (`rm:M-termini`), with its lines in `metro` (`["A", "B", "B1"]`). It is
  `null` for the other stops. Stops without trips are left out.
- Metro lines are named `A`, `B`, `B1` and `C`, and their trips have no headsign: use the last stop.
- The feed has a service for each day, so the same trip is repeated on every date. Equal trips are
  merged, and services are lists of dates in `added`. Dates before yesterday are dropped, so
  `data_version` changes every day.
- There are no shapes and no `motorways`.

In `routes/<file>.json` trips have no id, and running times are shared:

```json
{
  "route": "rm:MEA",
  "patterns": [["rm:M-anagnina", "rm:M-cinecitta"]],
  "profiles": [[0, 120]],
  "trips": {
    "fields": ["service", "headsign", "direction", "pattern", "profile", "start", "dwell"],
    "rows": [["rm:12", null, 0, 0, 0, 19800, null]]
  }
}
```

`departures[i]` is `start + profiles[profile][i]`.

### Estimated metro times

The feed has the metro timetable one month at a time, and the new month can be late: on 2 January
2027 it had buses until 3 February but metro A and B only until 31 December. The missing days, up to
the last day of the feed, are filled from the past ones still in it (`estimate_metro` in `src/rome.rs`):

- working days, Saturdays and Sundays take the most common timetable of the same weekday, not the
  latest, which is reduced at the end of December;
- public holidays take the timetable of the last ordinary holiday, or else of a Sunday;
- 24, 25, 26 and 31 December, 1 January and 1 May have a timetable of their own and are never copied
  if there is anything else.

Lines are treated one by one and buses are never estimated. Official times replace the estimates as
soon as the feed has them. If the feed has no metro at all, the conversion fails, so the published
files stay. The first estimated day of each line is in `meta.json` and in `estimated.json`, which is
there only to be part of `data_version`.
