import { db } from './db'
import { getNicknames } from './favorites'
import { stopLabel } from './names'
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

/** Cerca per nome, codice o nome scelto dall'utente. Senza testo restituisce le fermate preferite. */
export async function searchStops(text: string, limit = 20): Promise<Stop[]> {
  const words = normalize(text).split(/[\s,]+/).filter(Boolean)
  const nicknames = await getNicknames()
  if (words.length === 0) {
    const favorites = await db.favorites.where('kind').equals('stop').reverse().sortBy('created_at')
    return (await db.stops.bulkGet(favorites.slice(0, limit).map((f) => f.ref))).filter((s) => s !== undefined)
  }

  const found: { stop: Stop; rank: number }[] = []
  await db.stops.each((stop) => {
    if ((stop.location_type ?? 0) !== 0) return
    const nickname = nicknames.get(stop.id)
    const name = normalize(`${nickname ?? ''} ${stop.name} ${stop.code ?? ''}`)
    if (!words.every((w) => name.includes(w))) return
    found.push({ stop, rank: nickname ? 0 : normalize(stop.name).startsWith(words[0]) ? 1 : 2 })
  })
  // A parità, prima le fermate servite da più linee: di solito sono i capolinea e le stazioni
  const served = await db.stop_routes.bulkGet(found.map((f) => f.stop.id))
  return found
    .map((f, i) => ({ ...f, routes: served[i]?.route_ids.length ?? 0 }))
    .sort((x, y) => x.rank - y.rank || y.routes - x.routes)
    .slice(0, limit)
    .map((f) => f.stop)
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
  headsign: string
  departure: number
}

/** Partenze da una fermata in una data, dall'orario `fromSeconds` in poi */
export async function departuresFromStop(stopId: string, date: Date, fromSeconds = 0): Promise<Departure[]> {
  const sr = await db.stop_routes.get(stopId)
  if (!sr) return []
  const [services, datas, routes] = await Promise.all([
    activeServices(date),
    db.route_data.bulkGet(sr.route_ids),
    routesById(sr.route_ids),
  ])

  const hits: { trip: Trip; data: RouteData; departure: number }[] = []
  for (const data of datas) {
    if (!data) continue
    const positions = data.patterns.map((p) => p.flatMap((id, i) => (id === stopId && i < p.length - 1 ? [i] : [])))
    for (const trip of data.trips) {
      if (!services.has(trip.service)) continue
      for (const i of positions[trip.pattern]) {
        const t = trip.departures[i]
        if (t >= fromSeconds) hits.push({ trip, data, departure: t })
      }
    }
  }
  const names = await headsigns(hits)
  return hits
    .sort((a, b) => a.departure - b.departure)
    .map(({ trip, data, departure }) => ({
      trip,
      route: routes.get(data.route_id),
      headsign: names.get(trip.id) ?? '',
      departure,
    }))
}

export interface Journey extends Departure {
  arrival: number
}

/** Corse dirette che passano da `fromId` e poi da `toId` */
export async function journeysBetween(fromId: string, toId: string, date: Date, fromSeconds = 0): Promise<Journey[]> {
  const [a, b] = await Promise.all([db.stop_routes.get(fromId), db.stop_routes.get(toId)])
  if (!a || !b) return []
  const common = a.route_ids.filter((id) => b.route_ids.includes(id))
  const [services, datas, routes] = await Promise.all([
    activeServices(date),
    db.route_data.bulkGet(common),
    routesById(common),
  ])

  const hits: { trip: Trip; data: RouteData; departure: number; arrival: number }[] = []
  for (const data of datas) {
    if (!data) continue
    for (const trip of data.trips) {
      if (!services.has(trip.service)) continue
      const p = data.patterns[trip.pattern]
      const i = p.indexOf(fromId)
      const j = i < 0 ? -1 : p.indexOf(toId, i + 1)
      if (j < 0 || trip.departures[i] < fromSeconds) continue
      hits.push({
        trip,
        data,
        departure: trip.departures[i],
        arrival: trip.departures[j] - (trip.dwell?.[j] ?? 0),
      })
    }
  }
  const names = await headsigns(hits)
  return hits
    .sort((x, y) => x.departure - y.departure)
    .map(({ trip, data, departure, arrival }) => ({
      trip,
      route: routes.get(data.route_id),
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
