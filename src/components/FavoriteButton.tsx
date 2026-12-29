import { IoStar, IoStarOutline } from 'react-icons/io5'
import { toggleFavorite, useFavorite } from '../data/favorites'
import type { FavoriteKind } from '../data/types'
import { IconButton } from './IconButton'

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
  return (
    <IconButton
      icon={active ? IoStar : IoStarOutline}
      label={active ? 'Rimuovi dai preferiti' : 'Aggiungi ai preferiti'}
      className={`fav${active ? ' active' : ''}`}
      aria-pressed={active}
      onClick={() => {
        if (favorite?.nickname && onNamed) onNamed()
        else void toggleFavorite(kind, refId, label)
      }}
    />
  )
}
