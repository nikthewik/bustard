import { db } from './db'
import { toGtfsDate } from './time'
import type { RouteData, Service, Stop, Trip } from './types'

/** Letture di base sugli orari, usate da tutte le ricerche */

/** Bit del giorno: lun=1 … dom=64. Date.getDay() restituisce dom=0. */
const dayBit = (date: Date) => 1 << ((date.getDay() + 6) % 7)

function serviceRunsOn(s: Service, date: Date): boolean {
  const ymd = toGtfsDate(date)
  if (s.removed?.includes(ymd)) return false
  if (s.added?.includes(ymd)) return true
  return s.start <= ymd && ymd <= s.end && (s.days & dayBit(date)) !== 0
}

const DAY = 86_400

/** Servizi di un giorno; `shift` porta i loro orari in secondi dalla mezzanotte della data cercata */
export interface ServiceDay {
  services: Set<string>
  shift: number
}

/** La data e il giorno prima, le cui corse dopo le 24:00 passano nelle prime ore di questa data */
export async function serviceDays(date: Date): Promise<ServiceDay[]> {
  const before = new Date(date)
  before.setDate(before.getDate() - 1)
  const [yesterday, today] = await Promise.all([activeServices(before), activeServices(date)])
  return [
    { services: yesterday, shift: -DAY },
    { services: today, shift: 0 },
  ]
}

export async function activeServices(date: Date): Promise<Set<string>> {
  const all = await db.services.toArray()
  return new Set(all.filter((s) => serviceRunsOn(s, date)).map((s) => s.id))
}

/** Orari delle linee e servizi da guardare per una data */
export async function loadTimetable(routeIds: string[], date: Date) {
  const [days, datas] = await Promise.all([serviceDays(date), db.route_data.bulkGet(routeIds)])
  return { days, datas: datas.filter((d) => d !== undefined) }
}

/** Linee che passano da almeno una delle fermate */
export async function routeIdsOf(stopIds: string[]): Promise<string[]> {
  const served = await db.stop_routes.bulkGet(stopIds)
  return [...new Set(served.flatMap((s) => s?.route_ids ?? []))]
}

/** Quante linee passano da ogni fermata, nello stesso ordine */
export async function routeCounts(stopIds: string[]): Promise<number[]> {
  return (await db.stop_routes.bulkGet(stopIds)).map((s) => s?.route_ids.length ?? 0)
}

/** Righe lette con bulkGet, senza quelle mancanti */
export const indexById = <T extends { id: string }>(rows: (T | undefined)[]) =>
  new Map(rows.flatMap((row) => (row ? [[row.id, row] as const] : [])))

/** Per ogni percorso, le posizioni in cui si può salire: tutte tranne il capolinea di arrivo */
export const boardingPositions = (patterns: string[][], stops: { has(id: string): boolean }) =>
  patterns.map((p) => p.flatMap((id, i) => (i < p.length - 1 && stops.has(id) ? [i] : [])))

/** Fermata in cui finisce la corsa */
export const terminusId = (data: RouteData, trip: Trip) => data.patterns[trip.pattern].at(-1)!

/** Secondi dalla mezzanotte, alla fermata numero `i` della corsa */
export const arrivalAt = (trip: Trip, i: number) => trip.departures[i] - (trip.dwell?.[i] ?? 0)

/** Esclude stazioni e ingressi, che nei dati GTFS stanno insieme alle fermate */
export const isBoardable = (stop: Stop) => (stop.location_type ?? 0) === 0
