import { db } from './db'
import { favoriteId, MAX_NICKNAME } from './favorites'
import type { Favorite } from './types'

const APP = 'bustard'
const TYPE = 'favorites'
/** Da aumentare solo se cambia il significato del file: le versioni più recenti vengono rifiutate */
const VERSION = 1
const MAX_BYTES = 1_000_000

export interface ImportResult {
  added: number
  renamed: number
  /** Righe del file non riconosciute */
  skipped: number
}

/** Un problema del file da spiegare all'utente */
export class BackupError extends Error {}

export function backupFile(favorites: Favorite[], now = new Date()): File {
  const content = {
    app: APP,
    type: TYPE,
    version: VERSION,
    exported_at: now.toISOString(),
    favorites: favorites.map(({ kind, ref, label, nickname, created_at }) => ({ kind, ref, label, nickname, created_at })),
  }
  const day = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0')).join('-')
  return new File([JSON.stringify(content, null, 2)], `bustard-preferiti-${day}.json`, { type: 'application/json' })
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null

const REFS = { stop: /^[^>]{1,100}$/, journey: /^[^>]{1,100}>[^>]{1,100}$/ }

/** Il file può essere stato modificato a mano: si tiene solo ciò che è valido */
function parseFavorite(row: unknown): Favorite | undefined {
  if (!isObject(row)) return undefined
  const { kind, ref, label, nickname, created_at } = row
  if ((kind !== 'stop' && kind !== 'journey') || typeof ref !== 'string' || !REFS[kind].test(ref)) return undefined
  const name = kind === 'stop' && typeof nickname === 'string' ? nickname.trim().slice(0, MAX_NICKNAME) : ''
  return {
    id: favoriteId(kind, ref),
    kind,
    ref,
    label: typeof label === 'string' && label ? label.slice(0, 200) : ref,
    ...(name && { nickname: name }),
    created_at: typeof created_at === 'number' && Number.isFinite(created_at) ? created_at : Date.now(),
  }
}

async function readBackup(file: File): Promise<unknown[]> {
  if (file.size > MAX_BYTES) throw new BackupError('Il file è troppo grande per essere un elenco di preferiti.')
  let content: unknown
  try {
    content = JSON.parse(await file.text())
  } catch {
    throw new BackupError('Il file non si può leggere. Scegli un file .json esportato da Bustard.')
  }
  if (!isObject(content) || content.app !== APP || content.type !== TYPE || !Array.isArray(content.favorites))
    throw new BackupError('Il file non contiene preferiti di Bustard.')
  if (typeof content.version !== 'number' || content.version > VERSION)
    throw new BackupError("Il file viene da una versione più recente di Bustard. Aggiorna l'app e riprova.")
  return content.favorites
}

/** Aggiunge i preferiti del file a quelli presenti, senza toglierne. Se una fermata ha due nomi vale quello del file. */
export async function importFavorites(file: File): Promise<ImportResult> {
  const rows = await readBackup(file)
  const valid = rows.flatMap((row) => parseFavorite(row) ?? [])
  const incoming = new Map(valid.map((f) => [f.id, f]))

  return db.transaction('rw', db.favorites, async () => {
    const current = await db.favorites.bulkGet([...incoming.keys()])
    const added: Favorite[] = []
    const renamed: Favorite[] = []
    for (const [i, favorite] of [...incoming.values()].entries()) {
      const saved = current[i]
      if (!saved) added.push(favorite)
      else if (favorite.nickname && favorite.nickname !== saved.nickname) renamed.push({ ...saved, nickname: favorite.nickname })
    }
    await db.favorites.bulkPut([...added, ...renamed])
    return { added: added.length, renamed: renamed.length, skipped: rows.length - valid.length }
  })
}
