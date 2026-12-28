import { decodeColumnar } from './columnar'
import { datasetTables, db } from './db'
import { ROME_PREFIX } from './networks'
import type {
  BundleHeader,
  Columnar,
  CompactTrip,
  MetaFile,
  MetaRow,
  Route,
  RouteData,
  RouteFile,
  Service,
  Stop,
  StopRoutesFile,
  Trip,
} from './types'

/**
 * Cartella con i file della GitHub Action. In produzione:
 * VITE_GTFS_BASE_URL=https://raw.githubusercontent.com/nikthewik/bustard/data/
 * Senza variabile si usano i dati di esempio in public/sample-data/.
 */
const DATA_BASE_URL: string = import.meta.env.VITE_GTFS_BASE_URL || `${import.meta.env.BASE_URL}sample-data/`
export const USING_SAMPLE_DATA = !import.meta.env.VITE_GTFS_BASE_URL

/** Una rete con i propri file: si scarica e si aggiorna per conto suo */
interface Source {
  key: MetaRow['key']
  /** sottocartella di DATA_BASE_URL */
  folder: string
  schema: number
  /** Orari di una linea, dal formato di questo schema */
  decode: (file: RouteFile) => RouteData
  /** Può mancare sul server: non è un errore */
  optional?: boolean
}

const SOURCES: Source[] = [
  { key: 'dataset', folder: '', schema: 1, decode: decodeRoute },
  { key: 'roma', folder: 'roma/', schema: 2, decode: decodeCompactRoute, optional: true },
]

const ROUTE_FETCH_CONCURRENCY = 12
const ROUTE_BATCH = 200

function decodeRoute(file: RouteFile): RouteData {
  return { route_id: file.route, patterns: file.patterns, trips: decodeColumnar<Trip>(file.trips) }
}

/**
 * Nello schema 2 le corse non hanno un id. Lo ricaviamo da linea, capolinea e orari, così un
 * indirizzo aperto prima di un aggiornamento non finisce per mostrare un'altra corsa.
 */
function decodeCompactRoute({ route, patterns, profiles = [], trips }: RouteFile): RouteData {
  const used = new Map<string, number>()
  return {
    route_id: route,
    patterns,
    trips: decodeColumnar<CompactTrip>(trips).map(({ profile, start, ...trip }) => {
      const times = profiles[profile]
      const key = [route, patterns[trip.pattern][0].replace(ROME_PREFIX, ''), start, times[times.length - 1]].join('.')
      const same = used.get(key) ?? 0
      used.set(key, same + 1)
      return { ...trip, id: same ? `${key}.${same}` : key, departures: times.map((seconds) => start + seconds) }
    }),
  }
}

class HttpError extends Error {
  readonly status: number
  constructor(file: string, status: number) {
    super(`${file}: HTTP ${status}`)
    this.status = status
  }
}

async function fetchData(file: string): Promise<Response> {
  const res = await fetch(new URL(file, new URL(DATA_BASE_URL, location.href)), { cache: 'no-cache' })
  if (!res.ok) throw new HttpError(file, res.status)
  return res
}

const getJson = async <T>(file: string) => (await (await fetchData(file)).json()) as T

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
type ProgressFn = (progress: SyncProgress) => void

interface Dataset {
  header: Omit<BundleHeader, 'data_version'>
  routeFiles: AsyncIterable<RouteFile[]>
}

