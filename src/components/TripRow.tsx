import type { ReactNode } from 'react'
import { IoChevronForward } from 'react-icons/io5'
import { Link } from 'react-router-dom'
import type { Route, Trip } from '../data/types'
import { tripUrl } from '../links'
import { MotorwayBadge } from './MotorwayBadge'
import { RouteBadge } from './RouteBadge'
import { TwoLines } from './TwoLines'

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
  return (
    <li>
      <Link to={tripUrl(route?.id ?? '', trip.id, stopId, alightId)} className="row">
        <time className="time">{time}</time>
        <TwoLines primary={title} secondary={detail}>
          <span className="tags">
            <RouteBadge route={route} />
            <MotorwayBadge trip={trip} />
            {aside && <span className="aside">{aside}</span>}
          </span>
        </TwoLines>
        <IoChevronForward className="chevron" />
      </Link>
    </li>
  )
}
