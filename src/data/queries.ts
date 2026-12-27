import { db } from './db'
import { getNicknames } from './favorites'
import { groupStops, stopGroup } from './groups'
import { stopLabel, type Nicknames } from './names'
import type { Route, RouteData, Service, Stop, Trip } from './types'
import { toGtfsDate } from './time'

/** Bit del giorno: lun=1 … dom=64. Date.getDay() restituisce dom=0. */
function dayBit(date: Date): number {
  return 1 << ((date.getDay() + 6) % 7)
}

export function serviceRunsOn(s: Service, date: Date): boolean {
  const ymd = toGtfsDate(date)
  if (s.removed?.includes(ymd)) return false
  if (s.added?.includes(ymd)) return true
  return s.start <= ymd && ymd <= s.end && (s.days & dayBit(date)) !== 0
}

export async function activeServices(date: Date): Promise<Set<string>> {
  const all = await db.services.toArray()
  return new Set(all.filter((s) => serviceRunsOn(s, date)).map((s) => s.id))
}

function normalize(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
}

/**
 * Fermate raggiungibili da una fermata con una corsa diretta, in un giorno qualsiasi.
 * Comprende quelle vicine con lo stesso nome, perché la ricerca le considera insieme.
 */
export async function reachableStops(stopId: string): Promise<Set<string>> {
  const from = new Set((await stopGroup(stopId)).map((s) => s.id))
  const served = await db.stop_routes.bulkGet([...from])
  const datas = await db.route_data.bulkGet([...new Set(served.flatMap((s) => s?.route_ids ?? []))])
  const direct = new Set<string>()
  for (const data of datas) {
    for (const pattern of data?.patterns ?? []) {
      const start = pattern.findIndex((id) => from.has(id))
      if (start >= 0) for (const id of pattern.slice(start + 1)) direct.add(id)
    }
  }
  const out = new Set<string>()
  for (const group of groupStops(await db.stops.toArray())) {
    if (group.some((s) => from.has(s.id)) || !group.some((s) => direct.has(s.id))) continue
    for (const s of group) out.add(s.id)
  }
  return out
}

/**
 * Cerca per nome, codice o nome scelto dall'utente. Senza testo restituisce le fermate preferite.
 * `allowed` limita i risultati (e senza testo aggiunge ai preferiti le fermate più servite).
 */
export async function searchStops(text: string, limit = 20, allowed?: Set<string>): Promise<Stop[]> {
  const words = normalize(text).split(/[\s,]+/).filter(Boolean)
  const nicknames = await getNicknames()
  if (words.length === 0) {
    const favorites = await db.favorites.where('kind').equals('stop').reverse().sortBy('created_at')
    const saved = (await db.stops.bulkGet(favorites.map((f) => f.ref))).filter((s) => s !== undefined)
    if (!allowed) return saved.slice(0, limit)
    const ids = [...allowed]
    const [stops, routes] = await Promise.all([db.stops.bulkGet(ids), db.stop_routes.bulkGet(ids)])
    const busiest = stops
      .flatMap((stop, i) => (stop ? [{ stop, routes: routes[i]?.route_ids.length ?? 0 }] : []))
      .sort((x, y) => y.routes - x.routes)
      .map((x) => x.stop)
    const first = saved.filter((s) => allowed.has(s.id))
    return [...first, ...oncePerGroup(busiest, nicknames).filter((s) => !first.some((f) => f.id === s.id))].slice(0, limit)
  }

  const found: { stop: Stop; rank: number }[] = []
  await db.stops.each((stop) => {
    if ((stop.location_type ?? 0) !== 0 || (allowed && !allowed.has(stop.id))) return
    const nickname = nicknames.get(stop.id)
    const name = normalize(`${nickname ?? ''} ${stop.name} ${stop.code ?? ''}`)
    if (!words.every((w) => name.includes(w))) return
    found.push({ stop, rank: nickname ? 0 : normalize(stop.name).startsWith(words[0]) ? 1 : 2 })
  })
  // A parità, prima le fermate servite da più linee: di solito sono i capolinea e le stazioni
  const served = await db.stop_routes.bulkGet(found.map((f) => f.stop.id))
  const sorted = found
    .map((f, i) => ({ ...f, routes: served[i]?.route_ids.length ?? 0 }))
    .sort((x, y) => x.rank - y.rank || y.routes - x.routes)
    .map((f) => f.stop)
  return oncePerGroup(sorted, nicknames).slice(0, limit)
}

/**
 * Una sola voce per gruppo: la prima, che è la più rilevante. Le fermate con un nome scelto
 * dall'utente restano voci a sé, così il nome non sembra valere anche per quella opposta.
 */
function oncePerGroup(sorted: Stop[], nicknames: Nicknames): Stop[] {
  const keep = new Set(
    groupStops(sorted).flatMap((g) => {
      const plain = g.find((s) => !nicknames.has(s.id))
      return [...g.filter((s) => nicknames.has(s.id)), ...(plain ? [plain] : [])]
    }),
  )
  return sorted.filter((s) => keep.has(s))
}

/** Capolinea della corsa, usato quando manca l'headsign (frequente nei dati Cotral) */
async function headsigns(entries: { trip: Trip; data: RouteData }[]): Promise<Map<string, string>> {
  const lastIds = [...new Set(entries.map(({ trip, data }) => data.patterns[trip.pattern].at(-1)!))]
  const stops = new Map((await db.stops.bulkGet(lastIds)).filter(Boolean).map((s) => [s!.id, stopLabel(s!)]))
  const out = new Map<string, string>()
  for (const { trip, data } of entries) {
    out.set(trip.id, trip.headsign ?? stops.get(data.patterns[trip.pattern].at(-1)!) ?? '')
  }
  return out
}

