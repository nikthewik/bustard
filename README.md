<p align="center">
  <a href="https://nikthewik.github.io/bustard/">
    <img src="docs/screenshots/hero.webp" alt="Bustard on three phones: the stop map and the next bus, in light and dark mode">
  </a>
</p>

<p align="center">
  <b>Your next bus, tram or metro, at a glance.</b><br>
  Timetables, stops and trips for Rome and the whole of Lazio, Italy, saved on your phone and always at hand.
</p>

<p align="center">
  <a href="https://nikthewik.github.io/bustard/"><b>Open Bustard</b></a> &nbsp;|&nbsp;
  <a href="#install-it">Install it</a> &nbsp;|&nbsp;
  <a href="#how-it-works">How it works</a> &nbsp;|&nbsp;
  <a href="#development">Development</a>
</p>

# Bustard

Bustard is a **progressive web app** (PWA) for looking up public transport times in Lazio, Italy: Cotral regional buses, ATAC buses and trams, and the Rome metro.

- **Cross-platform:** it runs in the browser on iPhone, Android and computers, and installs like any other app.
- **Offline:** after the first download, the timetables are always with you, even without a connection.
- **Free:** no ads and no sign-up.

The interface is in Italian.

### Why "Bustard"?

It's a play on words. Said out loud, it sounds a lot like "bastard". Read it as **bus** + **tard**, and you get a bus and an *otarda*, the Italian name of a large bird that English speakers call, of all things, a bustard.

Hence the mascot: an *otarda* at the wheel of a bus.

### Why another bus app?

I was tired of the constant shortcomings of the official app, and of third-party apps so full of ads that something as simple as checking a bus time becomes impossible. So I made one that simply shows you the times.

> Bustard is not an official app of Cotral or ATAC. It shows scheduled times and does not account for delays.

## Take the tour

Four tabs at the bottom, **Home**, **Mappa**, **Cerca** and **Preferiti**, take you everywhere.

<p align="center">
  <img src="docs/screenshots/home.webp" alt="Home, with a card for the bus leaving in 3 minutes" width="32%">
  <img src="docs/screenshots/popup.webp" alt="A stop open on the map, with buttons for departures and renaming" width="32%">
  <img src="docs/screenshots/search.webp" alt="Search results from Roma Anagnina to Sora" width="32%">
</p>

### Home: what can I catch?

Share your position and Bustard finds the next departures around you, weighing the wait against the walk. Each card tells you:

- how long until the bus leaves, and from which stop;
- how far you have to walk, and when to set off;
- where the trip starts and ends, and whether it takes the motorway.

