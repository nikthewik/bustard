import { useLiveQuery } from 'dexie-react-hooks'
import { MdOutlineAltRoute } from 'react-icons/md'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { MapLink } from '../components/MapLink'
import { MotorwayBadge } from '../components/MotorwayBadge'
import { PageHead } from '../components/PageHead'
import { RouteBadge } from '../components/RouteBadge'
import { useNicknames } from '../data/favorites'
import { hasPosition } from '../data/geo'
import { headsignOf, motorwayInfo, routeName, stationLabel } from '../data/names'
import { routeNetwork } from '../data/networks'
import { tripStops } from '../data/queries'
import { formatDuration, formatTime } from '../data/time'
import { stopUrl } from '../links'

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
      <PageHead
        title={headsignOf(trip, last.stop) || routeName(route)}
        subtitle={`Da ${first.stop ? stationLabel(first.stop) : first.stop_id}`}
      >
        <RouteBadge route={route} />
      </PageHead>

      <dl className="card details">
        <div>
          <dt>Orario</dt>
          <dd>
            {formatTime(first.departure)} – {formatTime(last.arrival)}
          </dd>
        </div>
        <div>
          <dt>Durata</dt>
          <dd>{formatDuration(last.arrival - first.departure)}</dd>
        </div>
        {motorway && (
          <div>
            <dt>
              <MdOutlineAltRoute /> Autostrada
            </dt>
            <dd>{motorway.uses ? <MotorwayBadge trip={trip} /> : motorway.label}</dd>
          </div>
        )}
        {/* Quelle di Roma non hanno un numero da mostrare */}
        {route && routeNetwork(route) === 'cotral' && (
          <div>
            <dt>Corsa</dt>
            <dd>n. {trip.id}</dd>
          </div>
        )}
      </dl>

      <h3 className="list-title">{stops.length} fermate</h3>
      <ol className="card timeline">
        {stops.map((s, i) => (
          <li key={`${s.stop_id}-${i}`} className={stopClass(i)}>
            <time className="time">{formatTime(i === 0 ? s.departure : s.arrival)}</time>
            <Link to={stopUrl(s.stop_id)}>
              {s.stop ? stationLabel(s.stop, nicknames) : s.stop_id}
              {stopHint(i) && <small>{stopHint(i)}</small>}
            </Link>
            {stopHint(i) && s.stop && hasPosition(s.stop) && (
              <MapLink
                stopId={s.stop_id}
                label={`Mostra sulla mappa dove ${i === boardingIndex ? 'salire' : 'scendere'}`}
                title={i === boardingIndex ? 'Dove salire' : 'Dove scendere'}
              />
            )}
          </li>
        ))}
      </ol>
    </section>
  )
}
