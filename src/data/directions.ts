import { db } from './db'
import { directionName } from './names'
import { boardingPositions, indexById, routeIdsOf, terminusId } from './timetable'
import type { Stop } from './types'

/** Toglie i doppioni, mettendo prima i nomi più frequenti */
export function mostFrequent(names: string[]): string[] {
  const counts = new Map<string, number>()
  for (const name of names) counts.set(name, (counts.get(name) ?? 0) + 1)
  return [...counts].sort((a, b) => b[1] - a[1]).map(([name]) => name)
}

/** Dove vanno le corse che partono da una fermata, dalla direzione più frequente. Vuoto se qui si può solo scendere. */
export async function directionsFrom(stop: Stop): Promise<string[]> {
  const ends: string[] = []
  for (const data of await db.route_data.bulkGet(await routeIdsOf([stop.id]))) {
    if (!data) continue
    const boarding = boardingPositions(data.patterns, new Set([stop.id]))
    for (const trip of data.trips) if (boarding[trip.pattern].length) ends.push(terminusId(data, trip))
  }
  const names = new Map<string, string>()
  for (const end of indexById(await db.stops.bulkGet([...new Set(ends)])).values()) names.set(end.id, directionName(end, stop))
  return mostFrequent(ends.flatMap((id) => names.get(id) ?? []))
}

/** "Verso Frosinone, Sora e altre 3 direzioni". Se i nomi contengono virgole serve un altro separatore. */
export function towards(directions: string[], separator = ', '): string {
  const others = directions.length - 2
  const more = others > 0 ? ` e ${others === 1 ? "un'altra direzione" : `altre ${others} direzioni`}` : ''
  return `Verso ${directions.slice(0, 2).join(separator)}${more}`
}
