import type { ReactNode } from 'react'
import { IoChevronForward } from 'react-icons/io5'
import { Link } from 'react-router-dom'
import type { Route, Trip } from '../data/types'
import { MotorwayBadge } from './MotorwayBadge'
import { RouteBadge } from './RouteBadge'

interface Props {
  trip: Trip
  route?: Route
  stopId: string
  /** Fermata in cui scendere, se è nota */
  alightId?: string
  time: string
  title: ReactNode
  detail?: string
  aside?: string
}

/** Riga di un elenco di corse: ora, destinazione, linea e autostrada */
export function TripRow({ trip, route, stopId, alightId, time, title, detail, aside }: Props) {
  const params = new URLSearchParams({ da: stopId })
  if (alightId) params.set('a', alightId)
  return (
    <li>
      <Link
        to={`/corsa/${encodeURIComponent(route?.id ?? '')}/${encodeURIComponent(trip.id)}?${params}`}
        className="row"
      >
        <time className="time">{time}</time>
        <span className="two-lines">
          <span className="primary">{title}</span>
          {detail && <span className="secondary">{detail}</span>}
          <span className="tags">
            <RouteBadge route={route} />
            <MotorwayBadge trip={trip} />
            {aside && <span className="aside">{aside}</span>}
          </span>
        </span>
        <IoChevronForward className="chevron" aria-hidden="true" />
      </Link>
    </li>
  )
}
