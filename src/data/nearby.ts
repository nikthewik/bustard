import { db } from './db'
import { distanceMeters, hasPosition, type Position } from './geo'
import { isSameStop, stopGroup } from './groups'
import { journeyEnds } from './journeyId'
import { NETWORKS, stopNetwork, type Network } from './networks'
import { activeServices, arrivalAt, boardingPositions, isBoardable, routeIdsOf, terminusId } from './timetable'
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
  /** dove scendere, se la corsa percorre una tratta salvata */
  alight?: Stop
  alightTime?: number
  /** metri in linea d'aria e secondi a piedi; assenti se non conosciamo la posizione */
  distance?: number
  walk?: number
  /** rispetto alla prima corsa proposta */
  relation: 'first' | 'same' | 'opposite' | 'other'
  /** parte da una fermata preferita o percorre una tratta preferita */
  favorite: boolean
}

interface NearbyTrips {
  /** le corse da sfogliare, scelte da pickCards */
  cards: NextTrip[]
  /** le altre, in ordine di comodità */
  later: NextTrip[]
}

const NO_TRIPS: NearbyTrips = { cards: [], later: [] }

const MAX_CARDS = 5
const MAX_LATER = 5
/** Card riservate a tratte e fermate preferite */
const MAX_SAVED_CARDS = 3
/** Con la posizione, fino a quanti metri cerchiamo i preferiti */
export const FAVORITE_RADIUS = 5000
/** Le card sono corse che partono entro un'ora; una tratta salvata interessa anche un po' più tardi */
const SOON = 3600_000
export const JOURNEY_WINDOW = 3 * 3600_000

const HORIZON = 24 * 3600_000
/** Prima le fermate raggiungibili a piedi, poi cerchiamo più lontano */
const RADII = [1500, 5000, 30_000]
/** Per ogni rete */
const MAX_STOPS = 25
/** Le strade allungano la linea d'aria di circa il 30%; passo di 1,25 m/s */
export const WALK_SECONDS_PER_METER = 1.3 / 1.25

/** Tratta preferita, con le fermate in cui può finire */
interface Journey {
  ref: string
  ends: Set<string>
}

interface Candidate {
  stop: Stop
  distance?: number
  /** vale ogni corsa che parte da qui; altrimenti solo quelle dei preferiti */
  anyTrip: boolean
  favorite?: boolean
  /** tratte preferite che partono da qui */
  journeys?: Journey[]
}

/** Una corsa trovata, prima di leggere i nomi di linea e capolinea */
interface Hit {
  /** ms fino alla partenza, da soli e con la strada a piedi */
  wait: number
  score: number
  data: RouteData
  trip: Trip
  start: number
  index: number
  c: Candidate
  /** parte da una fermata preferita */
  favorite: boolean
  /** tratta preferita che percorre, e posizione della fermata in cui scendere */
  journey?: string
  alight?: number
}

const isSameTrip = (a: Hit, b: Hit) => a.trip.id === b.trip.id && a.start === b.start

/** Stessa fermata e stessa destinazione, a un altro orario */
const isSameRide = (a: Hit, b: Hit) => a.c.stop.id === b.c.stop.id && terminusId(a.data, a.trip) === terminusId(b.data, b.trip)

/**
 * Sceglie le corse da sfogliare, già nell'ordine in cui si vedono:
 * 1. con la posizione, la corsa più comoda vicino all'utente;
 * 2. le tratte salvate;
 * 3. le fermate preferite: con la posizione, più sono vicine e più card hanno;
 * 4. per arrivare a cinque: le reti che mancano, altre destinazioni dalla stessa fermata, il lato opposto, altre fermate.
 * Le corse ripetute (stessa tratta, o stessa fermata e destinazione) vanno in fondo, dopo le altre.
 */
