# bustard
React PWA for Cotral bus timetables: stop map, trip search and favorites, all offline with IndexedDB. GTFS data is fetched and processed by a Rust-powered GitHub Action.

## Data pipeline

`pipeline/` contains `bustard-gtfs`, a Rust CLI that downloads the Cotral GTFS feed, validates it
and converts it into compact JSON files. The `GTFS data` workflow runs it daily and publishes the
files to the `data` branch. See [pipeline/README.md](pipeline/README.md) for the output format.
