import { IoMapOutline } from 'react-icons/io5'
import { Link } from 'react-router-dom'
import { mapUrl } from '../links'

/** Icona che apre la mappa su una fermata */
export function MapLink({ stopId, label, title }: { stopId: string; label: string; title: string }) {
  return (
    <Link to={mapUrl(stopId)} className="icon-button" aria-label={label} title={title}>
      <IoMapOutline />
    </Link>
  )
}
