# bustard

React PWA for Cotral bus timetables: stop map, trip search and favorites, all offline with IndexedDB. GTFS data is fetched and processed by a Rust-powered GitHub Action.

## Data pipeline

`pipeline/` contains `bustard-gtfs`, a Rust CLI that downloads the Cotral GTFS feed, validates it
and converts it into compact JSON files. The `GTFS data` workflow runs it daily and publishes the
files to the `data` branch. See [pipeline/README.md](pipeline/README.md) for the output format.
## App (PWA)

Stack: Vite + React + TypeScript, `vite-plugin-pwa` (Workbox) per il service worker, Dexie per IndexedDB, Leaflet + OpenStreetMap per la mappa, react-icons (Ionicons) per le icone. Interfaccia in italiano.

```bash
npm install
npm run dev        # sviluppo (service worker disattivato)
npm run build      # build di produzione in dist/
npm run preview    # serve dist/ su http://localhost:4173: qui la PWA è installabile e funziona offline
```

### Dati

L'app legge i file pubblicati dalla GitHub Action (formato colonnare, specifica in `pipeline/README.md`) e li salva in IndexedDB. A ogni avvio, e quando il dispositivo torna online, scarica `meta.json`; se `data_version` è cambiata scarica `bundle.ndjson.gz`, un unico file compresso con tutti gli orari, altrimenti usa i dati locali. I nuovi orari sostituiscono i vecchi solo a scaricamento completato. Se `meta.json` non indica un bundle (dati di esempio), l'app legge i file separati.

- Senza configurazione usa i **dati di esempio** in `public/sample-data/` (fermate e orari inventati, rigenerabili con `npm run sample-data`).
- Per i dati reali: `VITE_GTFS_BASE_URL=https://raw.githubusercontent.com/nikthewik/bustard/data/ npm run build`

### Struttura

```
src/
  data/        tipi, schema Dexie, importer, query (partenze, tratte, corse), corse vicine, fermate unite (groups.ts), nomi, preferiti
  pages/       HomePage (prossimo bus vicino), MapPage (mappa fermate), SearchPage (cerca corsa), FavoritesPage, StopPage, TripPage
  components/  StopPicker, TripRow, CardDeck, MotorwayBadge, RenameDialog, StopTitle, FavoriteButton, RouteBadge, DataStatusBar, UpdatePrompt
```

Icone PWA generate da `public/favicon.svg`, `public/icon.svg` (iOS) e `public/maskable-icon.svg` (Android) con `npm run generate-pwa-assets`.

### Pubblicazione

Il workflow `Deploy to GitHub Pages` compila l'app e la pubblica su <https://nikthewik.github.io/bustard/> a ogni push su `main`. In locale la stessa build si ottiene con `BASE_PATH=/bustard/ npm run build`. Gli orari si aggiornano da soli dal branch `data`, senza un nuovo deploy.
