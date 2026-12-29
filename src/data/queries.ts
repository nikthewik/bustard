import { db } from './db'
import { hasPosition, type LocatedStop } from './geo'
import { stopGroup } from './groups'
import { stopLabel } from './names'
import { activeServices, arrivalAt, boardingPositions, indexById, isBoardable, routeIdsOf } from './timetable'
import type { Route, RouteData, Stop, Trip } from './types'

export interface Departure {
  trip: Trip
  route?: Route
  /** la fermata esatta da cui passa la corsa, tra quelle del gruppo */
  stop: Stop
  headsign: string
  departure: number
}

export interface Journey extends Departure {
  /** Fermata in cui scendere */
  alight: Stop
  arrival: number
}

/** Una corsa trovata, prima di leggere i nomi di linea e capolinea */
type Hit<T extends Departure> = Omit<T, 'route' | 'headsign'> & { data: RouteData }

/** Orari delle linee e servizi attivi in una data */
async function loadTimetable(routeIds: string[], date: Date) {
  const [services, datas] = await Promise.all([activeServices(date), db.route_data.bulkGet(routeIds)])
  return { services, datas: datas.filter((d) => d !== undefined) }
}

const lastStopId = ({ trip, data }: { trip: Trip; data: RouteData }) => data.patterns[trip.pattern].at(-1)!

/** Mette le corse in ordine di partenza e aggiunge linea e destinazione */
async function describe<T extends Departure>(hits: Hit<T>[]) {
  const [routeRows, stopRows] = await Promise.all([
    db.routes.bulkGet([...new Set(hits.map((h) => h.data.route_id))]),
    db.stops.bulkGet([...new Set(hits.map(lastStopId))]),
  ])
  const routes = indexById(routeRows)
  const stops = indexById(stopRows)
  return hits
    .sort((a, b) => a.departure - b.departure)
    .map(({ data, ...hit }) => {
      const last = stops.get(lastStopId({ trip: hit.trip, data }))
      // Nei dati Cotral l'headsign manca spesso: vale il capolinea
      return { ...hit, route: routes.get(data.route_id), headsign: hit.trip.headsign ?? (last ? stopLabel(last) : '') }
    })
}

/** Partenze da una fermata (da ogni lato della strada) in una data, dall'orario `fromSeconds` in poi */
export async function departuresFromStop(stopId: string, date: Date, fromSeconds = 0): Promise<Departure[]> {
  const group = indexById(await stopGroup(stopId))
  const { services, datas } = await loadTimetable(await routeIdsOf([...group.keys()]), date)

  const hits: Hit<Departure>[] = []
  for (const data of datas) {
    const positions = boardingPositions(data.patterns, group)
    for (const trip of data.trips) {
      if (!services.has(trip.service)) continue
      for (const i of positions[trip.pattern]) {
        const departure = trip.departures[i]
        const stop = group.get(data.patterns[trip.pattern][i])!
        if (departure >= fromSeconds) hits.push({ trip, data, stop, departure })
      }
    }
  }
  return describe(hits)
}

/**
 * Corse dirette tra due fermate, da qualunque lato della strada. Se una corsa tocca più
 * fermate dello stesso gruppo si sale all'ultima e si scende alla prima.
 */
export async function journeysBetween(fromId: string, toId: string, date: Date, fromSeconds = 0): Promise<Journey[]> {
  const [from, to] = (await Promise.all([stopGroup(fromId), stopGroup(toId)])).map(indexById)
  if (from.has(toId)) return []
  const [leaving, arriving] = await Promise.all([routeIdsOf([...from.keys()]), routeIdsOf([...to.keys()])])
  const { services, datas } = await loadTimetable(leaving.filter((id) => arriving.includes(id)), date)

  const hits: Hit<Journey>[] = []
  for (const data of datas) {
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
      const { i, j, stop, alight } = end
      hits.push({ trip, data, stop, alight, departure: trip.departures[i], arrival: arrivalAt(trip, j) })
    }
  }
  return describe(hits)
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
      arrival: arrivalAt(trip, i),
    })),
  }
}

/** Fermate da disegnare sulla mappa */
export async function mapStops(): Promise<LocatedStop[]> {
  return (await db.stops.toArray()).filter(isBoardable).filter(hasPosition)
}
