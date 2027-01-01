import { db } from './db'
import { directionsFrom } from './directions'
import { favoriteStops, nicknamesOf } from './favorites'
import { distanceMeters, hasPosition, type Position } from './geo'
import { groupStops, isSameStop, stopGroup } from './groups'
import { cityName } from './names'
import { stopNetwork } from './networks'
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
  const { days, datas } = await loadTimetable(await routeIdsOf([...from]), date)
  const direct = new Set<string>()
  for (const data of datas) {
    for (const trip of data.trips) {
      // Ieri e oggi: se il servizio c'è in entrambi vale oggi, che parte più tardi
      const day = days.findLast((d) => d.services.has(trip.service))
      if (!day) continue
      // Se la corsa passa più volte dalla partenza, conta l'ultima prima dell'arrivo
      let boarding = -1
      data.patterns[trip.pattern].forEach((id, i) => {
        if (from.has(id)) boarding = i
        else if (boarding >= 0 && trip.departures[boarding] + day.shift >= fromSeconds) direct.add(id)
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
  /** Raggiungibili senza cambi: vengono prima e, senza testo, sono le uniche proposte, a partire dalle più servite */
  direct?: Set<string>
  /** Se presente, propone anche le fermate vicine, escluse quelle accanto a `awayFrom` */
  position?: Position
  awayFrom?: Stop
}

/**
/** I nomi ATAC sono abbreviati: si cerca anche in quelli per esteso, che sono quelli mostrati */
function searchableName(stop: Stop): string {
  const network = stopNetwork(stop)
  if (network === 'metro') return `${stop.name} metro`
  return network === 'atac' ? `${cityName(stop.name)} ${stop.name}` : stop.name
}

/** Il nome proprio della fermata, senza comune, codice e parentesi: "ROMA | Anagnina (Metro A) # 12" → "anagnina" */
function ownName(stop: Stop): string {
  const name = stopNetwork(stop) === 'atac' ? cityName(stop.name) : stop.name.split('|').at(-1)!
  return normalize(name.replace(/\s*(#.*|\([^)]*\))/g, '')).trim()
}

/**
 * Cerca per nome, codice o nome scelto dall'utente. Senza testo propone le fermate vicine e le
 * preferite. Una preferita vicina compare in entrambi i gruppi; le altre non ripetono nessuna delle due.
 */
export async function suggestStops(text: string, { direct, position, awayFrom }: Options): Promise<Suggestions> {
  const words = normalize(text).split(/[\s,]+/).filter(Boolean)
  const saved = await favoriteStops().reverse().sortBy('created_at')
  const nicknames = nicknamesOf(saved)
  const stops = (await db.stops.toArray()).filter((s) => isBoardable(s) && (words.length > 0 || !direct || direct.has(s.id)))
  const matches = (stop: Stop) => {
    if (!words.length) return true
    const name = normalize(`${nicknames.get(stop.id) ?? ''} ${searchableName(stop)} ${stop.code ?? ''}`)
    return words.every((w) => name.includes(w))
  }

  const nearby = position ? await nearbyStops(stops, position, matches, awayFrom) : []

  const byId = indexById(stops)
  const favorites = saved.flatMap((f) => {
    const stop = byId.get(f.ref)
    return stop && matches(stop) ? [stop] : []
  })
  if (!words.length && !direct) return { nearby, favorites, others: [] }

  // L'altro lato di una fermata già proposta è un doppione, salvo che questa abbia un nome scelto
  // dall'utente, che vale solo per il suo lato
  const proposed = [...nearby.map((n) => n.stop), ...favorites]
  const shown = new Set(proposed.map((s) => s.id))
  const same = proposed.filter((s) => !nicknames.has(s.id))
  // Prima chi si chiama proprio così (la metro davanti ai bus), poi chi comincia così, anche nel comune
  const query = words.join(' ')
  const rank = (stop: Stop) => {
    if (!words.length) return 0
    const name = ownName(stop)
    const match = name === query ? 2 : name.startsWith(words[0]) || normalize(stop.name).startsWith(words[0]) ? 4 : 6
    return match - (stop.metro ? 1 : 0) + (direct && !direct.has(stop.id) ? 10 : 0)
  }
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
    if (limit !== undefined && distance > limit) break
    // Oltre il numero massimo solo le reti che mancano: in città i bus nasconderebbero Cotral e metro
    if (out.length >= MAX_NEARBY && out.some((n) => stopNetwork(n.stop) === stopNetwork(stop))) continue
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
      // I capolinea ATAC hanno anche dieci stalli con lo stesso nome: bastano i più vicini
      if (known.size >= MAX_NEARBY) continue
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
