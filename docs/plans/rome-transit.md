# Plan: ATAC buses, trams and Rome metro

Status: timetables and trips with changes are built on `feature/atac-metro`. Real time is set aside.

## What was decided

- **Timetables only for now.** Real-time feeds exist for Atac and Troiani (GTFS-RT, about every minute), but the server sends no CORS headers, so the app would need a relay. Metro in real time is unconfirmed.
- **Two independent datasets.** Rome lives in `roma/` on the `data` branch, Cotral stays in the root. Installed apps keep working and one feed failing doesn't block the other.
- **No choice of networks to download.** The Rome bundle is 1.75 MB, so everything is saved and a filter chooses what to show.
- **Changes across networks** are part of the project: up to three vehicles, with the metro in the middle.

## Measured on the feeds of 27 December 2026

| | Cotral | Rome |
| --- | --- | --- |
| Routes with trips | 4,412 | 429: 422 bus, 3 tram, 4 metro |
| Stops | 13,607 | 8,209, after merging metro platforms |
| Trips | | 257,174 in the feed, 119,776 after merging equal ones |
| Bundle | 3.7 MB | 1.75 MB (12.2 MB with the Cotral format) |

On a computer, importing Rome takes 1.4 s, a search with changes about 0.1 s and the whole database 49 MB.

## Before merging into `main`

1. Try it on a real iPhone: import time, space used, speed of the search with changes.
2. Merge into `main`: the push publishes `roma/` and deploys the app. Until `roma/` exists, the app works with Cotral only and hides the filter.
3. Refresh the README screenshots.

## Known limits

- Trips that need two buses before the metro, or three buses in a row, are not found.
- A faster bus that overtakes the previous one of the same line can be missed: in a check against an exhaustive search, 1 journey in 116 arrived 2 minutes later than the best one.
- Metromare, Roma Nord and trains are in neither feed.
- The dataset is CC BY-SA, but the single files say "unknown license": worth confirming with Roma Servizi per la Mobilità.

## Later, if wanted

Service alerts first (small, and useful on their own), then live times at stops, through a small relay that reads the feeds, caches them for 30 to 60 seconds and never receives the user's stop.
