import { db } from './db'
import { favoriteStops, getNicknames } from './favorites'
import { groupStops, stopGroup } from './groups'
import { cityName, type Nicknames } from './names'
import { stopNetwork } from './networks'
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
 * `direct` sono le fermate raggiungibili senza cambi: vengono prima e, senza testo, sono le uniche proposte.
 */
export async function searchStops(text: string, limit: number, direct?: Set<string>): Promise<Stop[]> {
  const words = normalize(text).split(/[\s,]+/).filter(Boolean)
  const nicknames = await getNicknames()
  const found = words.length ? await matchingStops(words, nicknames, direct) : await suggestedStops(nicknames, direct)
  return found.slice(0, limit)
}

async function suggestedStops(nicknames: Nicknames, direct?: Set<string>): Promise<Stop[]> {
  const favorites = await favoriteStops().reverse().sortBy('created_at')
  const saved = (await db.stops.bulkGet(favorites.map((f) => f.ref))).filter((s) => s !== undefined)
  if (!direct) return saved
  const first = saved.filter((s) => direct.has(s.id))
  const stops = (await db.stops.bulkGet([...direct])).filter((s) => s !== undefined)
  const busiest = oncePerGroup(await rankStops(stops), nicknames)
  return [...first, ...busiest.filter((s) => !first.some((f) => f.id === s.id))]
}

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

async function matchingStops(words: string[], nicknames: Nicknames, direct?: Set<string>): Promise<Stop[]> {
  const found: Stop[] = []
  await db.stops.each((stop) => {
    if (!isBoardable(stop)) return
    const name = normalize(`${nicknames.get(stop.id) ?? ''} ${searchableName(stop)} ${stop.code ?? ''}`)
    if (words.every((w) => name.includes(w))) found.push(stop)
  })
  // Prima chi si chiama proprio così (la metro davanti ai bus), poi chi comincia così, anche nel comune
  const query = words.join(' ')
  const rank = (stop: Stop) => {
    if (nicknames.has(stop.id)) return 0
    const name = ownName(stop)
    const match = name === query ? 2 : name.startsWith(words[0]) || normalize(stop.name).startsWith(words[0]) ? 4 : 6
    return match - (stop.metro ? 1 : 0) + (direct && !direct.has(stop.id) ? 10 : 0)
  }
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
