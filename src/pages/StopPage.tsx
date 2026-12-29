import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { IoCalendarOutline, IoMapOutline, IoPencil } from 'react-icons/io5'
import { MdHistory } from 'react-icons/md'
import { Link, useParams } from 'react-router-dom'
import { DateField, Field } from '../components/Field'
import { MapLink } from '../components/MapLink'
import { PageHead } from '../components/PageHead'
import { RenameDialog } from '../components/RenameDialog'
import { StopFavoriteButton } from '../components/StopFavoriteButton'
import { TripRow } from '../components/TripRow'
import { db } from '../data/db'
import { useNicknames } from '../data/favorites'
import { hasPosition } from '../data/geo'
import { stopGroup } from '../data/groups'
import { sideLabel, stopHeading } from '../data/names'
import { departuresFromStop, type Departure } from '../data/queries'
import { formatTime, fromInputDate, secondsOfDay, toInputDate } from '../data/time'
import { useUrlParams } from '../hooks/useUrlParams'
import { mapUrl } from '../links'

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
  const [params, updateParams] = useUrlParams()
  const [today] = useState(() => toInputDate(new Date()))
  const [date, setDate] = useState(() => params.get('data') ?? today)
  const [showAll, setShowAll] = useState(params.has('tutte'))
  const [otherSide, setOtherSide] = useState(params.has('opposta'))
  const [renaming, setRenaming] = useState(false)
  const nickname = useNicknames().get(stopId)

  const group = useLiveQuery(() => stopGroup(stopId), [stopId])
  const stop = useLiveQuery(() => db.stops.get(stopId), [stopId])
  const isToday = date === today
  const departures = useLiveQuery(
    () => departuresFromStop(stopId, fromInputDate(date), isToday && !showAll ? secondsOfDay() - 60 : 0),
    [stopId, date, isToday, showAll],
  )

  if (stop === undefined && departures === undefined) return <p className="empty">Caricamento…</p>
  if (!stop) return <p className="empty">Fermata non trovata.</p>

  const { title, detail } = stopHeading(stop, nickname)
  const siblings = group?.filter((s) => s.id !== stop.id) ?? []
  const here = departures?.filter((d) => d.stop.id === stop.id)
  const there = departures?.filter((d) => d.stop.id !== stop.id)
  const showOther = otherSide && siblings.length > 0
  const shown = showOther ? there : here
  const shownStop = showOther ? siblings[0] : stop
  const otherName = siblings.length === 1 ? 'Fermata opposta' : 'Fermate vicine'
  const chooseSide = (other: boolean) => {
    setOtherSide(other)
    updateParams({ opposta: other ? '1' : undefined })
  }

  return (
    <section className="page">
      <PageHead title={title} subtitle={detail}>
        <StopFavoriteButton stop={stop} onRename={() => setRenaming(true)} />
      </PageHead>

      <div className="actions">
        <button type="button" className="button soft" onClick={() => setRenaming(true)}>
          <IoPencil />
          {nickname ? 'Cambia nome' : 'Dai un nome'}
        </button>
        {hasPosition(stop) && (
          <Link to={mapUrl(stop.id)} className="button soft">
            <IoMapOutline />
            Sulla mappa
          </Link>
        )}
      </div>

      <div className="card">
        <DateField
          value={date}
          icon={IoCalendarOutline}
          onChange={(value) => {
            setDate(value)
            updateParams({ data: value === today ? undefined : value })
          }}
        />
        {isToday && (
          <Field label="Mostra le corse già partite" icon={MdHistory}>
            <input
              type="checkbox"
              className="switch"
              role="switch"
              checked={showAll}
              onChange={(e) => {
                setShowAll(e.target.checked)
                updateParams({ tutte: e.target.checked ? '1' : undefined })
              }}
            />
          </Field>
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
          {hasPosition(shownStop) && (
            <MapLink stopId={shownStop.id} label="Mostra questa fermata sulla mappa" title="Dove salire" />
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
