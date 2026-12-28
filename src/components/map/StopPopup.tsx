import { Popup } from 'react-leaflet'
import { Link } from 'react-router-dom'
import { useNicknames } from '../../data/favorites'
import type { LocatedStop } from '../../data/geo'
import { stopUrl } from '../../links'
import { StopFavoriteButton } from '../StopFavoriteButton'
import { StopTitle } from '../StopTitle'
import { latLng } from './view'

interface Props {
  stop: LocatedStop
  onClose: () => void
  onRename: () => void
}

/** Un solo riquadro, fuori dai marcatori: resta aperto anche quando questi vengono ridisegnati */
export function StopPopup({ stop, onClose, onRename }: Props) {
  const nickname = useNicknames().get(stop.id)
  return (
    <Popup position={latLng(stop)} offset={[0, -8]} maxWidth={320} autoPan={false} eventHandlers={{ remove: onClose }}>
      <div className="stop-popup">
        <div className="stop-popup-head">
          <StopTitle stop={stop} nickname={nickname} />
          <StopFavoriteButton stop={stop} onRename={onRename} />
        </div>
        <Link to={stopUrl(stop.id)} className="button">
          Prossime partenze
        </Link>
        <button type="button" className="button soft" onClick={onRename}>
          {nickname ? 'Cambia nome' : 'Dai un nome'}
        </button>
      </div>
    </Popup>
  )
}
