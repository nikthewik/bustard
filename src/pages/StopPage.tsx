import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { IoMapOutline, IoPencil } from 'react-icons/io5'
import { Link, useParams } from 'react-router-dom'
import { FavoriteButton } from '../components/FavoriteButton'
import { RenameDialog } from '../components/RenameDialog'
import { TripRow } from '../components/TripRow'
import { db } from '../data/db'
import { useNicknames } from '../data/favorites'
import { parseStopName, stopLabel } from '../data/names'
import { departuresFromStop } from '../data/queries'
import { formatTime, fromInputDate, secondsOfDay, toInputDate } from '../data/time'

export default function StopPage() {
  const { stopId = '' } = useParams()
  const [today] = useState(() => toInputDate(new Date()))
  const [date, setDate] = useState(today)
  const [showAll, setShowAll] = useState(false)
  const [renaming, setRenaming] = useState(false)
  const nickname = useNicknames().get(stopId)

  const stop = useLiveQuery(() => db.stops.get(stopId), [stopId])
  const isToday = date === today
  const departures = useLiveQuery(
    () => departuresFromStop(stopId, fromInputDate(date), isToday && !showAll ? secondsOfDay() - 60 : 0),
    [stopId, date, isToday, showAll],
  )

  if (stop === undefined && departures === undefined) return <p className="empty">Caricamento…</p>
  if (!stop) return <p className="empty">Fermata non trovata.</p>

  const { title, place, code } = parseStopName(stop)

  return (
    <section className="page">
      <div className="page-head">
        <div>
          <h2>{nickname ?? title}</h2>
          <p className="subtitle">
            {[nickname ? stopLabel(stop) : place, code && `codice ${code}`].filter(Boolean).join(', ')}
          </p>
        </div>
        <FavoriteButton kind="stop" refId={stop.id} label={stopLabel(stop)} onNamed={() => setRenaming(true)} />
      </div>

      <div className="actions">
        <button type="button" className="button soft" onClick={() => setRenaming(true)}>
          <IoPencil aria-hidden="true" />
          {nickname ? 'Cambia nome' : 'Dai un nome'}
        </button>
        {stop.lat != null && (
          <Link to={`/mappa?fermata=${encodeURIComponent(stop.id)}`} className="button soft">
            <IoMapOutline aria-hidden="true" />
            Sulla mappa
          </Link>
        )}
      </div>

      <div className="card fields">
        <label className="field">
          <span>Data</span>
          <input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
        </label>
        {isToday && (
          <label className="field">
            <span>Mostra le corse già partite</span>
            <input type="checkbox" className="switch" role="switch" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} />
          </label>
        )}
      </div>

      <h3 className="list-title">Partenze</h3>
      {departures?.length === 0 && (
        <p className="empty">{isToday && !showAll ? 'Per oggi non ci sono altre partenze.' : 'Nessuna partenza in questa data.'}</p>
      )}
      <ul className="list">
        {departures?.map((d) => (
          <TripRow
            key={`${d.trip.id}-${d.departure}`}
            trip={d.trip}
            route={d.route}
            stopId={stop.id}
            time={formatTime(d.departure)}
            title={d.headsign}
          />
        ))}
      </ul>
      {renaming && <RenameDialog stop={stop} onClose={() => setRenaming(false)} />}
    </section>
  )
}
