import { connectionsBetween, worthwhile, type Connection } from './connections'
import { db } from './db'
import { distanceMeters, hasPosition, type Position } from './geo'
import { journeyEnds } from './journeyId'
import { routeNetwork, type Network } from './networks'
import { FAVORITE_RADIUS, JOURNEY_WINDOW, WALK_SECONDS_PER_METER } from './nearby'
import { journeysBetween } from './queries'
import { indexById } from './timetable'
import type { Stop } from './types'

/** Un percorso con più mezzi per una tratta salvata, con gli orari come istanti (ms) */
export interface SavedConnection {
  /** la tratta salvata, "da>a" */
  ref: string
  connection: Connection
  /** mezzanotte del giorno di servizio: i secondi del percorso contano da qui */
  start: number
  from: Stop
  to: Stop
  departure: number
  arrival: number
}

/** Ogni ricerca carica molte linee: ne facciamo poche */
const MAX_JOURNEYS = 3
const MAX_CONNECTIONS = 2

/**
 * Per le tratte salvate, il percorso con cambio che arriva prima, se conviene rispetto alle corse dirette.
 * Solo per queste in Home si propongono più mezzi: per le altre corse non si sa dove va l'utente.
 */
export async function savedConnections(now: number, position?: Position, network?: Network): Promise<SavedConnection[]> {
  const saved = await db.favorites.where('kind').equals('journey').toArray()
  const ends = saved.map((f) => ({ ref: f.ref, ids: journeyEnds(f.ref) }))
  const stops = indexById(await db.stops.bulkGet(ends.flatMap((e) => e.ids)))
  const wanted = ends
    .flatMap(({ ref, ids }) => {
      const [from, to] = ids.map((id) => stops.get(id))
      if (!from || !to) return []
      const distance = position && hasPosition(from) ? distanceMeters(position, from) : 0
      return distance > FAVORITE_RADIUS ? [] : [{ ref, from, to, distance }]
    })
    .sort((a, b) => a.distance - b.distance)
    .slice(0, MAX_JOURNEYS)

  const noon = new Date(now)
  noon.setHours(12, 0, 0, 0)
  const start = noon.getTime() - 12 * 3600_000
  const found: SavedConnection[] = []
  for (const { ref, from, to, distance } of wanted) {
    const seconds = Math.ceil((now - start) / 1000 + distance * WALK_SECONDS_PER_METER)
    const [all, direct] = await Promise.all([
      connectionsBetween(from.id, to.id, noon, seconds),
      journeysBetween(from.id, to.id, noon, seconds),
    ])
    const best = worthwhile(all, direct)
      .filter((c) => !network || c.legs.every((leg) => leg.route && routeNetwork(leg.route) === network))
      .filter((c) => start + c.departure * 1000 - now <= JOURNEY_WINDOW)
      .sort((a, b) => a.arrival - b.arrival || b.departure - a.departure)[0]
    if (!best) continue
    found.push({ ref, connection: best, start, from, to, departure: start + best.departure * 1000, arrival: start + best.arrival * 1000 })
  }
  return found.sort((a, b) => a.departure - b.departure).slice(0, MAX_CONNECTIONS)
}
