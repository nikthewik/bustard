import { decodeColumnar } from './columnar'
import { datasetTables, db } from './db'
import type { Columnar, MetaFile, Route, RouteData, RouteFile, Service, Stop, StopRoutesFile, Trip } from './types'

/**
 * Cartella con i file della GitHub Action. In produzione:
 * VITE_GTFS_BASE_URL=https://raw.githubusercontent.com/nikthewik/bustard/data/
 * Senza variabile si usano i dati di esempio in public/sample-data/.
 */
export const DATA_BASE_URL: string = import.meta.env.VITE_GTFS_BASE_URL || `${import.meta.env.BASE_URL}sample-data/`
export const USING_SAMPLE_DATA = !import.meta.env.VITE_GTFS_BASE_URL

const SUPPORTED_SCHEMA = 1
const ROUTE_FETCH_CONCURRENCY = 12
const ROUTE_BATCH = 200

async function getJson<T>(file: string): Promise<T> {
  const res = await fetch(new URL(file, new URL(DATA_BASE_URL, location.href)), { cache: 'no-cache' })
  if (!res.ok) throw new Error(`${file}: HTTP ${res.status}`)
  return (await res.json()) as T
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length)
  let next = 0
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++
      out[i] = await fn(items[i])
    }
  })
  await Promise.all(workers)
  return out
}

export type SyncStatus = 'updated' | 'up-to-date' | 'offline' | 'error'
export type ProgressFn = (done: number, total: number) => void

/** Scarica tutti i file e sostituisce il dataset in IndexedDB. */
async function downloadAndImport(meta: MetaFile, onProgress?: ProgressFn): Promise<void> {
  const [stopsT, routesT, servicesT, stopRoutes] = await Promise.all([
    getJson<Columnar>('stops.json'),
    getJson<Columnar>('routes.json'),
    getJson<Columnar>('services.json'),
    getJson<StopRoutesFile>('stop_routes.json'),
  ])
  const stops = decodeColumnar<Stop>(stopsT)
  const routes = decodeColumnar<Route>(routesT)
  const services = decodeColumnar<Service>(servicesT)

  // Il feed reale ha ~4.500 linee (≈39 MB): scriviamo i file a blocchi invece di
  // tenerli tutti in memoria. meta viene scritto per ultimo, quindi se lo scaricamento
  // si interrompe al prossimo avvio data_version non combacia e si ricomincia.
  const tables = datasetTables()
  await db.transaction('rw', tables, async () => {
    await Promise.all(tables.map((t) => t.clear()))
    await db.stops.bulkPut(stops)
    await db.routes.bulkPut(routes)
    await db.services.bulkPut(services)
    await db.stop_routes.bulkPut(Object.entries(stopRoutes).map(([stop_id, route_ids]) => ({ stop_id, route_ids })))
  })

  let done = 0
  onProgress?.(0, routes.length)
  for (let i = 0; i < routes.length; i += ROUTE_BATCH) {
    const batch = await mapLimit(routes.slice(i, i + ROUTE_BATCH), ROUTE_FETCH_CONCURRENCY, async (r): Promise<RouteData> => {
      const file = await getJson<RouteFile>(`routes/${r.file}.json`)
      onProgress?.(++done, routes.length)
      return { route_id: r.id, patterns: file.patterns, trips: decodeColumnar<Trip>(file.trips) }
    })
    await db.route_data.bulkPut(batch)
  }
  await db.meta.put({ key: 'dataset', ...meta })
}

/**
 * Controlla meta.json: se data_version è cambiata riscarica tutto.
 * Offline continua con i dati già presenti.
 */
export async function syncData(onProgress?: ProgressFn): Promise<SyncStatus> {
  const current = await db.meta.get('dataset')
  let meta: MetaFile
  try {
    meta = await getJson<MetaFile>('meta.json')
  } catch (err) {
    console.warn('[bustard] meta.json non raggiungibile', err)
    return current ? 'offline' : 'error'
  }
  if (meta.schema_version !== SUPPORTED_SCHEMA) {
    console.error(`[bustard] schema_version ${meta.schema_version} non supportata`)
    return 'error'
  }
  if (current?.data_version === meta.data_version) return 'up-to-date'
  await downloadAndImport(meta, onProgress)
  return 'updated'
}
