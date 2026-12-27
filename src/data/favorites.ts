import { useLiveQuery } from 'dexie-react-hooks'
import { db } from './db'
import type { Nicknames } from './names'
import type { Favorite, FavoriteKind } from './types'

export function favoriteId(kind: FavoriteKind, ref: string) {
  return `${kind}:${ref}`
}

export async function removeFavorite(kind: FavoriteKind, ref: string) {
  await db.favorites.delete(favoriteId(kind, ref))
}

export async function toggleFavorite(kind: FavoriteKind, ref: string, label: string) {
  const id = favoriteId(kind, ref)
  if (await db.favorites.get(id)) await db.favorites.delete(id)
  else await db.favorites.put({ id, kind, ref, label, created_at: Date.now() })
}

/** Dà un nome a una fermata e la salva tra i preferiti. Un nome vuoto ripristina quello originale. */
export async function renameStop(ref: string, label: string, nickname: string) {
  const id = favoriteId('stop', ref)
  const current = await db.favorites.get(id)
  await db.favorites.put({
    ...(current ?? { id, kind: 'stop', ref, label, created_at: Date.now() }),
    nickname: nickname.trim() || undefined,
  })
}

export function useFavorite(kind: FavoriteKind, ref: string): Favorite | undefined {
  return useLiveQuery(() => db.favorites.get(favoriteId(kind, ref)), [kind, ref])
}

/** Nomi scelti dall'utente. Valgono solo per la fermata salvata, non per quella opposta. */
export async function getNicknames(): Promise<Nicknames> {
  const stops = await db.favorites.where('kind').equals('stop').toArray()
  return new Map(stops.flatMap((f) => (f.nickname ? [[f.ref, f.nickname] as const] : [])))
}

const NONE: Nicknames = new Map()

export function useNicknames(): Nicknames {
  return useLiveQuery(getNicknames) ?? NONE
}
