import { db } from './db'
import { distanceMeters, hasPosition } from './geo'
import { stopGroup } from './groups'
import { headsignOf } from './names'
import { MAX_WALK, planJourneys, walkSeconds, type PlannedLeg } from './planner'
import { indexById, isBoardable, loadTimetable, routeIdsOf, terminusId } from './timetable'
import type { Route, Stop } from './types'

export interface Leg extends Omit<PlannedLeg, 'data'> {
  route?: Route
  headsign: string
}

export interface Connection {
  id: string
  /** secondi dalla mezzanotte; comprendono il cammino iniziale e finale */
  departure: number
  arrival: number
  legs: Leg[]
}

/** Una corsa diretta si preferisce anche se arriva poco dopo, in secondi */
const DIRECT_MARGIN = 5 * 60

/** Toglie i percorsi inutili, perché una corsa diretta parte dopo e arriva prima, o quasi */
export const worthwhile = (connections: Connection[], direct: { departure: number; arrival: number }[]) =>
  connections.filter((c) => !direct.some((j) => j.departure >= c.departure && j.arrival <= c.arrival + DIRECT_MARGIN))

/** Le fermate del gruppo e quelle a pochi passi, con i secondi a piedi */
function reachableOnFoot(group: Stop[], all: Stop[]): Map<string, number> {
  const walks = new Map(group.map((s) => [s.id, 0]))
  for (const start of group.filter(hasPosition)) {
    for (const stop of all) {
      if (!hasPosition(stop) || Math.abs(stop.lat - start.lat) > 0.004) continue
      const meters = distanceMeters(start, stop)
      if (meters > MAX_WALK) continue
      const walk = walkSeconds(meters)
      if (walk < (walks.get(stop.id) ?? Infinity)) walks.set(stop.id, walk)
    }
  }
  return walks
}

/**
 * Percorsi con cambio tra due fermate, anche tra reti diverse (es. Cotral e metro).
 * Si caricano le linee che passano vicino alla partenza e all'arrivo, più tutta la metro:
 * bastano per ogni percorso con un cambio e per quelli con la metro nel mezzo.
 */
export async function connectionsBetween(fromId: string, toId: string, date: Date, fromSeconds: number): Promise<Connection[]> {
  const [all, fromGroup, toGroup] = await Promise.all([db.stops.toArray(), stopGroup(fromId), stopGroup(toId)])
  const isEnd = (group: Stop[], stop: Stop) => group.some((s) => s.id === stop.id)
  if (fromGroup.some((s) => isEnd(toGroup, s))) return []
  const stops = all.filter(isBoardable)
  const from = reachableOnFoot(fromGroup, stops)
  const to = reachableOnFoot(toGroup, stops)

  const metro = stops.filter((s) => s.metro).map((s) => s.id)
  const routeIds = await routeIdsOf([...from.keys(), ...to.keys(), ...metro])
  const [{ days, datas }, routeRows] = await Promise.all([loadTimetable(routeIds, date), db.routes.bulkGet(routeIds)])
  const routes = indexById(routeRows)
  const byId = indexById(stops)

  return planJourneys({ routes: datas, stops: byId, days, from, to, fromSeconds })
    .filter(({ legs }) => legs.length > 1 || !isEnd(fromGroup, legs[0].board) || !isEnd(toGroup, legs[0].alight))
    .map(({ legs, ...journey }) => ({
      ...journey,
      id: legs.map((l) => `${l.trip.id}@${l.departure}`).join('+'),
      legs: legs.map(({ data, ...leg }) => ({
        ...leg,
        route: routes.get(data.route_id),
        headsign: headsignOf(leg.trip, byId.get(terminusId(data, leg.trip))),
      })),
    }))
}