function pickCards(sorted: Hit[], located: boolean): Hit[] {
  const soonest = sorted[0]
  if (!soonest) return []
  const wanted = sorted.find((h) => (located ? h.c.anyTrip : h.journey || h.favorite))
  // Ma una corsa di domani non passa davanti a un'altra che parte tra poco
  const best = wanted && wanted.wait <= soonest.wait + JOURNEY_WINDOW ? wanted : soonest
  const { wait: firstWait } = located ? best : soonest
  // Se nella prossima ora non parte niente, contiamo dalla prima corsa utile
  const within = (time: number) => {
    const end = firstWait <= SOON ? time : firstWait + time
    return sorted.filter((h) => h.wait <= end)
  }
  const cards: Hit[] = []
  const add = (hit?: Hit) => {
    if (hit && cards.length < MAX_CARDS && !cards.some((c) => isSameTrip(c, hit))) cards.push(hit)
  }
  const isNew = (h: Hit) => !cards.some((c) => isSameTrip(c, h) || isSameRide(c, h))

  if (located) add(best)

  // La prossima corsa di ogni tratta; se la tratta è una sola, anche quella dopo
  const journeys = within(JOURNEY_WINDOW).filter((h) => h.journey)
  const nextOfEach = journeys.filter((h, i) => journeys.findIndex((other) => other.journey === h.journey) === i)
  const journeyCards = () => cards.filter((c) => c.journey).length
  for (const h of nextOfEach) if (journeyCards() < MAX_SAVED_CARDS) add(h)
  for (const h of journeys) if (journeyCards() < 2) add(h)

  const soon = within(SOON)
  const others = soon.filter((h) => !h.journey)
  let anchor = best
  if (located) {
    const isFar = (h: Hit) => (h.c.distance ?? 0) > RADII[0]
    for (const h of others.filter((h) => h.favorite)) {
      if (cards.filter((c) => c.journey || c.favorite).length >= MAX_SAVED_CARDS) break
      if (isFar(h) && cards.some((c) => c.favorite && !c.journey && isFar(c))) continue
      if (isNew(h)) add(h)
    }
  } else {
    anchor = others.find((h) => h.favorite) ?? (best.journey ? others[0] : best) ?? best
    add(anchor)
  }

  // I preferiti lontani hanno solo i posti qui sopra
  const pool = others.filter((h) => h.c.anyTrip)
  // I bus di città passano di continuo: senza questo nasconderebbero gli altri mezzi
  for (const n of NETWORKS) {
    if (!cards.some((c) => stopNetwork(c.c.stop) === n)) add(pool.find((h) => stopNetwork(h.c.stop) === n))
  }
  const fromAnchor = (h: Hit) => h.c.stop.id === anchor.c.stop.id
  add(pool.find((h) => fromAnchor(h) && isNew(h)))
  if (!located) for (const h of pool) if (h.favorite && !cards.some((c) => c.c.stop.id === h.c.stop.id)) add(h)
  add(pool.find((h) => !fromAnchor(h) && isSameStop(h.c.stop, anchor.c.stop) && isNew(h)))
  for (const h of pool) if (!cards.some((c) => isSameStop(c.c.stop, h.c.stop))) add(h)
  for (const h of pool) if (isNew(h)) add(h)
  for (const h of soon) if (h.c.anyTrip) add(h)

  const repeats = cards.filter((h, i) =>
    cards.slice(0, i).some((c) => (h.journey && c.journey === h.journey) || isSameRide(c, h)),
  )
  return [...cards.filter((h) => !repeats.includes(h)), ...repeats.sort((a, b) => a.wait - b.wait)]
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
async function toNextTrip(hit: Hit, relation: NextTrip['relation']): Promise<NextTrip> {
  const { data, trip, start, index, c, alight } = hit
  const pattern = data.patterns[trip.pattern]
  const last = pattern.length - 1
  const at = (seconds: number) => start + seconds * 1000
  const [route, origin, destination, alightStop] = await Promise.all([
    db.routes.get(data.route_id),
    db.stops.get(pattern[0]),
    db.stops.get(pattern[last]),
    alight === undefined ? undefined : db.stops.get(pattern[alight]),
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
    alight: alightStop,
    alightTime: alight === undefined ? undefined : at(arrivalAt(trip, alight)),
    distance: c.distance,
    walk: c.distance === undefined ? undefined : c.distance * WALK_SECONDS_PER_METER,
    relation,
    favorite: hit.favorite || hit.journey !== undefined,
  }
}

/**
 * Corse che partono dalle fermate date nelle prossime 24 ore, anche a cavallo della mezzanotte, dalla più comoda.
 * Di ognuna teniamo la fermata migliore, cioè meno attesa e meno strada a piedi, e a parte quelle dei preferiti.
 */
async function findHits(candidates: Candidate[], now: number, onlyReachable: boolean): Promise<Hit[]> {
  const byId = new Map(candidates.map((c) => [c.stop.id, c]))
  const [days, datas] = await Promise.all([
    serviceDays(now),
    routeIdsOf([...byId.keys()]).then((ids) => db.route_data.bulkGet(ids)),
  ])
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
          const pattern = data.patterns[trip.pattern]
          const c = byId.get(pattern[i])!
          const walk = (c.distance ?? 0) * WALK_SECONDS_PER_METER * 1000
          // Un preferito che non si raggiunge in tempo non ha la precedenza
          const reachable = walk <= wait
          if (onlyReachable && !reachable) continue
          const favorite = reachable && !!c.favorite
          const journeys = ((reachable && c.journeys) || []).flatMap(({ ref, ends }) => {
            const alight = pattern.findIndex((id, j) => j > i && ends.has(id))
            return alight < 0 ? [] : [{ journey: ref, alight }]
          })
          if (!c.anyTrip && !favorite && !journeys.length) continue
          const score = wait + walk
          for (const saved of journeys.length ? journeys : [undefined]) {
            const key = `${trip.id}@${day.start}@${saved?.journey ?? favorite}`
            if (score < (best.get(key)?.score ?? Infinity)) {
              best.set(key, { wait, score, data, trip, start: day.start, index: i, c, favorite, ...saved })
            }
          }
        }
      }
    }
  }

  return [...best.values()].sort((a, b) => a.score - b.score)
}

