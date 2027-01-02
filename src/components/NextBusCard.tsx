import { IoCheckmarkCircleOutline, IoMapOutline, IoTimeOutline, IoWalk } from 'react-icons/io5'
import { MdOutlineAltRoute } from 'react-icons/md'
import { Link } from 'react-router-dom'
import { useEstimates } from '../data/estimates'
import { routeClass, routeNetwork } from '../data/networks'
import { motorwayInfo, stopLabel, type Nicknames } from '../data/names'
import type { NextTrip } from '../data/nearby'
import { formatClock, formatDistance, formatDuration, formatMinutes, minutesUntil } from '../data/time'
import type { Stop } from '../data/types'
import { mapUrl, stopUrl, tripUrl } from '../links'
import { MotorwayBadge } from './MotorwayBadge'
import { RouteBadge } from './RouteBadge'

/** Oltre questa distanza, in metri, non ha senso dire quando incamminarsi */
const MAX_WALK = 1500

function walkAdvice(next: NextTrip, now: number): string | undefined {
  if (next.walk === undefined || next.distance === undefined) return undefined
  if (next.distance > MAX_WALK) return `A ${formatDistance(next.distance)} da te`
  const spare = minutesUntil(next.departure - next.walk * 1000, now)
  const advice = spare < 2 ? 'parti adesso' : `parti entro ${formatMinutes(spare)}`
  return `${formatDistance(next.distance)} a piedi, ${advice}`
}

function whereToBoard({ relation, distance }: NextTrip): string {
  if (relation === 'opposite') return ', alla fermata opposta'
  // Un preferito può essere lontano, o non sappiamo quanto
  if (relation === 'other') return distance !== undefined && distance <= MAX_WALK ? ", a un'altra fermata vicina" : ", a un'altra fermata"
  return ''
}

/** Il cartello della Home, con un velo del colore della rete: un solo mezzo, quando parte, da dove e quando incamminarsi */
export function NextBusCard({ next, now, nicknames }: { next: NextTrip; now: number; nicknames: Nicknames }) {
  const { trip, route, stop, origin, destination, alight } = next
  const minutes = minutesUntil(next.departure, now)
  const motorway = motorwayInfo(trip)
  const advice = walkAdvice(next, now)
  /** Le corse di Roma non hanno un numero da mostrare */
  const hasNumber = !!route && routeNetwork(route) === 'cotral'
  const tomorrow = new Date(next.departure).getDate() !== new Date(now).getDate()
  const estimated = useEstimates()(route, next.departure)
  const startsHere = origin?.id === stop.id && next.originTime === next.departure
  const end = (at: Stop, time: number, note?: string) => (
    <li>
      <time>{formatClock(time)}</time>
      <span>
        {stopLabel(at, nicknames)}
        {note && <small>{note}</small>}
      </span>
    </li>
  )

  return (
    <article className={`next-bus ${routeClass(route)}`}>
      <Link
        to={tripUrl(route?.id ?? '', trip.id, stop.id, alight?.id)}
        className="next-bus-main"
        aria-label={`Apri la corsa delle ${formatClock(next.departure)}`}
      >
        <div className="next-bus-top">
          <div>
            <p className="countdown">{minutes === 0 ? 'In partenza' : `Tra ${formatMinutes(minutes)}`}</p>
            <p className="departs">
              Parte {tomorrow && 'domani '}alle <time>{formatClock(next.departure)}</time>
            </p>
          </div>
          <RouteBadge route={route} />
        </div>

        <ol className="route-line">
          {!startsHere && origin && end(origin, next.originTime)}
          <li className="here">
            <time>{formatClock(next.departure)}</time>
            <span>
              <strong>{stopLabel(stop, nicknames)}</strong>
              <small>Sali qui{whereToBoard(next)}{startsHere && ', capolinea di partenza'}</small>
            </span>
          </li>
          {alight
            ? end(alight, next.alightTime!, 'Scendi qui')
            : destination && end(destination, next.destinationTime)}
        </ol>
      </Link>

      {(advice || motorway || hasNumber || estimated || alight) && (
        <ul className="facts">
          {advice && (
            <li>
              <IoWalk />
              {advice}
            </li>
          )}
          {alight && (
            <li>
              <IoCheckmarkCircleOutline />
              Diretto, {formatDuration(Math.round((next.alightTime! - next.departure) / 1000))}
            </li>
          )}
          {estimated && (
            <li>
              <IoTimeOutline />
              Orario della metro stimato
            </li>
          )}
          {motorway && (
            <li>
              <MdOutlineAltRoute />
              <span>{motorway.uses ? <>Fa l&apos;autostrada <MotorwayBadge trip={trip} /></> : motorway.label}</span>
            </li>
          )}
          {hasNumber && (
            <li>
              <span className="hash" aria-hidden="true">
                #
              </span>
              Corsa n. {trip.id}
            </li>
          )}
        </ul>
      )}

      <div className="next-bus-actions">
        <Link to={mapUrl(stop.id)}>
          <IoMapOutline />
          Dov'è la fermata
        </Link>
        <Link to={stopUrl(stop.id)}>
          <IoTimeOutline />
          Tutti gli orari
        </Link>
      </div>
    </article>
  )
}
