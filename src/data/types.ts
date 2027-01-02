/**
 * Formato dei file pubblicati dalla GitHub Action (branch `data`).
 * Specifica completa: pipeline/README.md.
 *
 * Le tabelle sono colonnari: { fields: [...], rows: [[...]] }, null = vuoto.
 * Date: interi YYYYMMDD. Orari: secondi dalla mezzanotte (possono superare 86400).
 */

export interface Columnar {
  fields: string[]
  rows: unknown[][]
}

export interface MetaFile {
  schema_version: number
  /** hash: cambia solo quando cambiano i dati, si confronta per decidere il re-import */
  data_version: string
  generated_at: string
  source?: { url: string; sha256: string; bytes: number }
  feed_info?: Record<string, unknown>
  /** file unico con tutti gli orari; manca nei dati di esempio */
  bundle?: { file: string; bytes: number }
  coverage?: { start: number; end: number }
  /** linea → primo giorno con orari stimati; manca se sono tutti ufficiali */
  estimated?: Record<string, number>
  counts?: Record<string, number>
}

export type StopRoutesFile = Record<string, string[]>

/** Prima riga del bundle; le righe successive sono RouteFile, una per linea */
export interface BundleHeader {
  data_version: string
  stops: Columnar
  routes: Columnar
  services: Columnar
  stop_routes: StopRoutesFile
}

export interface RouteFile {
  route: string
  /** sequenze di stop_id; ogni corsa ne usa una */
  patterns: string[][]
  /**
   * schema 1: id,service,headsign,short_name,direction,pattern,shape,departures,dwell,motorways
   * schema 2: service,headsign,direction,pattern,profile,start,dwell
   */
  trips: Columnar
  /** solo schema 2: secondi dalla partenza a ogni fermata, in comune tra più corse */
  profiles?: number[][]
}

/** Riga di `trips` nello schema 2 */
export interface CompactTrip {
  service: string
  headsign: string | null
  direction: number | null
  pattern: number
  /** indice in RouteFile.profiles */
  profile: number
  /** orario di partenza dal capolinea */
  start: number
  dwell: number[] | null
}

// ---- Righe decodificate, salvate in IndexedDB ----

export interface Stop {
  id: string
  code: string | null
  name: string
  lat: number | null
  lon: number | null
  location_type?: number | null
  parent?: string | null
  /** linee di una stazione della metro, es. ["A", "B"]; null o assente per le altre fermate */
  metro?: string[] | null
}

export interface Route {
  id: string
  agency: string | null
  short_name: string | null
  long_name: string | null
  type: number
  color: string | null
  text_color: string | null
  /** nome del file in routes/<file>.json */
  file: string
  trips: number
  has_shape: boolean
}

export interface Service {
  id: string
  /** bitmask: lun=1, mar=2, mer=4, gio=8, ven=16, sab=32, dom=64 */
  days: number
  start: number
  end: number
  added: number[] | null
  removed: number[] | null
}

export interface Trip {
  id: string
  service: string
  headsign: string | null
  short_name?: string | null
  direction: number | null
  /** indice in RouteData.patterns */
  pattern: number
  shape?: string | null
  /** departures[i] = orario alla fermata patterns[pattern][i] */
  departures: number[]
  /** arrivo = partenza - dwell[i] */
  dwell: number[] | null
  /** autostrade percorse (es. A1, A24); null o assente = non si sa */
  motorways?: string[] | null
}

/** Contenuto di routes/<file>.json decodificato */
export interface RouteData {
  route_id: string
  patterns: string[][]
  trips: Trip[]
}

export interface StopRoutes {
  stop_id: string
  route_ids: string[]
}

/** "dataset" sono gli orari Cotral: il nome è rimasto da quando erano gli unici */
export type MetaRow = MetaFile & { key: 'dataset' | 'roma' }

export type FavoriteKind = 'stop' | 'journey'

export interface Favorite {
  /** es. "stop:F123" o "journey:F1>F2" */
  id: string
  kind: FavoriteKind
  label: string
  /** nome scelto dall'utente, solo per le fermate */
  nickname?: string
  /** id della fermata oppure "da>a" */
  ref: string
  created_at: number
}

export interface RecentSearch {
  /** "da>a" */
  id: string
  from: string
  to: string
  used_at: number
}
