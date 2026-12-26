import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { FavoriteButton } from '../components/FavoriteButton'
import { RouteBadge } from '../components/RouteBadge'
import { db } from '../data/db'
import { departuresFromStop } from '../data/queries'
import { formatTime, fromInputDate, secondsOfDay, toInputDate } from '../data/time'

export default function StopPage() {
  const { stopId = '' } = useParams()
  const [today] = useState(() => toInputDate(new Date()))
  const [date, setDate] = useState(today)
  const [showAll, setShowAll] = useState(false)

  const stop = useLiveQuery(() => db.stops.get(stopId), [stopId])
  const isToday = date === today
  const departures = useLiveQuery(
    () => departuresFromStop(stopId, fromInputDate(date), isToday && !showAll ? secondsOfDay() - 60 : 0),
    [stopId, date, isToday, showAll],
  )

  if (stop === undefined && departures === undefined) return <p className="empty">Caricamento…</p>
  if (!stop) return <p className="empty">Fermata non trovata.</p>

  return (
    <section className="page">
      <div className="page-title">
        <div>
          <h2>{stop.name}</h2>
          {stop.code && <small>Codice fermata {stop.code}</small>}
        </div>
        <FavoriteButton kind="stop" refId={stop.id} label={stop.name} />
      </div>

      <div className="toolbar">
        <label>
          Data <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        {isToday && (
          <label className="check">
            <input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} /> Mostra anche le
            corse passate
          </label>
        )}
      </div>

      {departures?.length === 0 && <p className="empty">Nessuna partenza per questa data.</p>}
      <ul className="list">
        {departures?.map((d) => (
          <li key={`${d.trip.id}-${d.departure}`}>
            <Link to={`/corsa/${encodeURIComponent(d.route?.id ?? '')}/${encodeURIComponent(d.trip.id)}`} className="list-row">
              <time className="time">{formatTime(d.departure)}</time>
              <RouteBadge route={d.route} />
              <span className="grow">→ {d.headsign}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
