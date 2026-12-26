import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { IoSwapVertical } from 'react-icons/io5'
import { useSearchParams } from 'react-router-dom'
import { FavoriteButton } from '../components/FavoriteButton'
import { StopPicker } from '../components/StopPicker'
import { TripRow } from '../components/TripRow'
import { db } from '../data/db'
import { stopLabel } from '../data/names'
import { journeysBetween } from '../data/queries'
import { formatMinutes, formatTime, fromInputDate, secondsOfDay, toInputDate } from '../data/time'
import type { Stop } from '../data/types'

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
      <div className="page-head">
        <h2>Cerca una corsa</h2>
      </div>
      <form onSubmit={(e) => e.preventDefault()}>
        <div className="card fields journey-fields">
          <StopPicker label="Da" value={from} onChange={setFrom} />
          <StopPicker label="A" value={to} onChange={setTo} />
          <button type="button" className="icon-button swap" onClick={swap} aria-label="Inverti partenza e arrivo" title="Inverti">
            <IoSwapVertical aria-hidden="true" />
          </button>
        </div>
        <div className="card fields split">
          <label className="field">
            <span>Data</span>
            <input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
          </label>
          <label className="field">
            <span>Dalle</span>
            <input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
          </label>
        </div>
      </form>

      {from && to && (
        <div className="list-head">
          <h3 className="list-title">Corse dirette</h3>
          <FavoriteButton kind="journey" refId={`${from.id}>${to.id}`} label={`${stopLabel(from)} → ${stopLabel(to)}`} />
        </div>
      )}

      {results === null && <p className="empty">Scegli da dove parti e dove vai per vedere le corse dirette.</p>}
      {results?.length === 0 && (
        <p className="empty">
          Nessuna corsa diretta da quest'ora in poi. Prova un'altra data, o la fermata dall'altro lato della strada.
        </p>
      )}
      <ul className="list">
        {from &&
          results?.map((j) => (
            <TripRow
              key={`${j.trip.id}-${j.departure}`}
              trip={j.trip}
              route={j.route}
              stopId={from.id}
              time={formatTime(j.departure)}
              title={`Arrivo ${formatTime(j.arrival)}`}
              detail={`Direzione ${j.headsign}`}
              aside={formatMinutes(Math.round((j.arrival - j.departure) / 60))}
            />
          ))}
      </ul>
    </section>
  )
}
