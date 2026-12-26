import { db } from './db'
import { activeServices } from './queries'
import type { Route, Stop, Trip } from './types'

export interface Position {
  lat: number
  lon: number
}

/** Una corsa in partenza da una fermata, con gli orari come istanti (ms) */
export interface NextTrip {
  trip: Trip
  route?: Route
  stop: Stop
  departure: number
  origin?: Stop
  originTime: number
  destination?: Stop
  destinationTime: number
  /** metri in linea d'aria e secondi a piedi; assenti se non conosciamo la posizione */
  distance?: number
  walk?: number
}

const HORIZON = 24 * 3600_000
/** Prima le fermate raggiungibili a piedi, poi cerchiamo più lontano */
const RADII = [1500, 5000, 30_000]
const MAX_STOPS = 25
/** Le strade allungano la linea d'aria di circa il 30%; passo di 1,25 m/s */
const WALK_SECONDS_PER_METER = 1.3 / 1.25

function distanceMeters(a: Position, b: Position): number {
  const rad = Math.PI / 180
  const x = (b.lon - a.lon) * rad * Math.cos(((a.lat + b.lat) / 2) * rad)
  const y = (b.lat - a.lat) * rad
  return Math.hypot(x, y) * 6_371_000
}

interface Candidate {
  stop: Stop
  distance?: number
}

/** Corse che partono dalle fermate date nelle prossime 24 ore, anche a cavallo della mezzanotte */
async function upcomingFrom(candidates: Candidate[], now: number, onlyReachable: boolean): Promise<NextTrip[]> {
  const byId = new Map(candidates.map((c) => [c.stop.id, c]))
  const served = await db.stop_routes.bulkGet([...byId.keys()])
  const routeIds = [...new Set(served.flatMap((s) => s?.route_ids ?? []))]
  if (routeIds.length === 0) return []

  // Il servizio di ieri può avere corse dopo le 24:00
  const days = await Promise.all(
    [-1, 0, 1].map(async (offset) => {
      const noon = new Date(now)
      noon.setHours(12, 0, 0, 0)
      noon.setDate(noon.getDate() + offset)
      // Come in GTFS: mezzogiorno meno 12 ore, corretto anche nei cambi di ora
      return { start: noon.getTime() - 12 * 3600_000, services: await activeServices(noon) }
    }),
  )

  const datas = await db.route_data.bulkGet(routeIds)
  // Di ogni corsa teniamo solo la fermata migliore: meno attesa e meno strada a piedi
  const best = new Map<string, { score: number; data: (typeof datas)[number] & {}; trip: Trip; start: number; index: number; c: Candidate }>()
  for (const data of datas) {
    if (!data) continue
    const positions = data.patterns.map((p) => p.flatMap((id, i) => (i < p.length - 1 && byId.has(id) ? [i] : [])))
    for (const trip of data.trips) {
      for (const day of days) {
        if (!day.services.has(trip.service)) continue
        for (const i of positions[trip.pattern]) {
          const wait = day.start + trip.departures[i] * 1000 - now
          if (wait < 0 || wait > HORIZON) continue
          const c = byId.get(data.patterns[trip.pattern][i])!
          const walk = (c.distance ?? 0) * WALK_SECONDS_PER_METER * 1000
          if (onlyReachable && walk > wait) continue
          const score = wait + walk
          const key = `${trip.id}@${day.start}`
          if (score < (best.get(key)?.score ?? Infinity)) best.set(key, { score, data, trip, start: day.start, index: i, c })
        }
      }
    }
  }

  const top = [...best.values()].sort((a, b) => a.score - b.score).slice(0, 6)
  return await Promise.all(
    top.map(async ({ data, trip, start, index, c }): Promise<NextTrip> => {
      const pattern = data.patterns[trip.pattern]
      const last = pattern.length - 1
      const [route, origin, destination] = await Promise.all([
        db.routes.get(data.route_id),
        db.stops.get(pattern[0]),
        db.stops.get(pattern[last]),
      ])
      return {
        trip,
        route,
        stop: c.stop,
        departure: start + trip.departures[index] * 1000,
        origin,
        originTime: start + trip.departures[0] * 1000,
        destination,
        destinationTime: start + (trip.departures[last] - (trip.dwell?.[last] ?? 0)) * 1000,
        distance: c.distance,
        walk: c.distance === undefined ? undefined : c.distance * WALK_SECONDS_PER_METER,
      }
    }),
  )
}

/** Le prossime corse più comode: conta quanto manca e quanto è lontana la fermata */
export async function nearbyTrips(position: Position, now: number): Promise<NextTrip[]> {
  const stops: Required<Candidate>[] = []
  await db.stops.each((stop) => {
    if (stop.lat == null || stop.lon == null || (stop.location_type ?? 0) !== 0) return
    const distance = distanceMeters(position, { lat: stop.lat, lon: stop.lon })
    if (distance <= RADII[RADII.length - 1]) stops.push({ stop, distance })
  })
  stops.sort((a, b) => a.distance - b.distance)

  for (const radius of RADII) {
    const near = stops.filter((s) => s.distance <= radius).slice(0, MAX_STOPS)
    const trips = await upcomingFrom(near, now, radius === RADII[0])
    if (trips.length) return trips
  }
  return []
}

/** Senza posizione: le prossime corse dalle fermate preferite */
export async function favoriteTrips(now: number): Promise<NextTrip[]> {
  const favorites = await db.favorites.where('kind').equals('stop').toArray()
  const stops = await db.stops.bulkGet(favorites.map((f) => f.ref))
  return upcomingFrom(stops.flatMap((stop) => (stop ? [{ stop }] : [])), now, false)
}
