import { distanceMeters, hasPosition } from './geo'
import { arrivalAt, type ServiceDay } from './timetable'
import type { RouteData, Stop, Trip } from './types'

/**
 * Percorsi con cambio, sul modello di RAPTOR: a ogni giro si aggiunge un mezzo e si guarda
 * dove si arriva prima. Qui non si legge il database: i dati li prepara connections.ts.
 */

/** Mezzi al massimo in un percorso */
const MAX_LEGS = 3
/** Metri a piedi per un cambio, o tra la fermata scelta e una vicina */
export const MAX_WALK = 400
const MAX_RESULTS = 6
/** Ricerche da orari sempre più avanti per trovare MAX_RESULTS percorsi */
const MAX_SEARCHES = 14
/** Un percorso con meno cambi resta in elenco se arriva al massimo così dopo quello più veloce */
const FEWER_CHANGES_DELAY = 30 * 60
/** Le strade allungano la linea d'aria di circa il 30%; passo di 1,25 m/s */
const WALK_SECONDS_PER_METER = 1.3 / 1.25
/** Tempo minimo per un cambio, oltre al cammino. Nella metro ci sono scale e corridoi. */
const CHANGE_TIME = 2 * 60
const METRO_CHANGE_TIME = 4 * 60

export const walkSeconds = (meters: number) => Math.round(meters * WALK_SECONDS_PER_METER)

export interface PlannedLeg {
  data: RouteData
  trip: Trip
  board: Stop
  alight: Stop
  departure: number
  arrival: number
}

export interface PlannedJourney {
  /** partenza e arrivo comprendono il cammino iniziale e finale */
  departure: number
  arrival: number
  legs: PlannedLeg[]
}

interface PlanInput {
  routes: RouteData[]
  stops: Map<string, Stop>
  days: ServiceDay[]
  /** fermate da cui si può partire e in cui si può arrivare, con i secondi a piedi */
  from: Map<string, number>
  to: Map<string, number>
  fromSeconds: number
}

interface Run {
  trip: Trip
  shift: number
}

interface Line {
  data: RouteData
  stops: number[]
  runs: Run[]
  /** corse in ordine di partenza da ogni posizione, calcolato quando serve */
  sorted: Run[][]
}

/** Un tratto: corsa, posizione di salita e di discesa */
interface Ride {
  line: Line
  run: Run
  board: number
  alight: number
}

const departs = (r: Run, i: number) => r.trip.departures[i] + r.shift
const arrives = (r: Run, i: number) => arrivalAt(r.trip, i) + r.shift

