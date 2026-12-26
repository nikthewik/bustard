import { decodeColumnar } from './columnar'
import { datasetTables, db } from './db'
import type { BundleHeader, Columnar, MetaFile, Route, RouteData, RouteFile, Service, Stop, StopRoutesFile, Trip } from './types'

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

const dataUrl = (file: string) => new URL(file, new URL(DATA_BASE_URL, location.href))

async function getJson<T>(file: string): Promise<T> {
  const res = await fetch(dataUrl(file), { cache: 'no-cache' })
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
export interface SyncProgress {
  phase: 'download' | 'save'
  done: number
  total: number
}
export type ProgressFn = (progress: SyncProgress) => void

interface Dataset {
  header: Omit<BundleHeader, 'data_version'>
  routeFiles: AsyncIterable<RouteFile[]>
}

/** Scarica un file intero, segnalando i byte ricevuti */
async function getBytes(file: string, total: number, onProgress?: ProgressFn): Promise<Blob> {
  const res = await fetch(dataUrl(file), { cache: 'no-cache' })
  if (!res.ok || !res.body) throw new Error(`${file}: HTTP ${res.status}`)
  const chunks: Uint8Array<ArrayBuffer>[] = []
  const reader = res.body.getReader()
  let done = 0
  for (;;) {
    const r = await reader.read()
    if (r.done) break
    chunks.push(r.value)
    done += r.value.length
    onProgress?.({ phase: 'download', done, total })
  }
  return new Blob(chunks)
}

async function* readLines(blob: Blob): AsyncGenerator<string> {
  // Alcuni server decomprimono già i .gz (Content-Encoding): guardiamo i primi byte
  const magic = new Uint8Array(await blob.slice(0, 2).arrayBuffer())
  const gzipped = magic[0] === 0x1f && magic[1] === 0x8b
  const bytes = gzipped ? blob.stream().pipeThrough(new DecompressionStream('gzip')) : blob.stream()
  const reader = bytes.pipeThrough(new TextDecoderStream()).getReader()
  // I pezzi di una riga lunga vengono uniti solo alla fine
  let parts: string[] = []
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    const lines = value.split('\n')
    for (let i = 0; i < lines.length - 1; i++) {
      parts.push(lines[i])
      yield parts.join('')
      parts = []
    }
    parts.push(lines[lines.length - 1])
  }
  const last = parts.join('')
  if (last) yield last
}

/** File unico compresso: la prima riga ha le tabelle comuni, poi una riga per linea */
async function openBundle(meta: MetaFile, bundle: { file: string; bytes: number }, onProgress?: ProgressFn): Promise<Dataset> {
  const lines = readLines(await getBytes(bundle.file, bundle.bytes, onProgress))
  const first = await lines.next()
  if (first.done) throw new Error(`${bundle.file}: file vuoto`)
  const header = JSON.parse(first.value) as BundleHeader
  // Per qualche minuto dopo una pubblicazione la cache può dare meta.json e bundle di versioni diverse
  if (header.data_version !== meta.data_version) throw new Error(`${bundle.file}: versione diversa da meta.json`)

  async function* routeFiles() {
    let batch: RouteFile[] = []
    for await (const line of lines) {
      batch.push(JSON.parse(line) as RouteFile)
      if (batch.length === ROUTE_BATCH) {
        yield batch
        batch = []
      }
    }
    if (batch.length) yield batch
  }
  return { header, routeFiles: routeFiles() }
}

/** File separati: usati per i dati di esempio e per i dati pubblicati senza bundle */
async function openFiles(): Promise<Dataset> {
  const [stops, routes, services, stop_routes] = await Promise.all([
    getJson<Columnar>('stops.json'),
    getJson<Columnar>('routes.json'),
    getJson<Columnar>('services.json'),
    getJson<StopRoutesFile>('stop_routes.json'),
  ])
  const files = decodeColumnar<Route>(routes).map((r) => r.file)

  async function* routeFiles() {
    for (let i = 0; i < files.length; i += ROUTE_BATCH) {
      yield await mapLimit(files.slice(i, i + ROUTE_BATCH), ROUTE_FETCH_CONCURRENCY, (f) => getJson<RouteFile>(`routes/${f}.json`))
    }
  }
  return { header: { stops, routes, services, stop_routes }, routeFiles: routeFiles() }
}

/**
 * Scarica il dataset e sostituisce quello in IndexedDB.
 * Gli orari nuovi vanno prima in route_data_next, a blocchi per non tenerli tutti in
 * memoria. Lo scambio avviene alla fine in un'unica transazione: se qualcosa si
 * interrompe prima, restano intatti gli orari già salvati.
 */
async function downloadAndImport(meta: MetaFile, onProgress?: ProgressFn): Promise<void> {
  const { header, routeFiles } = await (meta.bundle ? openBundle(meta, meta.bundle, onProgress) : openFiles())
  const stops = decodeColumnar<Stop>(header.stops)
  const routes = decodeColumnar<Route>(header.routes)
  const services = decodeColumnar<Service>(header.services)
  const stopRoutes = Object.entries(header.stop_routes).map(([stop_id, route_ids]) => ({ stop_id, route_ids }))

  const next = db.route_data_next
  await next.clear()
  let done = 0
  for await (const files of routeFiles) {
    await next.bulkPut(
      files.map((f): RouteData => ({ route_id: f.route, patterns: f.patterns, trips: decodeColumnar<Trip>(f.trips) })),
    )
    done += files.length
    onProgress?.({ phase: 'save', done, total: routes.length })
  }

  const tables = datasetTables()
  await db.transaction('rw', [...tables, next], async () => {
    const count = await next.count()
    if (count !== routes.length) throw new Error(`orari incompleti: ${count} linee su ${routes.length}`)
    await Promise.all(tables.map((t) => t.clear()))
    await db.stops.bulkPut(stops)
    await db.routes.bulkPut(routes)
    await db.services.bulkPut(services)
    await db.stop_routes.bulkPut(stopRoutes)
    let batch = await next.orderBy('route_id').limit(ROUTE_BATCH).toArray()
    while (batch.length) {
      await db.route_data.bulkPut(batch)
      batch = await next.where('route_id').above(batch[batch.length - 1].route_id).limit(ROUTE_BATCH).toArray()
    }
    await next.clear()
    await db.meta.put({ key: 'dataset', ...meta })
  })
}

/**
 * Controlla meta.json: se data_version è cambiata riscarica tutto.
 * Offline continua con i dati già presenti.
 */
async function checkAndImport(onProgress?: ProgressFn): Promise<SyncStatus> {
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

/** Una sola sincronizzazione alla volta, anche con l'app aperta in più schede */
export async function syncData(onProgress?: ProgressFn): Promise<SyncStatus> {
  if (!navigator.locks) return checkAndImport(onProgress)
  return await navigator.locks.request('bustard-sync', () => checkAndImport(onProgress))
}
