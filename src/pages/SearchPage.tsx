import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { FavoriteButton } from '../components/FavoriteButton'
import { RouteBadge } from '../components/RouteBadge'
import { StopPicker } from '../components/StopPicker'
import { db } from '../data/db'
import { journeysBetween } from '../data/queries'
import { formatTime, fromInputDate, secondsOfDay, toInputDate } from '../data/time'
import type { Stop } from '../data/types'

function durationLabel(seconds: number) {
  const min = Math.round(seconds / 60)
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}`
}

export default function SearchPage() {
  const [params, setParams] = useSearchParams()
  const [from, setFrom] = useState<Stop>()
  const [to, setTo] = useState<Stop>()
  const [date, setDate] = useState(() => toInputDate(new Date()))
  const [time, setTime] = useState(() => {
    const d = new Date()
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
  })

  // Precompila da ?da=…&a=… (usato dai preferiti "tratta")
  useEffect(() => {
    const da = params.get('da')
    const a = params.get('a')
    if (da) void db.stops.get(da).then(setFrom)
    if (a) void db.stops.get(a).then(setTo)
  }, [params])

  const [h, m] = time.split(':').map(Number)
  const fromSeconds = Number.isFinite(h) ? h * 3600 + (m || 0) * 60 : secondsOfDay()

  const results = useLiveQuery(
    () => (from && to ? journeysBetween(from.id, to.id, fromInputDate(date), fromSeconds) : Promise.resolve(null)),
    [from?.id, to?.id, date, fromSeconds],
  )

  const swap = () => {
    setFrom(to)
    setTo(from)
    setParams({})
  }

  return (
    <section className="page">
      <h2>Cerca una corsa</h2>
      <form className="search-form" onSubmit={(e) => e.preventDefault()}>
        <StopPicker label="Da" value={from} onChange={setFrom} />
        <button type="button" className="swap" onClick={swap} aria-label="Inverti partenza e arrivo">
          ⇅
        </button>
        <StopPicker label="A" value={to} onChange={setTo} />
        <div className="toolbar">
          <label>
            Data <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <label>
            Dalle <input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
          </label>
        </div>
      </form>

      {from && to && (
        <div className="page-title">
          <h3>
            {from.name} → {to.name}
          </h3>
          <FavoriteButton kind="journey" refId={`${from.id}>${to.id}`} label={`${from.name} → ${to.name}`} />
        </div>
      )}

      {results === null && <p className="empty">Scegli una fermata di partenza e una di arrivo.</p>}
      {results?.length === 0 && <p className="empty">Nessuna corsa diretta trovata per questa data e ora.</p>}
      <ul className="list">
        {results?.map((j) => (
          <li key={`${j.trip.id}-${j.departure}`}>
            <Link to={`/corsa/${encodeURIComponent(j.route?.id ?? '')}/${encodeURIComponent(j.trip.id)}`} className="list-row">
              <time className="time">{formatTime(j.departure)}</time>
              <span className="muted">→ {formatTime(j.arrival)}</span>
              <RouteBadge route={j.route} />
              <span className="grow muted">{durationLabel(j.arrival - j.departure)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
