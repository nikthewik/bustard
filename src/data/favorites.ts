import { useLiveQuery } from 'dexie-react-hooks'
import { db } from './db'
import type { FavoriteKind } from './types'

export function favoriteId(kind: FavoriteKind, ref: string) {
  return `${kind}:${ref}`
}

export async function toggleFavorite(kind: FavoriteKind, ref: string, label: string) {
  const id = favoriteId(kind, ref)
  if (await db.favorites.get(id)) await db.favorites.delete(id)
  else await db.favorites.put({ id, kind, ref, label, created_at: Date.now() })
}

export function useIsFavorite(kind: FavoriteKind, ref: string): boolean {
  return useLiveQuery(async () => !!(await db.favorites.get(favoriteId(kind, ref))), [kind, ref]) ?? false
}
