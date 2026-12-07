import { useLiveQuery } from 'dexie-react-hooks'
import { Link, useParams } from 'react-router-dom'
import { RouteBadge } from '../components/RouteBadge'
import { tripStops } from '../data/queries'
import { formatTime } from '../data/time'

export default function TripPage() {
  const { routeId = '', tripId = '' } = useParams()
  const data = useLiveQuery(() => tripStops(routeId, tripId), [routeId, tripId])

  if (!data) return <p className="empty">Caricamento…</p>
  if (!data.trip) return <p className="empty">Corsa non trovata.</p>

  return (
    <section className="page">
      <div className="page-title">
        <div>
          <h2>
            <RouteBadge route={data.route} /> {data.trip.headsign ?? data.stops.at(-1)?.stop?.name}
          </h2>
          {data.route?.long_name && <small>{data.route.long_name}</small>}
        </div>
      </div>
      <ol className="timeline">
        {data.stops.map((s, i) => (
          <li key={`${s.stop_id}-${i}`}>
            <time className="time">{formatTime(i === 0 ? s.departure : s.arrival)}</time>
            <Link to={`/fermata/${encodeURIComponent(s.stop_id)}`}>{s.stop?.name ?? s.stop_id}</Link>
          </li>
        ))}
      </ol>
    </section>
  )
}
