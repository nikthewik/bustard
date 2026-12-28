import { useLiveQuery } from 'dexie-react-hooks'
import { db } from './db'
import { journeyEnds } from './journeyId'
import type { Nicknames } from './names'
import { indexById } from './timetable'
import type { Favorite, FavoriteKind } from './types'

/** Lunghezza massima del nome dato a una fermata */
export const MAX_NICKNAME = 30

export const favoriteId = (kind: FavoriteKind, ref: string) => `${kind}:${ref}`

export const favoriteStops = () => db.favorites.where('kind').equals('stop')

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
  const stops = await favoriteStops().toArray()
  return new Map(stops.flatMap((f) => (f.nickname ? [[f.ref, f.nickname] as const] : [])))
}

const NONE: Nicknames = new Map()

export function useNicknames(): Nicknames {
  return useLiveQuery(getNicknames) ?? NONE
}

async function loadFavorites() {
  const all = await db.favorites.orderBy('created_at').reverse().toArray()
  const favorites = all.filter((f) => f.kind === 'stop')
  const journeys = all.filter((f) => f.kind === 'journey')
  const ids = [...favorites.map((f) => f.ref), ...journeys.flatMap((f) => journeyEnds(f.ref))]
  return { favorites, journeys, stops: indexById(await db.stops.bulkGet(ids)) }
}

/** Fermate e tratte preferite, dalla più recente, con le fermate a cui si riferiscono */
export const useFavorites = () => useLiveQuery(loadFavorites)

export const useFavoriteStopIds = () =>
  useLiveQuery(async () => new Set((await favoriteStops().toArray()).map((f) => f.ref)))
