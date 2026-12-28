import { db } from './db'
import { favoriteStops } from './favorites'
import { distanceMeters, hasPosition, type Position } from './geo'
import { isSameStop, stopGroup } from './groups'
import { NETWORKS, stopNetwork, type Network } from './networks'
import { activeServices, arrivalAt, boardingPositions, isBoardable, routeIdsOf } from './timetable'
import type { Route, RouteData, Stop, Trip } from './types'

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
  /** rispetto alla prima corsa proposta */
  relation: 'first' | 'same' | 'opposite' | 'other'
}

interface NearbyTrips {
  /** le corse da sfogliare: la più comoda, poi alternative di lato, fermata o destinazione diversa */
  cards: NextTrip[]
  /** le altre, in ordine di comodità */
  later: NextTrip[]
}

const NO_TRIPS: NearbyTrips = { cards: [], later: [] }

const MAX_CARDS = 5
const MAX_LATER = 5
/** Un'alternativa ha senso se parte non troppo dopo la prima corsa */
const ALTERNATIVE_WINDOW = 3 * 3600_000

const HORIZON = 24 * 3600_000
/** Prima le fermate raggiungibili a piedi, poi cerchiamo più lontano */
const RADII = [1500, 5000, 30_000]
/** Per ogni rete */
const MAX_STOPS = 25
/** Le strade allungano la linea d'aria di circa il 30%; passo di 1,25 m/s */
const WALK_SECONDS_PER_METER = 1.3 / 1.25

interface Candidate {
  stop: Stop
  distance?: number
}

/** Una corsa trovata, prima di leggere i nomi di linea e capolinea */
interface Hit {
  score: number
  data: RouteData
  trip: Trip
  start: number
  index: number
  c: Candidate
}

/** Sceglie corse diverse tra loro: fermata opposta, altre fermate vicine, poi altre destinazioni */
function pickCards(sorted: Hit[], preferred?: Set<string>): Hit[] {
  const first = sorted.find((h) => preferred?.has(h.c.stop.id)) ?? sorted[0]
  if (!first) return []
  const others = sorted.filter((h) => h !== first)
  const soon = others.filter((h) => h.score <= first.score + ALTERNATIVE_WINDOW)
  const cards = [first]
  const add = (hit?: Hit) => {
    if (hit && cards.length < MAX_CARDS && !cards.includes(hit)) cards.push(hit)
  }

  // I bus di città passano di continuo: senza questo nasconderebbero gli altri mezzi
  for (const n of NETWORKS) {
    if (n !== stopNetwork(first.c.stop)) add(soon.find((h) => stopNetwork(h.c.stop) === n))
  }
  add(others.find((h) => h.c.stop.id !== first.c.stop.id && isSameStop(h.c.stop, first.c.stop)))
  for (const h of soon) if (!cards.some((c) => isSameStop(c.c.stop, h.c.stop))) add(h)
  const destination = (h: Hit) => h.data.patterns[h.trip.pattern].at(-1)
  for (const h of soon) if (!cards.some((c) => destination(c) === destination(h))) add(h)
  return [first, ...cards.slice(1).sort((a, b) => a.score - b.score)]
}

/** Ieri, oggi e domani: il servizio di ieri può avere corse dopo le 24:00 */
const serviceDays = (now: number) =>
  Promise.all(
    [-1, 0, 1].map(async (offset) => {
      const noon = new Date(now)
      noon.setHours(12, 0, 0, 0)
      noon.setDate(noon.getDate() + offset)
      // Come in GTFS: mezzogiorno meno 12 ore, corretto anche nei cambi di ora
      return { start: noon.getTime() - 12 * 3600_000, services: await activeServices(noon) }
    }),
  )

/** Aggiunge linea, capolinea e orari a una corsa trovata */
async function toNextTrip({ data, trip, start, index, c }: Hit, relation: NextTrip['relation']): Promise<NextTrip> {
  const pattern = data.patterns[trip.pattern]
  const last = pattern.length - 1
  const at = (seconds: number) => start + seconds * 1000
  const [route, origin, destination] = await Promise.all([
    db.routes.get(data.route_id),
    db.stops.get(pattern[0]),
    db.stops.get(pattern[last]),
  ])
  return {
    trip,
    route,
    stop: c.stop,
    departure: at(trip.departures[index]),
    origin,
    originTime: at(trip.departures[0]),
    destination,
    destinationTime: at(arrivalAt(trip, last)),
    distance: c.distance,
    walk: c.distance === undefined ? undefined : c.distance * WALK_SECONDS_PER_METER,
    relation,
  }
}

/** Corse che partono dalle fermate date nelle prossime 24 ore, anche a cavallo della mezzanotte */
async function upcomingFrom(
  candidates: Candidate[],
  now: number,
  onlyReachable: boolean,
  preferred?: Set<string>,
): Promise<NearbyTrips> {
  const byId = new Map(candidates.map((c) => [c.stop.id, c]))
  const routeIds = await routeIdsOf([...byId.keys()])
  if (routeIds.length === 0) return NO_TRIPS

  const days = await serviceDays(now)
  const datas = await db.route_data.bulkGet(routeIds)
  // Di ogni corsa teniamo solo la fermata migliore: meno attesa e meno strada a piedi
  const best = new Map<string, Hit>()
  for (const data of datas) {
    if (!data) continue
    const positions = boardingPositions(data.patterns, byId)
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

  const sorted = [...best.values()].sort((a, b) => a.score - b.score)
  const cards = pickCards(sorted, preferred)
  if (cards.length === 0) return NO_TRIPS
  const first = cards[0].c.stop
  const relation = (stop: Stop, i: number): NextTrip['relation'] =>
    i === 0 ? 'first' : stop.id === first.id ? 'same' : isSameStop(stop, first) ? 'opposite' : 'other'
  const later = sorted.filter((h) => !cards.includes(h)).slice(0, MAX_LATER)

  const all = await Promise.all([...cards, ...later].map((hit, i) => toNextTrip(hit, relation(hit.c.stop, i))))
  return { cards: all.slice(0, cards.length), later: all.slice(cards.length) }
}

/** Le prossime corse più comode: conta quanto manca e quanto è lontana la fermata */
export async function nearbyTrips(position: Position, now: number, network?: Network): Promise<NearbyTrips> {
  const stops: Required<Candidate>[] = []
  await db.stops.each((stop) => {
    if (!hasPosition(stop) || !isBoardable(stop) || (network && stopNetwork(stop) !== network)) return
    const distance = distanceMeters(position, stop)
    if (distance <= RADII[RADII.length - 1]) stops.push({ stop, distance })
  })
  stops.sort((a, b) => a.distance - b.distance)

  for (const radius of RADII) {
    const inside = stops.filter((s) => s.distance <= radius)
    const near = NETWORKS.flatMap((n) => inside.filter((s) => stopNetwork(s.stop) === n).slice(0, MAX_STOPS))
    const trips = await upcomingFrom(near, now, radius === RADII[0])
    if (trips.cards.length) return trips
  }
  return NO_TRIPS
}

/** Senza posizione: le prossime corse dalle fermate preferite, e come alternativa da quelle opposte */
export async function favoriteTrips(now: number, network?: Network): Promise<NearbyTrips> {
  const favorites = await favoriteStops().toArray()
  const stops = (await Promise.all(favorites.map((f) => stopGroup(f.ref)))).flat()
  const shown = stops.filter((stop) => !network || stopNetwork(stop) === network)
  return upcomingFrom(shown.map((stop) => ({ stop })), now, false, new Set(favorites.map((f) => f.ref)))
}
