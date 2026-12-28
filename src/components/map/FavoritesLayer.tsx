import { Marker, Tooltip, useMap } from 'react-leaflet'
import { useNicknames } from '../../data/favorites'
import type { LocatedStop } from '../../data/geo'
import { isSameStop } from '../../data/groups'
import { stopLabel } from '../../data/names'
import { favoriteIcon } from './markers'
import { latLng, zoomToStop } from './view'

interface Props {
  stops: LocatedStop[]
  /** Fermata richiesta dall'indirizzo */
  focused?: LocatedStop
  onOpen: (stop: LocatedStop) => void
}

/** Fermate preferite: sempre visibili, anche quando le altre sono raggruppate */
export function FavoritesLayer({ stops, focused, onOpen }: Props) {
  const map = useMap()
  const nicknames = useNicknames()
  // Il nome non deve coprire la fermata opposta, se è quella richiesta
  const nameSide = (s: LocatedStop) =>
    focused && focused.id !== s.id && isSameStop(focused, s) && focused.lat < s.lat ? 'top' : 'bottom'
  return stops.map((s) => (
    <Marker
      key={s.id}
      position={latLng(s)}
      icon={favoriteIcon}
      title={stopLabel(s, nicknames)}
      zIndexOffset={1000}
      eventHandlers={{
        click: () => {
          onOpen(s)
          zoomToStop(map, s)
        },
      }}
    >
      {nicknames.has(s.id) && (
        <Tooltip key={nameSide(s)} permanent direction={nameSide(s)} offset={[0, nameSide(s) === 'top' ? -14 : 14]} className="stop-name">
          {nicknames.get(s.id)}
        </Tooltip>
      )}
    </Marker>
  ))
}
