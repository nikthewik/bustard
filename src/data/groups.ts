import { db } from './db'
import { distanceMeters, hasPosition } from './geo'
import { stopNetwork } from './networks'
import type { Stop } from './types'

/**
 * Cotral registra ogni lato della strada come una fermata diversa, con lo stesso nome e un
 * altro codice. Le trattiamo come una sola fermata quando sono vicine; lo stesso nome può
 * anche indicare fermate lontane, che restano separate.
 */
const MAX_DISTANCE = 150

/** Nome senza il codice finale: "ARTENA | Campo Sportivo # 1021" → "ARTENA | Campo Sportivo" */
const baseName = (stop: Stop) => stop.name.replace(/\s*#\s*\S+\s*$/, '').trim()

/** Fermate di reti diverse restano separate anche se si chiamano allo stesso modo, come metro e bus */
const groupKey = (stop: Stop) => `${stopNetwork(stop)}:${baseName(stop).toLowerCase()}`

const isNear = (a: Stop, b: Stop) => hasPosition(a) && hasPosition(b) && distanceMeters(a, b) <= MAX_DISTANCE

/** Divide le fermate in gruppi con lo stesso nome e vicine tra loro */
export function groupStops(stops: Stop[]): Stop[][] {
  const byName = new Map<string, Stop[]>()
  for (const stop of stops) {
    const key = groupKey(stop)
    const same = byName.get(key)
    if (same) same.push(stop)
    else byName.set(key, [stop])
  }
  const groups: Stop[][] = []
  for (const same of byName.values()) {
    const left = new Set(same)
    for (const first of same) {
      if (!left.delete(first)) continue
      const group = [first]
      // group cresce mentre lo scorriamo: conta la vicinanza con una fermata qualsiasi
      for (const member of group) {
        for (const other of left) {
          if (!isNear(member, other)) continue
          left.delete(other)
          group.push(other)
        }
      }
      groups.push(group)
    }
  }
  return groups
}

/** Stesso nome e vicine: per l'utente sono la stessa fermata */
export const isSameStop = (a: Stop, b: Stop) => groupStops([a, b]).length === 1

/** La fermata e quelle da considerare la stessa (per esempio dall'altro lato della strada) */
export async function stopGroup(stopId: string): Promise<Stop[]> {
  const stop = await db.stops.get(stopId)
  if (!stop) return []
  const key = groupKey(stop)
  const same = await db.stops
    .where('name')
    .startsWithIgnoreCase(baseName(stop))
    .filter((s) => groupKey(s) === key)
    .toArray()
  return groupStops(same).find((g) => g.some((s) => s.id === stopId)) ?? [stop]
}