**Swipe the cards** to see the following buses. Tap one to open the whole trip, or use its buttons to see the stop on the map (*Dov'è la fermata*) and its full timetable (*Tutti gli orari*).

Use the switch at the top to see everything or only *Cotral*, *ATAC* or *Metro*.

The title above the cards tells you where the bus is headed. The first card is the best bus near you. Right after it come the journeys you saved, showing where to get off, and your favorite stops, if they are in the area.

You share your position once: from then on Home is ready as soon as you open the app. Only your choice is saved, never where you are.

Prefer not to share your position? Save some favorites, and Home shows their departures instead, journeys first.

### Mappa: where is the stop?

Every stop is on the map: blue dots for Cotral, burgundy for ATAC, and squares with the letter and color of the line for the metro. From afar, metro stations stay visible while bus stops are grouped into numbered circles: tap one to zoom in.

Tap a stop to see where its buses go, open its next departures, save it with the star or give it a name. Your favorites stay visible at every zoom level, as yellow stars.

The button at the bottom right centers the map on you: the light blue dot is where you are, and it follows you as you move.

### Cerca: how do I get there?

Pick where you leave from and where you're going: you can type a town, a street or a name you saved. To start from where you are, pick one of the nearest stops: each shows how far it is and where its buses go, so you can tell the two sides of a road apart. Suggestions are grouped into nearby stops, favorites and all the others. Once you've chosen where you leave from, Bustard suggests the stops you can reach **without changing**, on the date and from the time you set. Type a name to find all the others too.

Results show direct trips first, then the ones **with a change**, even between different networks: a Cotral bus to Anagnina, for example, then metro A. Tap one for step-by-step directions, with the time you have for each change.

Each result shows departure, arrival, duration and line. Change date and time, swap the two stops with one tap, or star the journey to keep it. Recent searches are one tap away.

<p align="center">
  <img src="docs/screenshots/trip.webp" alt="A trip with its timeline, where to board and where to get off" width="32%">
  <img src="docs/screenshots/stop.webp" alt="Departures from a stop, with a switch between the two sides of the road" width="32%">
  <img src="docs/screenshots/favorites.webp" alt="Favorite stops named Lavoro and Università, a saved journey, and the buttons to export and import them" width="32%">
</p>

### The trip, stop by stop

Tap any trip to follow it along a timeline. A yellow dot marks where to **get on**, and a blue line leads to where you **get off**.

Trips that take the motorway carry a green sign with its name, like **A1** or **A24**. Cotral's data doesn't include this: Bustard works it out by comparing each route with OpenStreetMap.

### The stop, day by day

All the departures from a stop, today or on any date covered by the timetable.

Stops on the two sides of a road share the same name, and it's easy to wait on the wrong one. Bustard puts them side by side as *Questa fermata* and *Fermata opposta*, and tells you where each one goes.

At metro stations you get the next trains in each direction. When the official metro times for a date are not out yet, Bustard shows the usual ones for that weekday and says that they are estimated. When another network stops within a short walk, the page links to it.

### Preferiti: your stops, your names

Call a stop *Casa*, *Lavoro* or *Università*, and that name appears everywhere: on Home, on the map and in search. Journeys can be saved too.

Favorites and searches stay on your device. They survive timetable updates, which arrive on their own.

To back up your favorites or move them to another device, tap *Esporta* at the bottom of the tab to save them as a `.json` file, then *Importa* to read it back. Importing adds to what you already have and never removes anything.

## Install it

Bustard is a web app, so there's no store to go through.

- **iPhone:** open [Bustard](https://nikthewik.github.io/bustard/) in Safari, tap *Share*, then *Add to Home Screen*.
- **Android:** open it in Chrome, then choose *Install app* or *Add to Home screen* from the menu.

The first launch downloads the timetables. After that, only map tiles need a connection, except for areas you viewed recently. Dark mode follows your phone's settings.

## How it works

1. A GitHub Action runs every day. The Rust CLI in `pipeline/` downloads the GTFS feeds of Cotral and of Rome, validates them and converts them into compact files, published on the `data` branch when they change.
2. For each of the two datasets, the app checks `meta.json` at startup and when the device comes back online. If `data_version` has changed, it downloads all the timetables in one compressed file, `bundle.ndjson.gz`.
3. The timetables are saved in IndexedDB. New ones replace the old ones only once the download is complete.

The output format is described in [pipeline/README.md](pipeline/README.md).

## Development

The app uses React, TypeScript and Vite, with `vite-plugin-pwa` (Workbox) for the service worker, Dexie for IndexedDB and Leaflet for the map. CI runs on Node.js 22.

```bash
npm install
npm run dev        # development server, without the service worker
npm run lint       # oxlint
npm run build      # type-check and production build in dist/
npm run preview    # serve dist/ on http://localhost:4173, where the PWA can be installed and works offline
```

By default the app uses the invented sample data in `public/sample-data/`. To use the real timetables, set `VITE_GTFS_BASE_URL`, either in a git-ignored `.env.local` file or on the command line:

```bash
VITE_GTFS_BASE_URL=https://raw.githubusercontent.com/nikthewik/bustard/data/ npm run dev
```

Two scripts regenerate committed files:

- `npm run sample-data` rebuilds the sample data.
- `npm run generate-pwa-assets` rebuilds the PNG and ICO icons from `public/favicon.svg`, `public/icon.svg` (iOS) and `public/maskable-icon.svg` (Android).

To work on the pipeline you need a stable Rust toolchain:

```bash
cd pipeline
cargo test --locked
cargo run --release -- --out dist
cargo run --release -- --network rome --out dist-rome
```

### Project structure

```
src/
  pages/        Home, map, search, favorites, stop and trip pages
  components/   shared UI components
  hooks/        position, sync, URL state and scroll memory
  data/         IndexedDB schema, importer and queries
  links.ts      page addresses
  index.css     design tokens and all the styles
pipeline/       Rust CLI that converts the GTFS feeds
scripts/        sample data generator
public/         icons and sample data
docs/           README images
```

## Branches and deployment

Work happens on `develop` and reaches `main` through a pull request, which runs the lint, build and pipeline tests.

A push to `main` deploys the app to GitHub Pages, unless it only changes the pipeline or Markdown files. Timetable updates come from the `data` branch and don't need a new deploy.

### Releases

Versions are tags on `main`, like `v1.0.0`, and are listed in [CHANGELOG.md](CHANGELOG.md). To publish one:

1. On `develop`, run `npm version 1.1.0 --no-git-tag-version`, add a `## 1.1.0` section to `CHANGELOG.md` and commit.
2. Merge `develop` into `main`.
3. Tag the merge commit:

```bash
git fetch origin
git tag -a v1.1.0 origin/main -m "Bustard 1.1.0"
git push origin v1.1.0
```

The tag starts `.github/workflows/release.yml`, which checks it and publishes a GitHub release with the notes from the changelog.

## Data and license

- Cotral timetables: Cotral S.p.A. The feed has no explicit license.
- ATAC and metro timetables: [Roma Servizi per la Mobilità](https://romamobilita.it/sistemi-e-tecnologie/open-data/), [CC BY-SA](https://dati.comune.roma.it/catalog/dataset/c_h501-d-9000). The converted files are shared under the same license.
- Map and motorway geometry: © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors.
- Code: [MIT License](LICENSE).
