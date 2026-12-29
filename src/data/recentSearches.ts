import { useLiveQuery } from 'dexie-react-hooks'
import { db } from './db'
import { isSameStop } from './groups'
import { journeyId } from './journeyId'
import type { Stop } from './types'

const MAX_RECENT = 8

export interface RecentTrip {
  id: string
  from: Stop
  to: Stop
}

async function loadRecent(): Promise<RecentTrip[]> {
  const rows = await db.recent_searches.orderBy('used_at').reverse().toArray()
  const stops = await db.stops.bulkGet(rows.flatMap((r) => [r.from, r.to]))
  return rows.flatMap((r, i) => {
    const from = stops[i * 2]
    const to = stops[i * 2 + 1]
    return from && to ? [{ id: r.id, from, to }] : []
  })
}

export function useRecentSearches(): RecentTrip[] {
  return useLiveQuery(loadRecent) ?? []
}

/** Salva una ricerca in cima all'elenco, togliendo i doppioni (anche dall'altro lato della strada) e le più vecchie */
export async function rememberSearch(from: Stop, to: Stop) {
  await db.transaction('rw', db.recent_searches, db.stops, async () => {
    const same = (await loadRecent()).filter((r) => isSameStop(r.from, from) && isSameStop(r.to, to))
    await db.recent_searches.bulkDelete(same.map((r) => r.id))
    await db.recent_searches.put({ id: journeyId(from.id, to.id), from: from.id, to: to.id, used_at: Date.now() })
    const old = await db.recent_searches.orderBy('used_at').reverse().offset(MAX_RECENT).primaryKeys()
    await db.recent_searches.bulkDelete(old)
  })
}

export const forgetSearch = (id: string) => db.recent_searches.delete(id)
export const forgetAllSearches = () => db.recent_searches.clear()
