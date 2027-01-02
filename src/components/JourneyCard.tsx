import { Fragment } from 'react'
import { IoChevronForward, IoListOutline, IoMapOutline, IoTimeOutline } from 'react-icons/io5'
import { Link } from 'react-router-dom'
import type { Leg } from '../data/connections'
import { useEstimates } from '../data/estimates'
import { stationLabel, type Nicknames } from '../data/names'
import { routeClass } from '../data/networks'
import type { SavedConnection } from '../data/savedConnections'
import { changesText, formatClock, formatMinutes, formatDuration, formatTime, minutesUntil } from '../data/time'
import { mapUrl, searchUrl } from '../links'
import { RouteBadge } from './RouteBadge'

/** Card della Home per una tratta salvata da fare con più mezzi: vetro neutro, e la linea cambia colore a ogni mezzo */
export function JourneyCard({ journey, now, nicknames }: { journey: SavedConnection; now: number; nicknames: Nicknames }) {
  const { connection, from, to, departure, arrival } = journey
  const { legs } = connection
  const minutes = minutesUntil(departure, now)
  const isEstimated = useEstimates()
  const details = `${searchUrl(from.id, to.id)}&ora=${encodeURIComponent(formatTime(connection.departure))}&percorso=${encodeURIComponent(connection.id)}`
  const arrivesAt = legs[legs.length - 1].alight

  return (
    <article className="next-bus journey">
      <Link to={details} className="next-bus-main" aria-label={`Apri il percorso delle ${formatClock(departure)}`}>
        <div>
          <p className="countdown">{minutes === 0 ? 'In partenza' : `Tra ${formatMinutes(minutes)}`}</p>
          <p className="departs">
            Parti alle <time>{formatClock(departure)}</time>, arrivi alle <time>{formatClock(arrival)}</time>
          </p>
        </div>
        <p className="vehicles">
          {legs.map((leg, i) => (
            <Fragment key={leg.trip.id}>
              {i > 0 && <IoChevronForward className="chevron" />}
              <RouteBadge route={leg.route} />
            </Fragment>
          ))}
          <span>
            {changesText(legs.length - 1)}, {formatDuration(connection.arrival - connection.departure)}
          </span>
        </p>

        <ol className="route-line">
          {legs.map((leg, i) => (
            <li key={leg.trip.id} className={`${i === 0 ? 'here' : 'change'} ${routeClass(leg.route)}`}>
              <time>{formatTime(leg.departure)}</time>
              <span>
                <strong>{stationLabel(leg.board, nicknames)}</strong>
                <small>{i === 0 ? 'Sali qui' : arrivalNote(legs[i - 1], leg, nicknames)}</small>
                <span className="toward">Direzione {leg.headsign}</span>
              </span>
            </li>
          ))}
          <li>
            <time>{formatTime(legs[legs.length - 1].arrival)}</time>
            <span>
              {stationLabel(arrivesAt, nicknames)}
              <small>Scendi qui</small>
            </span>
          </li>
        </ol>
      </Link>

      {legs.some((leg) => isEstimated(leg.route, departure)) && (
        <ul className="facts">
          <li>
            <IoTimeOutline />
            Orari della metro stimati
          </li>
        </ul>
      )}

      <div className="next-bus-actions">
        <Link to={mapUrl(legs[0].board.id)}>
          <IoMapOutline />
          Dov'è la fermata
        </Link>
        <Link to={details}>
          <IoListOutline />
          Percorso
        </Link>
      </div>
    </article>
  )
}

/** Quando si scende dal mezzo prima, e dove se non è la stessa fermata */
function arrivalNote(before: Leg, next: Leg, nicknames: Nicknames): string {
  const place = stationLabel(before.alight, nicknames)
  const board = stationLabel(next.board, nicknames)
  // "Roma, Rebibbia (Metro B)" e "Rebibbia" sono lo stesso posto per chi legge
  const same = place.includes(board) || board.includes(place)
  return !same ? `Cambio: scendi alle ${formatTime(before.arrival)} a ${place}` : `Cambio: scendi alle ${formatTime(before.arrival)}`
}