/** Sceglie le corse da mostrare tra quelle trovate. `located`: la ricerca parte dalla posizione dell'utente */
async function chooseTrips(sorted: Hit[], located: boolean): Promise<NearbyTrips> {
  const cards = pickCards(sorted, located)
  if (cards.length === 0) return NO_TRIPS
  const first = cards[0].c.stop
  const relation = (stop: Stop, i: number): NextTrip['relation'] =>
    i === 0 ? 'first' : stop.id === first.id ? 'same' : isSameStop(stop, first) ? 'opposite' : 'other'
  const later: Hit[] = []
  for (const h of sorted) {
    if (later.length === MAX_LATER) break
    if (![...cards, ...later].some((other) => isSameTrip(other, h))) later.push(h)
  }

  const all = await Promise.all([...cards, ...later].map((hit, i) => toNextTrip(hit, relation(hit.c.stop, i))))
  return { cards: all.slice(0, cards.length), later: all.slice(cards.length) }
}

/** Fermate preferite e di partenza delle tratte preferite */
async function favoriteCandidates(): Promise<Map<string, Candidate>> {
  const candidates = new Map<string, Candidate>()
  const at = (stop: Stop) => {
    const known = candidates.get(stop.id) ?? { stop, anyTrip: false }
    candidates.set(stop.id, known)
    return known
  }
  for (const { kind, ref } of await db.favorites.toArray()) {
    if (kind === 'stop') {
      const stop = await db.stops.get(ref)
      if (stop) at(stop).favorite = true
    } else {
      const [from, to] = await Promise.all(journeyEnds(ref).map(stopGroup))
      const ends = new Set(to.map((s) => s.id))
      for (const stop of from) (at(stop).journeys ??= []).push({ ref, ends })
    }
  }
  return candidates
}

/**
 * Le prossime corse più comode: conta quanto manca e quanto è lontana la fermata.
 * Subito dopo la prima vengono i preferiti, se sono in zona.
 */
export async function nearbyTrips(position: Position, now: number, network?: Network): Promise<NearbyTrips> {
  const favorites = await favoriteCandidates()
  const stops: { stop: Stop; distance: number }[] = []
  await db.stops.each((stop) => {
    if (!hasPosition(stop) || !isBoardable(stop) || (network && stopNetwork(stop) !== network)) return
    const distance = distanceMeters(position, stop)
    if (distance <= RADII[RADII.length - 1]) stops.push({ stop, distance })
  })
  stops.sort((a, b) => a.distance - b.distance)

  let trips = NO_TRIPS
  for (const radius of RADII) {
    const inside = stops.filter((s) => s.distance <= radius)
    const near = NETWORKS.flatMap((n) => inside.filter((s) => stopNetwork(s.stop) === n).slice(0, MAX_STOPS))
    if (near.length === 0) continue
    const nearIds = new Set(near.map((s) => s.stop.id))
    const candidates = stops
      .filter(({ stop, distance }) => nearIds.has(stop.id) || (distance <= FAVORITE_RADIUS && favorites.has(stop.id)))
      .map((s) => ({ ...favorites.get(s.stop.id), ...s, anyTrip: nearIds.has(s.stop.id) }))
    trips = await chooseTrips(await findHits(candidates, now, radius === RADII[0]), true)
    // Se rispondono solo i preferiti, guardiamo anche le altre fermate un po' più lontane
    if (trips.cards.some((t) => nearIds.has(t.stop.id))) break
  }
  return trips
}

/** Senza posizione: le prossime corse dei preferiti, poi le altre dalle stesse fermate e da quelle opposte */
export async function favoriteTrips(now: number, network?: Network): Promise<NearbyTrips> {
  const candidates = await favoriteCandidates()
  for (const { stop } of [...candidates.values()]) {
    for (const side of await stopGroup(stop.id)) candidates.set(side.id, { stop: side, ...candidates.get(side.id), anyTrip: true })
  }
  const shown = [...candidates.values()].filter((c) => !network || stopNetwork(c.stop) === network)
  return chooseTrips(await findHits(shown, now, false), false)
}
