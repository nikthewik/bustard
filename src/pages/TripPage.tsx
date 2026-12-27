import { useLiveQuery } from 'dexie-react-hooks'
import { IoMapOutline } from 'react-icons/io5'
import { MdOutlineAltRoute } from 'react-icons/md'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { MotorwayBadge } from '../components/MotorwayBadge'
import { RouteBadge } from '../components/RouteBadge'
import { useNicknames } from '../data/favorites'
import { motorwayInfo, routeName, stopLabel } from '../data/names'
import { tripStops } from '../data/queries'
import { formatMinutes, formatTime } from '../data/time'

export default function TripPage() {
  const { routeId = '', tripId = '' } = useParams()
  const [params] = useSearchParams()
  const boarding = params.get('da')
  const alighting = params.get('a')
  const nicknames = useNicknames()
  const data = useLiveQuery(() => tripStops(routeId, tripId), [routeId, tripId])

  if (!data) return <p className="empty">Caricamento…</p>
  const { trip, route, stops } = data
  if (!trip) return <p className="empty">Corsa non trovata.</p>

  const first = stops[0]
  const last = stops[stops.length - 1]
  const firstBoarding = stops.findIndex((s) => s.stop_id === boarding)
  const alightIndex = firstBoarding < 0 ? -1 : stops.findIndex((s, i) => i > firstBoarding && s.stop_id === alighting)
  // Se la corsa ripassa dalla stessa fermata si sale all'ultima prima di scendere, come nella ricerca
  const boardingIndex =
    alightIndex < 0 ? firstBoarding : stops.findLastIndex((s, i) => i < alightIndex && s.stop_id === boarding)
  const stopClass = (i: number) => {
    if (i === boardingIndex) return 'here'
    if (i === alightIndex) return 'alight'
    if (i < boardingIndex) return 'before'
    return alightIndex >= 0 && i > alightIndex ? 'after' : undefined
  }
  const stopHint = (i: number) => (i === boardingIndex ? 'Sali qui' : i === alightIndex ? 'Scendi qui' : undefined)
  const motorway = motorwayInfo(trip)

  return (
    <section className="page">
      <div className="page-head">
        <div>
          <h2>{trip.headsign ?? (last.stop ? stopLabel(last.stop) : routeName(route))}</h2>
          <p className="subtitle">Da {first.stop ? stopLabel(first.stop) : first.stop_id}</p>
        </div>
        <RouteBadge route={route} />
      </div>

      <dl className="card details">
        <div>
          <dt>Orario</dt>
          <dd>
            {formatTime(first.departure)} – {formatTime(last.arrival)}
          </dd>
        </div>
        <div>
          <dt>Durata</dt>
          <dd>{formatMinutes(Math.round((last.arrival - first.departure) / 60))}</dd>
        </div>
        {motorway && (
          <div>
            <dt>
              <MdOutlineAltRoute aria-hidden="true" /> Autostrada
            </dt>
            <dd>{motorway.uses ? <MotorwayBadge trip={trip} /> : motorway.label}</dd>
          </div>
        )}
        <div>
          <dt>Corsa</dt>
          <dd>n. {trip.id}</dd>
        </div>
      </dl>

      <h3 className="list-title">{stops.length} fermate</h3>
      <ol className="card timeline">
        {stops.map((s, i) => (
          <li key={`${s.stop_id}-${i}`} className={stopClass(i)}>
            <time className="time">{formatTime(i === 0 ? s.departure : s.arrival)}</time>
            <Link to={`/fermata/${encodeURIComponent(s.stop_id)}`}>
              {s.stop ? stopLabel(s.stop, nicknames) : s.stop_id}
              {stopHint(i) && <small>{stopHint(i)}</small>}
            </Link>
            {stopHint(i) && s.stop?.lat != null && (
              <Link
                to={`/mappa?fermata=${encodeURIComponent(s.stop_id)}`}
                className="icon-button"
                aria-label={`Mostra sulla mappa dove ${i === boardingIndex ? 'salire' : 'scendere'}`}
                title={i === boardingIndex ? 'Dove salire' : 'Dove scendere'}
              >
                <IoMapOutline aria-hidden="true" />
              </Link>
            )}
          </li>
        ))}
      </ol>
    </section>
  )
}
