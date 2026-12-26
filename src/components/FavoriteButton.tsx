import { toggleFavorite, useIsFavorite } from '../data/favorites'
import type { FavoriteKind } from '../data/types'

export function FavoriteButton({ kind, refId, label }: { kind: FavoriteKind; refId: string; label: string }) {
  const active = useIsFavorite(kind, refId)
  return (
    <button
      type="button"
      className={`fav-button${active ? ' active' : ''}`}
      aria-pressed={active}
      aria-label={active ? 'Rimuovi dai preferiti' : 'Aggiungi ai preferiti'}
      title={active ? 'Rimuovi dai preferiti' : 'Aggiungi ai preferiti'}
      onClick={() => void toggleFavorite(kind, refId, label)}
    >
      {active ? '★' : '☆'}
    </button>
  )
}