export function planJourneys({ routes, stops, days, from, to, fromSeconds }: PlanInput): PlannedJourney[] {
  const index = new Map<string, number>()
  const nodes: Stop[] = []
  const lines: Line[] = []
  /** per ogni fermata, le linee che ci passano e in che posizione */
  const served: { line: Line; at: number }[][] = []
  const node = (id: string) => {
    let n = index.get(id)
    if (n === undefined) {
      n = nodes.length
      index.set(id, n)
      nodes.push(stops.get(id) ?? { id, name: id, code: null, lat: null, lon: null })
      served.push([])
    }
    return n
  }

  for (const data of routes) {
    const runs: Run[][] = data.patterns.map(() => [])
    for (const trip of data.trips) {
      for (const { services, shift } of days) {
        if (services.has(trip.service) && trip.departures[trip.departures.length - 1] + shift >= fromSeconds)
          runs[trip.pattern].push({ trip, shift })
      }
    }
    data.patterns.forEach((pattern, p) => {
      if (!runs[p].length) return
      const line: Line = { data, stops: pattern.map(node), runs: runs[p], sorted: [] }
      line.stops.forEach((n, at) => served[n].push({ line, at }))
      lines.push(line)
    })
  }

  const count = nodes.length
  const nearby = walkingLinks(nodes)
  const ends = (walks: Map<string, number>) =>
    [...walks].flatMap(([id, walk]) => (index.has(id) ? [{ n: index.get(id)!, walk }] : []))
  const starts = ends(from)
  const targets = ends(to)
  if (!starts.length || !targets.length) return []

  /** Prima corsa dalla posizione `at` che parte da `time` in poi */
  function nextRun(line: Line, at: number, time: number): Run | undefined {
    const runs = (line.sorted[at] ??= [...line.runs].sort((a, b) => departs(a, at) - departs(b, at)))
    let low = 0
    let high = runs.length
    while (low < high) {
      const mid = (low + high) >> 1
      if (departs(runs[mid], at) < time) low = mid + 1
      else high = mid
    }
    return runs[low]
  }

  /** Percorsi che arrivano prima partendo da `time`, uno per numero di mezzi se conviene */
  function search(time: number): Ride[][] {
    /** da quando si può salire a ogni fermata, dopo ogni giro, e da dove si è scesi */
    const ready = [new Float64Array(count).fill(Infinity)]
    const cameFrom: Int32Array[] = [new Int32Array(count)]
    const rides: (Ride | undefined)[][] = [[]]
    const bestArrival = new Float64Array(count).fill(Infinity)
    const bestReady = new Float64Array(count).fill(Infinity)
    let bestTarget = Infinity
    let marked = new Set<number>()
    for (const { n, walk } of starts) {
      ready[0][n] = bestReady[n] = time + walk
      marked.add(n)
    }

    const found: Ride[][] = []
    for (let k = 1; k <= MAX_LEGS && marked.size; k++) {
      const queue = new Map<Line, number>()
      for (const n of marked) {
        for (const { line, at } of served[n]) queue.set(line, Math.min(at, queue.get(line) ?? Infinity))
      }
      const before = ready[k - 1]
      const round: (Ride | undefined)[] = []
      const arrived = new Set<number>()
      for (const [line, first] of queue) {
        let run: Run | undefined
        let board = 0
        for (let i = first; i < line.stops.length; i++) {
          const n = line.stops[i]
          if (run) {
            const time = arrives(run, i)
            if (time < bestArrival[n] && time < bestTarget) {
              bestArrival[n] = time
              round[n] = { line, run, board, alight: i }
              arrived.add(n)
            }
          }
          if (before[n] <= (run ? departs(run, i) : Infinity) && before[n] < Infinity) {
            const next = nextRun(line, i, before[n])
            if (next && (!run || departs(next, i) < departs(run, i))) {
              run = next
              board = i
            }
          }
        }
      }
      rides.push(round)

      let end: number | undefined
      for (const { n, walk } of targets) {
        const ride = round[n]
        if (ride && arrives(ride.run, ride.alight) + walk < bestTarget) {
          bestTarget = arrives(ride.run, ride.alight) + walk
          end = n
        }
      }

      const after = new Float64Array(count).fill(Infinity)
      const source = new Int32Array(count)
      marked = new Set()
      for (const n of arrived) {
        const ride = round[n]!
        const time = arrives(ride.run, ride.alight)
        for (const { n: other, change } of nearby(n)) {
          if (time + change >= bestReady[other]) continue
          after[other] = bestReady[other] = time + change
          source[other] = n
          marked.add(other)
        }
      }
      ready.push(after)
      cameFrom.push(source)

      if (end !== undefined) {
        const legs: Ride[] = []
        for (let n = end, r = k; r > 0; r--) {
          const ride = rides[r][n]!
          legs.unshift(ride)
          n = cameFrom[r - 1][ride.line.stops[ride.board]]
        }
        found.push(legs)
      }
    }
    return found
  }

  /** Dall'ultimo tratto al primo, prende la corsa più tarda che non fa perdere la coincidenza */
  function leaveLater(legs: Ride[]): Ride[] {
    const out = [...legs]
    for (let i = out.length - 2; i >= 0; i--) {
      const next = out[i + 1]
      const { line, board, alight, run } = out[i]
      const link = nearby(line.stops[alight]).find((l) => l.n === next.line.stops[next.board])!
      const limit = departs(next.run, next.board) - link.change
      let best = run
      for (const r of line.runs) if (arrives(r, alight) <= limit && departs(r, board) > departs(best, board)) best = r
      out[i] = { ...out[i], run: best }
    }
    return out
  }

  function toJourney(legs: Ride[]): PlannedJourney {
    const planned = legs.map(({ line, run, board, alight }) => ({
      data: line.data,
      trip: run.trip,
      board: nodes[line.stops[board]],
      alight: nodes[line.stops[alight]],
      departure: departs(run, board),
      arrival: arrives(run, alight),
    }))
    const last = planned[planned.length - 1]
    return {
      departure: planned[0].departure - from.get(planned[0].board.id)!,
      arrival: last.arrival + to.get(last.alight.id)!,
      legs: planned,
    }
  }

  let results: PlannedJourney[] = []
  let time = fromSeconds
  for (let i = 0; i < MAX_SEARCHES && results.length < MAX_RESULTS; i++) {
    const found = search(time).map((legs) => toJourney(leaveLater(legs)))
    const fastest = found.at(-1)
    if (!fastest) break
    results = withoutWorse([...results, ...found.filter((j) => j.arrival <= fastest.arrival + FEWER_CHANGES_DELAY)])
    time = Math.max(time, fastest.departure) + 60
  }
  return results.sort((a, b) => a.departure - b.departure || a.arrival - b.arrival)
}

/** `a` parte dopo, arriva prima e non ha più cambi di `b` */
const isBetter = (a: PlannedJourney, b: PlannedJourney) =>
  a.departure >= b.departure && a.arrival <= b.arrival && a.legs.length <= b.legs.length

/** Toglie i percorsi a cui ne conviene un altro, e i doppioni */
const withoutWorse = (all: PlannedJourney[]) =>
  all.filter((j, i) => !all.some((other, n) => n !== i && isBetter(other, j) && (n < i || !isBetter(j, other))))

/** Fermate raggiungibili a piedi da ognuna, con il tempo del cambio. Calcolate solo quando servono. */
function walkingLinks(nodes: Stop[]) {
  // Riquadri di lato poco maggiore di MAX_WALK: basta guardare quelli intorno
  const LAT = 0.004
  const LON = 0.005
  const cells = new Map<string, number[]>()
  nodes.forEach((s, n) => {
    if (!hasPosition(s)) return
    const key = `${Math.floor(s.lat / LAT)}:${Math.floor(s.lon / LON)}`
    const cell = cells.get(key)
    if (cell) cell.push(n)
    else cells.set(key, [n])
  })
  const cache: { n: number; change: number }[][] = []
  return (n: number) => {
    const known = cache[n]
    if (known) return known
    const stop = nodes[n]
    const links = [{ n, change: stop.metro ? METRO_CHANGE_TIME : CHANGE_TIME }]
    if (hasPosition(stop)) {
      const y = Math.floor(stop.lat / LAT)
      const x = Math.floor(stop.lon / LON)
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          for (const other of cells.get(`${y + dy}:${x + dx}`) ?? []) {
            const s = nodes[other]
            const meters = other === n || !hasPosition(s) ? Infinity : distanceMeters(stop, s)
            if (meters > MAX_WALK) continue
            links.push({ n: other, change: walkSeconds(meters) + (stop.metro || s.metro ? METRO_CHANGE_TIME : CHANGE_TIME) })
          }
        }
      }
    }
    return (cache[n] = links)
  }
}
