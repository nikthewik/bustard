import { db } from './db'
import { directionsFrom } from './directions'
import { favoriteStops, nicknamesOf } from './favorites'
import { distanceMeters, hasPosition, type Position } from './geo'
import { groupStops, isSameStop, stopGroup } from './groups'
import { indexById, isBoardable, loadTimetable, routeCounts, routeIdsOf } from './timetable'
import type { Stop } from './types'

/** Minuscole e senza accenti */
const normalize = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

/**
 * Fermate raggiungibili da una fermata con una corsa diretta che parte nella data scelta, da
 * `fromSeconds` in poi: le stesse per cui journeysBetween trova dei risultati.
 * Comprende quelle vicine con lo stesso nome, perché la ricerca le considera insieme.
 */
export async function reachableStops(stopId: string, date: Date, fromSeconds: number): Promise<Set<string>> {
  const from = new Set((await stopGroup(stopId)).map((s) => s.id))
  const { services, datas } = await loadTimetable(await routeIdsOf([...from]), date)
  const direct = new Set<string>()
  for (const data of datas) {
    for (const trip of data.trips) {
      if (!services.has(trip.service)) continue
      // Se la corsa passa più volte dalla partenza, conta l'ultima prima dell'arrivo
      let boarding = -1
      data.patterns[trip.pattern].forEach((id, i) => {
        if (from.has(id)) boarding = i
        else if (boarding >= 0 && trip.departures[boarding] >= fromSeconds) direct.add(id)
      })
    }
  }
  const out = new Set<string>()
  for (const group of groupStops(await db.stops.toArray())) {
    if (group.some((s) => from.has(s.id)) || !group.some((s) => direct.has(s.id))) continue
    for (const s of group) out.add(s.id)
  }
  return out
}

/** Quante fermate mostrare al massimo in ogni gruppo di suggerimenti */
const MAX_NEARBY = 5
const MAX_OTHERS = 8

interface NearbyStop {
  stop: Stop
  distance: number
  /** Dove vanno le corse che partono da qui, dalla direzione più frequente */
  directions: string[]
}

interface Suggestions {
  nearby: NearbyStop[]
  favorites: Stop[]
  others: Stop[]
}

interface Options {
  /** Limita i risultati e, senza testo, aggiunge ai preferiti le fermate più servite */
  allowed?: Set<string>
  /** Se presente, propone anche le fermate vicine, escluse quelle accanto a `awayFrom` */
  position?: Position
  awayFrom?: Stop
}

/**
 * Cerca per nome, codice o nome scelto dall'utente. Senza testo propone le fermate vicine e le
 * preferite. Una preferita vicina compare in entrambi i gruppi; le altre non ripetono nessuna delle due.
 */
export async function suggestStops(text: string, { allowed, position, awayFrom }: Options): Promise<Suggestions> {
  const words = normalize(text).split(/[\s,]+/).filter(Boolean)
  const saved = await favoriteStops().reverse().sortBy('created_at')
  const nicknames = nicknamesOf(saved)
  const stops = (await db.stops.toArray()).filter((s) => isBoardable(s) && (!allowed || allowed.has(s.id)))
  const matches = (stop: Stop) => {
    const name = normalize(`${nicknames.get(stop.id) ?? ''} ${stop.name} ${stop.code ?? ''}`)
    return words.every((w) => name.includes(w))
  }

  const nearby = position ? await nearbyStops(stops, position, matches, awayFrom) : []

  const byId = indexById(stops)
  const favorites = saved.flatMap((f) => {
    const stop = byId.get(f.ref)
    return stop && matches(stop) ? [stop] : []
  })
  if (!words.length && !allowed) return { nearby, favorites, others: [] }

  // L'altro lato di una fermata già proposta è un doppione, salvo che questa abbia un nome scelto
  // dall'utente, che vale solo per il suo lato
  const proposed = [...nearby.map((n) => n.stop), ...favorites]
  const shown = new Set(proposed.map((s) => s.id))
  const same = proposed.filter((s) => !nicknames.has(s.id))
  const rank = (stop: Stop) => (words.length && normalize(stop.name).startsWith(words[0]) ? 0 : 1)
  const ranked = await rankStops(stops.filter((s) => !shown.has(s.id) && matches(s)), rank)
  const others = oncePerGroup(ranked).filter((s) => !same.some((other) => isSameStop(s, other)))
  return { nearby, favorites, others: others.slice(0, MAX_OTHERS) }
}

/** Oltre questa distanza, in metri, una fermata non è più "vicina" */
const MAX_DISTANCE = 30_000
/** Si propongono le fermate entro questa distanza; se non ce ne sono, quelle lontane fino al doppio della prima */
const WALKABLE = 2_000
/** Partenza e arrivo più vicini di così sono lo stesso posto, come i vari piazzali di Anagnina */
const SAME_PLACE = 500

/**
 * Fermate vicine da cui parte almeno una corsa. I due lati della strada restano voci separate,
 * perché portano in direzioni opposte; se invece vanno negli stessi posti basta il più vicino.
 */
async function nearbyStops(
  stops: Stop[],
  position: Position,
  matches: (stop: Stop) => boolean,
  awayFrom?: Stop,
): Promise<NearbyStop[]> {
  const candidates = stops
    .filter(hasPosition)
    .filter((s) => !awayFrom || !hasPosition(awayFrom) || distanceMeters(awayFrom, s) >= SAME_PLACE)
    .map((stop) => ({ stop, distance: distanceMeters(position, stop) }))
    .filter((c) => c.distance <= MAX_DISTANCE)
    .sort((a, b) => a.distance - b.distance)
  const out: NearbyStop[] = []
  let limit: number | undefined
  const seen = new Set<Stop>()
  for (const { stop, distance } of candidates) {
    if (seen.has(stop)) continue
    if (out.length >= MAX_NEARBY || (limit !== undefined && distance > limit)) break
    // Il limite dipende dalla fermata più vicina, anche quando non corrisponde al testo cercato
    if (limit !== undefined && !matches(stop)) continue
    const directions = await directionsFrom(stop)
    if (!directions.length) continue
    limit ??= Math.max(WALKABLE, distance * 2)
    if (!matches(stop)) continue
    out.push({ stop, distance, directions })
    // Subito dopo gli altri lati, anche oltre il numero massimo: senza, mancherebbe la direzione opposta
    const known = new Set([sameDirections(directions)])
    for (const side of candidates) {
      if (side.stop === stop || !isSameStop(side.stop, stop)) continue
      seen.add(side.stop)
      const others = await directionsFrom(side.stop)
      if (!others.length || !matches(side.stop) || known.has(sameDirections(others))) continue
      known.add(sameDirections(others))
      out.push({ ...side, directions: others })
    }
  }
  return out
}

/** Uguale per due fermate che portano negli stessi posti */
const sameDirections = (directions: string[]) => [...directions].sort().join()

/** A parità, prima le fermate servite da più linee: di solito sono i capolinea e le stazioni */
async function rankStops(stops: Stop[], rank: (stop: Stop) => number): Promise<Stop[]> {
  const routes = await routeCounts(stops.map((s) => s.id))
  return stops
    .map((stop, i) => ({ stop, rank: rank(stop), routes: routes[i] }))
    .sort((x, y) => x.rank - y.rank || y.routes - x.routes)
    .map((x) => x.stop)
}

/** Una sola voce per gruppo: la prima, che è la più rilevante */
function oncePerGroup(sorted: Stop[]): Stop[] {
  const keep = new Set(groupStops(sorted).map(([first]) => first))
  return sorted.filter((s) => keep.has(s))
}
