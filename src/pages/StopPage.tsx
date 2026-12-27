import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { IoMapOutline, IoPencil } from 'react-icons/io5'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { FavoriteButton } from '../components/FavoriteButton'
import { RenameDialog } from '../components/RenameDialog'
import { TripRow } from '../components/TripRow'
import { db } from '../data/db'
import { useNicknames } from '../data/favorites'
import { stopGroup } from '../data/groups'
import { parseStopName, sideLabel, stopLabel } from '../data/names'
import { departuresFromStop, type Departure } from '../data/queries'
import { formatTime, fromInputDate, secondsOfDay, toInputDate } from '../data/time'

/** Le due destinazioni più frequenti, per capire il senso di marcia */
function mainDirections(departures: Departure[]): string {
  const counts = new Map<string, number>()
  for (const d of departures) counts.set(d.headsign, (counts.get(d.headsign) ?? 0) + 1)
  const names = [...counts].sort((a, b) => b[1] - a[1]).map(([name]) => name)
  const others = names.length - 2
  if (others > 0) return `${names.slice(0, 2).join('; ')} e ${others === 1 ? "un'altra destinazione" : `altre ${others} destinazioni`}`
  return names.join('; ')
}

export default function StopPage() {
  const { stopId = '' } = useParams()
  const [params, setParams] = useSearchParams()
  const [today] = useState(() => toInputDate(new Date()))
  const [date, setDate] = useState(() => params.get('data') ?? today)
  const [showAll, setShowAll] = useState(params.has('tutte'))
  const [otherSide, setOtherSide] = useState(params.has('opposta'))
  const [renaming, setRenaming] = useState(false)
  const nickname = useNicknames().get(stopId)

  // Nell'indirizzo, così tornando da una corsa si ritrova la stessa vista
  const setParam = (key: string, value?: string) =>
    setParams(
      (old) => {
        const next = new URLSearchParams(old)
        if (value) next.set(key, value)
        else next.delete(key)
        return next
      },
      { replace: true },
    )

  const group = useLiveQuery(() => stopGroup(stopId), [stopId])
  const stop = useLiveQuery(() => db.stops.get(stopId), [stopId])
  const isToday = date === today
  const departures = useLiveQuery(
    () => departuresFromStop(stopId, fromInputDate(date), isToday && !showAll ? secondsOfDay() - 60 : 0),
    [stopId, date, isToday, showAll],
  )

  if (stop === undefined && departures === undefined) return <p className="empty">Caricamento…</p>
  if (!stop) return <p className="empty">Fermata non trovata.</p>

  const { title, place, code } = parseStopName(stop)
  const siblings = group?.filter((s) => s.id !== stop.id) ?? []
  const here = departures?.filter((d) => d.stop.id === stop.id)
  const there = departures?.filter((d) => d.stop.id !== stop.id)
  const showOther = otherSide && siblings.length > 0
  const shown = showOther ? there : here
  const shownStop = showOther ? siblings[0] : stop
  const otherName = siblings.length === 1 ? 'Fermata opposta' : 'Fermate vicine'
  const chooseSide = (other: boolean) => {
    setOtherSide(other)
    setParam('opposta', other ? '1' : undefined)
  }

  return (
    <section className="page">
      <div className="page-head">
        <div>
          <h2>{nickname ?? title}</h2>
          <p className="subtitle">
            {[nickname ? stopLabel(stop) : place, code && `codice\u00a0${code}`].filter(Boolean).join(', ')}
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

      <div className="card">
        <label className="field">
          <span>Data</span>
          <input
            type="date"
            value={date}
            onChange={(e) => {
              if (!e.target.value) return
              setDate(e.target.value)
              setParam('data', e.target.value === today ? undefined : e.target.value)
            }}
          />
        </label>
        {isToday && (
          <label className="field">
            <span>Mostra le corse già partite</span>
            <input
              type="checkbox"
              className="switch"
              role="switch"
              checked={showAll}
              onChange={(e) => {
                setShowAll(e.target.checked)
                setParam('tutte', e.target.checked ? '1' : undefined)
              }}
            />
          </label>
        )}
      </div>

      <h3 className="list-title">Partenze</h3>
      {siblings.length > 0 && (
        <fieldset className="segments">
          <legend className="visually-hidden">Da quale fermata</legend>
          <label>
            <input type="radio" name="side" checked={!showOther} onChange={() => chooseSide(false)} />
            <span>Questa fermata ({here?.length ?? 0})</span>
          </label>
          <label>
            <input type="radio" name="side" checked={showOther} onChange={() => chooseSide(true)} />
            <span>
              {otherName} ({there?.length ?? 0})
            </span>
          </label>
        </fieldset>
      )}
      {siblings.length > 0 && (
        <div className={`card side-note${showOther ? ' other' : ''}`}>
          <p>
            <strong>
              {showOther
                ? siblings.length === 1
                  ? "Si sale dall'altro lato della strada"
                  : 'Si sale da una fermata vicina con lo stesso nome'
                : 'Si sale qui'}
            </strong>
            {shown && shown.length > 0 && <span>Verso {mainDirections(shown)}</span>}
          </p>
          {shownStop.lat != null && (
            <Link to={`/mappa?fermata=${encodeURIComponent(shownStop.id)}`} className="icon-button" aria-label="Mostra questa fermata sulla mappa" title="Dove salire">
              <IoMapOutline aria-hidden="true" />
            </Link>
          )}
        </div>
      )}
      {shown?.length === 0 && (
        <p className="empty">{isToday && !showAll ? 'Per oggi non ci sono altre partenze.' : 'Nessuna partenza in questa data.'}</p>
      )}
      <ul className="list">
        {shown?.map((d) => (
          <TripRow
            key={`${d.trip.id}-${d.stop.id}-${d.departure}`}
            trip={d.trip}
            route={d.route}
            stopId={d.stop.id}
            time={formatTime(d.departure)}
            title={d.headsign}
            detail={sideLabel(d.stop, shown)}
          />
        ))}
      </ul>
      {renaming && <RenameDialog stop={stop} onClose={() => setRenaming(false)} />}
    </section>
  )
}
