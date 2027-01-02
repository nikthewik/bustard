import { Fragment } from 'react'
import { IoChevronDown, IoChevronForward, IoWalk } from 'react-icons/io5'
import { Link } from 'react-router-dom'
import type { Connection, Leg } from '../data/connections'
import { distanceMeters, hasPosition } from '../data/geo'
import { stationLabel, stopLabel, type Nicknames } from '../data/names'
import { routeClass } from '../data/networks'
import { changesText, formatDistance, formatDuration, formatTime } from '../data/time'
import type { Stop } from '../data/types'
import { tripUrl } from '../links'
import { MotorwayBadge } from './MotorwayBadge'
import { RouteBadge } from './RouteBadge'
import { TwoLines } from './TwoLines'

interface Props {
  connection: Connection
  nicknames: Nicknames
  open: boolean
  onToggle: (open: boolean) => void
}

/** Percorso con più mezzi: in breve quando partire e cosa prendere, aperto le istruzioni passo per passo */
export function ConnectionRow({ connection, nicknames, open, onToggle }: Props) {
  const { legs, departure, arrival } = connection
  const changes = legs.slice(1).map((leg) => stationLabel(leg.board, nicknames))
  return (
    <li>
      <details className="connection" open={open} onToggle={(e) => e.currentTarget.open !== open && onToggle(e.currentTarget.open)}>
        <summary className="row">
          <time className="time">{formatTime(departure)}</time>
          <TwoLines
            primary={
              <>
                Arrivo {formatTime(arrival)} <span className="aside">{formatDuration(arrival - departure)}</span>
              </>
            }
            secondary={changes.length ? `${changesText(changes.length)}: ${changes.join('; ')}` : 'Senza cambi, con un tratto a piedi'}
          >
            <span className="tags">
              {legs.map((leg, i) => (
                <Fragment key={leg.trip.id}>
                  {i > 0 && <IoChevronForward className="chevron" />}
                  <RouteBadge route={leg.route} />
                </Fragment>
              ))}
            </span>
          </TwoLines>
          <IoChevronDown className="chevron" />
        </summary>
        <ol className="steps">
          <Walk seconds={legs[0].departure - departure} to={legs[0].board} nicknames={nicknames} />
          {legs.map((leg, i) => (
            <Fragment key={leg.trip.id}>
              {i > 0 && <Change from={legs[i - 1]} to={leg} nicknames={nicknames} />}
              <Ride leg={leg} nicknames={nicknames} />
            </Fragment>
          ))}
          <Walk seconds={arrival - legs[legs.length - 1].arrival} nicknames={nicknames} />
        </ol>
      </details>
    </li>
  )
}

function Ride({ leg, nicknames }: { leg: Leg; nicknames: Nicknames }) {
  return (
    <li>
      <Link to={tripUrl(leg.route?.id ?? '', leg.trip.id, leg.board.id, leg.alight.id)} className={`ride ${routeClass(leg.route)}`}>
        <span className="tags">
          <RouteBadge route={leg.route} />
          <span>Direzione {leg.headsign}</span>
          <MotorwayBadge trip={leg.trip} />
        </span>
        <span className="ride-stop from">
          <time>{formatTime(leg.departure)}</time>
          <span>Sali a {stationLabel(leg.board, nicknames)}</span>
        </span>
        <span className="ride-stop">
          <time>{formatTime(leg.arrival)}</time>
          <span>Scendi a {stationLabel(leg.alight, nicknames)}</span>
        </span>
      </Link>
    </li>
  )
}

/** Il tempo tra un mezzo e l'altro, e dove andare se si cambia fermata */
function Change({ from, to, nicknames }: { from: Leg; to: Leg; nicknames: Nicknames }) {
  const [a, b] = [from.alight, to.board]
  const meters = a.id !== b.id && hasPosition(a) && hasPosition(b) ? distanceMeters(a, b) : 0
  return (
    <li className="walk">
      <IoWalk />
      <span>
        {formatDuration(to.departure - from.arrival)} per il cambio
        {meters > 0 && `, ${formatDistance(meters)} a piedi fino a ${stopLabel(b, nicknames)}`}
      </span>
    </li>
  )
}

function Walk({ seconds, to, nicknames }: { seconds: number; to?: Stop; nicknames: Nicknames }) {
  if (seconds < 30) return null
  return (
    <li className="walk">
      <IoWalk />
      <span>
        {formatDuration(Math.max(60, seconds))} a piedi {to ? `fino a ${stopLabel(to, nicknames)}` : "fino all'arrivo"}
      </span>
    </li>
  )
}
