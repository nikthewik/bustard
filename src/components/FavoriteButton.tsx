import { IoStar, IoStarOutline } from 'react-icons/io5'
import { toggleFavorite, useFavorite } from '../data/favorites'
import type { FavoriteKind } from '../data/types'

interface Props {
  kind: FavoriteKind
  refId: string
  label: string
  /** Chiamata al posto della rimozione se la fermata ha un nome, che andrebbe perso */
  onNamed?: () => void
}

export function FavoriteButton({ kind, refId, label, onNamed }: Props) {
  const favorite = useFavorite(kind, refId)
  const active = !!favorite
  const text = active ? 'Rimuovi dai preferiti' : 'Aggiungi ai preferiti'
  return (
    <button
      type="button"
      className={`icon-button fav${active ? ' active' : ''}`}
      aria-pressed={active}
      aria-label={text}
      title={text}
      onClick={() => {
        if (favorite?.nickname && onNamed) onNamed()
        else void toggleFavorite(kind, refId, label)
      }}
    >
      {active ? <IoStar aria-hidden="true" /> : <IoStarOutline aria-hidden="true" />}
    </button>
  )
}
