import { stopLabel } from '../data/names'
import type { Stop } from '../data/types'
import { FavoriteButton } from './FavoriteButton'

/** Stella di una fermata. Se ha un nome, che andrebbe perso, apre la finestra per rinominarla. */
export function StopFavoriteButton({ stop, onRename }: { stop: Stop; onRename: (stop: Stop) => void }) {
  return <FavoriteButton kind="stop" refId={stop.id} label={stopLabel(stop)} onNamed={() => onRename(stop)} />
}