async function routesById(ids: string[]): Promise<Map<string, Route>> {
  return new Map((await db.routes.bulkGet(ids)).filter(Boolean).map((r) => [r!.id, r!]))
}

export interface Departure {
  trip: Trip
  route?: Route
  /** la fermata esatta da cui passa la corsa, tra quelle del gruppo */
  stop: Stop
  headsign: string
  departure: number
}

const byStopId = (stops: Stop[]) => new Map(stops.map((s) => [s.id, s]))

/** Linee che passano da almeno una delle fermate */
async function routeIdsOf(stops: Stop[]): Promise<Set<string>> {
  const served = await db.stop_routes.bulkGet(stops.map((s) => s.id))
  return new Set(served.flatMap((s) => s?.route_ids ?? []))
}

/** Partenze da una fermata (da ogni lato della strada) in una data, dall'orario `fromSeconds` in poi */
export async function departuresFromStop(stopId: string, date: Date, fromSeconds = 0): Promise<Departure[]> {
  const group = byStopId(await stopGroup(stopId))
  const routeIds = [...(await routeIdsOf([...group.values()]))]
  if (routeIds.length === 0) return []
  const [services, datas, routes] = await Promise.all([
    activeServices(date),
    db.route_data.bulkGet(routeIds),
    routesById(routeIds),
  ])

  const hits: { trip: Trip; data: RouteData; stop: Stop; departure: number }[] = []
  for (const data of datas) {
    if (!data) continue
    const positions = data.patterns.map((p) => p.flatMap((id, i) => (group.has(id) && i < p.length - 1 ? [i] : [])))
    for (const trip of data.trips) {
      if (!services.has(trip.service)) continue
      for (const i of positions[trip.pattern]) {
        const t = trip.departures[i]
        const stop = group.get(data.patterns[trip.pattern][i])!
        if (t >= fromSeconds) hits.push({ trip, data, stop, departure: t })
      }
    }
  }
  const names = await headsigns(hits)
  return hits
    .sort((a, b) => a.departure - b.departure)
    .map(({ trip, data, stop, departure }) => ({
      trip,
      route: routes.get(data.route_id),
      stop,
      headsign: names.get(trip.id) ?? '',
      departure,
    }))
}

export interface Journey extends Departure {
  /** Fermata in cui scendere */
  alight: Stop
  arrival: number
}

/**
 * Corse dirette tra due fermate, da qualunque lato della strada. Se una corsa tocca più
 * fermate dello stesso gruppo si sale all'ultima e si scende alla prima.
 */
export async function journeysBetween(fromId: string, toId: string, date: Date, fromSeconds = 0): Promise<Journey[]> {
  const [fromStops, toStops] = await Promise.all([stopGroup(fromId), stopGroup(toId)])
  const from = byStopId(fromStops)
  const to = byStopId(toStops)
  if (from.has(toId)) return []
  const [a, b] = await Promise.all([routeIdsOf(fromStops), routeIdsOf(toStops)])
  const common = [...a].filter((id) => b.has(id))
  if (common.length === 0) return []
  const [services, datas, routes] = await Promise.all([
    activeServices(date),
    db.route_data.bulkGet(common),
    routesById(common),
  ])

  const hits: { trip: Trip; data: RouteData; stop: Stop; alight: Stop; departure: number; arrival: number }[] = []
  for (const data of datas) {
    if (!data) continue
    const ends = data.patterns.map((p) => {
      let i = p.findIndex((id) => from.has(id))
      const j = i < 0 ? -1 : p.findIndex((id, n) => n > i && to.has(id))
      if (j < 0) return undefined
      for (let n = i + 1; n < j; n++) if (from.has(p[n])) i = n
      return { i, j, stop: from.get(p[i])!, alight: to.get(p[j])! }
    })
    for (const trip of data.trips) {
      const end = ends[trip.pattern]
      if (!end || !services.has(trip.service) || trip.departures[end.i] < fromSeconds) continue
      hits.push({
        trip,
        data,
        stop: end.stop,
        alight: end.alight,
        departure: trip.departures[end.i],
        arrival: trip.departures[end.j] - (trip.dwell?.[end.j] ?? 0),
      })
    }
  }
  const names = await headsigns(hits)
  return hits
    .sort((x, y) => x.departure - y.departure)
    .map(({ trip, data, stop, alight, departure, arrival }) => ({
      trip,
      route: routes.get(data.route_id),
      stop,
      alight,
      headsign: names.get(trip.id) ?? '',
      departure,
      arrival,
    }))
}

export interface TripStop {
  stop?: Stop
  stop_id: string
  arrival: number
  departure: number
}

/** Fermate di una corsa con gli orari */
export async function tripStops(routeId: string, tripId: string): Promise<{ route?: Route; trip?: Trip; stops: TripStop[] }> {
  const [data, route] = await Promise.all([db.route_data.get(routeId), db.routes.get(routeId)])
  const trip = data?.trips.find((t) => t.id === tripId)
  if (!data || !trip) return { route, trip, stops: [] }
  const ids = data.patterns[trip.pattern]
  const stops = await db.stops.bulkGet(ids)
  return {
    route,
    trip,
    stops: ids.map((stop_id, i) => ({
      stop_id,
      stop: stops[i],
      departure: trip.departures[i],
      arrival: trip.departures[i] - (trip.dwell?.[i] ?? 0),
    })),
  }
}
