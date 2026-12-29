import { db } from './db'
import { favoriteStops, getNicknames } from './favorites'
import { groupStops, stopGroup } from './groups'
import type { Nicknames } from './names'
import { isBoardable, routeCounts, routeIdsOf } from './timetable'
import type { Stop } from './types'

/** Minuscole e senza accenti */
const normalize = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

/**
 * Fermate raggiungibili da una fermata con una corsa diretta, in un giorno qualsiasi.
 * Comprende quelle vicine con lo stesso nome, perché la ricerca le considera insieme.
 */
export async function reachableStops(stopId: string): Promise<Set<string>> {
  const from = new Set((await stopGroup(stopId)).map((s) => s.id))
  const datas = await db.route_data.bulkGet(await routeIdsOf([...from]))
  const direct = new Set<string>()
  for (const data of datas) {
    for (const pattern of data?.patterns ?? []) {
      const start = pattern.findIndex((id) => from.has(id))
      if (start >= 0) for (const id of pattern.slice(start + 1)) direct.add(id)
    }
  }
  const out = new Set<string>()
  for (const group of groupStops(await db.stops.toArray())) {
    if (group.some((s) => from.has(s.id)) || !group.some((s) => direct.has(s.id))) continue
    for (const s of group) out.add(s.id)
  }
  return out
}

/**
 * Cerca per nome, codice o nome scelto dall'utente. Senza testo restituisce le fermate preferite.
 * `allowed` limita i risultati (e senza testo aggiunge ai preferiti le fermate più servite).
 */
export async function searchStops(text: string, limit: number, allowed?: Set<string>): Promise<Stop[]> {
  const words = normalize(text).split(/[\s,]+/).filter(Boolean)
  const nicknames = await getNicknames()
  const found = words.length ? await matchingStops(words, nicknames, allowed) : await suggestedStops(nicknames, allowed)
  return found.slice(0, limit)
}

async function suggestedStops(nicknames: Nicknames, allowed?: Set<string>): Promise<Stop[]> {
  const favorites = await favoriteStops().reverse().sortBy('created_at')
  const saved = (await db.stops.bulkGet(favorites.map((f) => f.ref))).filter((s) => s !== undefined)
  if (!allowed) return saved
  const first = saved.filter((s) => allowed.has(s.id))
  const stops = (await db.stops.bulkGet([...allowed])).filter((s) => s !== undefined)
  const busiest = oncePerGroup(await rankStops(stops), nicknames)
  return [...first, ...busiest.filter((s) => !first.some((f) => f.id === s.id))]
}

async function matchingStops(words: string[], nicknames: Nicknames, allowed?: Set<string>): Promise<Stop[]> {
  const found: Stop[] = []
  await db.stops.each((stop) => {
    if (!isBoardable(stop) || (allowed && !allowed.has(stop.id))) return
    const name = normalize(`${nicknames.get(stop.id) ?? ''} ${stop.name} ${stop.code ?? ''}`)
    if (words.every((w) => name.includes(w))) found.push(stop)
  })
  const rank = (stop: Stop) => (nicknames.has(stop.id) ? 0 : normalize(stop.name).startsWith(words[0]) ? 1 : 2)
  return oncePerGroup(await rankStops(found, rank), nicknames)
}

/** A parità, prima le fermate servite da più linee: di solito sono i capolinea e le stazioni */
async function rankStops(stops: Stop[], rank: (stop: Stop) => number = () => 0): Promise<Stop[]> {
  const routes = await routeCounts(stops.map((s) => s.id))
  return stops
    .map((stop, i) => ({ stop, rank: rank(stop), routes: routes[i] }))
    .sort((x, y) => x.rank - y.rank || y.routes - x.routes)
    .map((x) => x.stop)
}

/**
 * Una sola voce per gruppo: la prima, che è la più rilevante. Le fermate con un nome scelto
 * dall'utente restano voci a sé, così il nome non sembra valere anche per quella opposta.
 */
function oncePerGroup(sorted: Stop[], nicknames: Nicknames): Stop[] {
  const keep = new Set(
    groupStops(sorted).flatMap((g) => {
      const plain = g.find((s) => !nicknames.has(s.id))
      return [...g.filter((s) => nicknames.has(s.id)), ...(plain ? [plain] : [])]
    }),
  )
  return sorted.filter((s) => keep.has(s))
}