/** Scarica un file intero, segnalando i byte ricevuti */
async function getBytes(file: string, total: number, onProgress?: ProgressFn): Promise<Blob> {
  const { body } = await fetchData(file)
  if (!body) throw new Error(`${file}: risposta vuota`)
  const chunks: Uint8Array<ArrayBuffer>[] = []
  const reader = body.getReader()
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
async function openBundle(
  folder: string,
  meta: MetaFile,
  bundle: { file: string; bytes: number },
  onProgress?: ProgressFn,
): Promise<Dataset> {
  const lines = readLines(await getBytes(folder + bundle.file, bundle.bytes, onProgress))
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
async function openFiles(folder: string): Promise<Dataset> {
  const [stops, routes, services, stop_routes] = await Promise.all([
    getJson<Columnar>(`${folder}stops.json`),
    getJson<Columnar>(`${folder}routes.json`),
    getJson<Columnar>(`${folder}services.json`),
    getJson<StopRoutesFile>(`${folder}stop_routes.json`),
  ])
  const files = decodeColumnar<Route>(routes).map((r) => r.file)

  async function* routeFiles() {
    for (let i = 0; i < files.length; i += ROUTE_BATCH) {
      yield await mapLimit(files.slice(i, i + ROUTE_BATCH), ROUTE_FETCH_CONCURRENCY, (f) => getJson<RouteFile>(`${folder}routes/${f}.json`))
    }
  }
  return { header: { stops, routes, services, stop_routes }, routeFiles: routeFiles() }
}

/** Toglie le righe di una sola rete, riconosciute dal prefisso dell'id */
async function clearSource(source: Source) {
  const end = `${ROME_PREFIX}\uffff`
  for (const table of datasetTables()) {
    if (source.key === 'roma') await table.where(':id').between(ROME_PREFIX, end).delete()
    else {
      await table.where(':id').below(ROME_PREFIX).delete()
      await table.where(':id').above(end).delete()
    }
  }
}

/**
 * Scarica gli orari di una rete e sostituisce quelli in IndexedDB.
 * Gli orari nuovi vanno prima in route_data_next, a blocchi per non tenerli tutti in
 * memoria. Lo scambio avviene alla fine in un'unica transazione: se qualcosa si
 * interrompe prima, restano intatti gli orari già salvati.
 */
async function downloadAndImport(source: Source, meta: MetaFile, onProgress?: ProgressFn): Promise<void> {
  const { folder } = source
  const { header, routeFiles } = await (meta.bundle ? openBundle(folder, meta, meta.bundle, onProgress) : openFiles(folder))
  const stops = decodeColumnar<Stop>(header.stops)
  const routes = decodeColumnar<Route>(header.routes)
  const services = decodeColumnar<Service>(header.services)
  const stopRoutes = Object.entries(header.stop_routes).map(([stop_id, route_ids]) => ({ stop_id, route_ids }))

  const next = db.route_data_next
  await next.clear()
  let done = 0
  for await (const files of routeFiles) {
    await next.bulkPut(files.map(source.decode))
    done += files.length
    onProgress?.({ phase: 'save', done, total: routes.length })
  }

  await db.transaction('rw', [...datasetTables(), db.meta, next], async () => {
    const count = await next.count()
    if (count !== routes.length) throw new Error(`orari incompleti: ${count} linee su ${routes.length}`)
    await clearSource(source)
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
    await db.meta.put({ key: source.key, ...meta })
  })
}

/**
 * Controlla meta.json: se data_version è cambiata riscarica tutto.
 * Offline continua con i dati già presenti.
 */
async function checkAndImport(source: Source, onProgress?: ProgressFn): Promise<SyncStatus> {
  const current = await db.meta.get(source.key)
  let meta: MetaFile
  try {
    meta = await getJson<MetaFile>(`${source.folder}meta.json`)
  } catch (err) {
    if (source.optional && err instanceof HttpError && err.status === 404) return 'up-to-date'
    console.warn(`[bustard] ${source.folder}meta.json non raggiungibile`, err)
    return current ? 'offline' : 'error'
  }
  if (meta.schema_version !== source.schema) {
    console.error(`[bustard] ${source.folder}schema_version ${meta.schema_version} non supportata`)
    return 'error'
  }
  if (current?.data_version === meta.data_version) return 'up-to-date'
  await downloadAndImport(source, meta, onProgress)
  return 'updated'
}

/** Dal più importante da dire all'utente */
const STATUSES: SyncStatus[] = ['error', 'offline', 'updated', 'up-to-date']

/** Le reti una dopo l'altra: se una non si aggiorna le altre proseguono */
async function syncSources(onProgress?: ProgressFn): Promise<SyncStatus> {
  const results: SyncStatus[] = []
  for (const source of SOURCES) {
    try {
      results.push(await checkAndImport(source, onProgress))
    } catch (err) {
      console.error(`[bustard] aggiornamento di ${source.folder || 'Cotral'} non riuscito`, err)
      results.push('error')
    }
  }
  return STATUSES.find((s) => results.includes(s))!
}

/** Una sola sincronizzazione alla volta, anche con l'app aperta in più schede */
export async function syncData(onProgress?: ProgressFn): Promise<SyncStatus> {
  if (!navigator.locks) return syncSources(onProgress)
  return await navigator.locks.request('bustard-sync', () => syncSources(onProgress))
}
