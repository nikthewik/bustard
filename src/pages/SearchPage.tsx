import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { IoClose, IoSwapVertical, IoTimeOutline } from 'react-icons/io5'
import { ConnectionRow } from '../components/ConnectionRow'
import { EstimateNote } from '../components/EstimateNote'
import { FavoriteButton } from '../components/FavoriteButton'
import { DateField, Field } from '../components/Field'
import { IconButton } from '../components/IconButton'
import { ListSection } from '../components/ListSection'
import { LongList } from '../components/LongList'
import { PageHead } from '../components/PageHead'
import { StopPicker } from '../components/StopPicker'
import { TripRow } from '../components/TripRow'
import { TwoLines } from '../components/TwoLines'
import { connectionsBetween, worthwhile } from '../data/connections'
import { db } from '../data/db'
import { useEstimates } from '../data/estimates'
import { useNicknames } from '../data/favorites'
import { journeyId } from '../data/journeyId'
import { stopLabel } from '../data/names'
import { journeysBetween } from '../data/queries'
import { forgetAllSearches, forgetSearch, rememberSearch, useRecentSearches } from '../data/recentSearches'
import { formatDuration, formatTime, fromInputDate, secondsOfDay, toInputDate } from '../data/time'
import type { Stop } from '../data/types'
import { usePosition } from '../hooks/usePosition'
import { useUrlParams } from '../hooks/useUrlParams'

const currentTime = () => formatTime(secondsOfDay())

/** Lo stato della ricerca sta anche nell'indirizzo, così tornando indietro si ritrova tutto */
export default function SearchPage() {
  const [params, updateParams] = useUrlParams()
  const [initial] = useState(() => ({ from: params.get('da'), to: params.get('a') }))
  const [loading, setLoading] = useState(!!(initial.from || initial.to))
  const [from, setFrom] = useState<Stop>()
  const [to, setTo] = useState<Stop>()
  const [date, setDate] = useState(() => params.get('data') ?? toInputDate(new Date()))
  const [time, setTime] = useState(() => params.get('ora') ?? currentTime())
  /** Cambia quando i campi vanno svuotati anche dal testo digitato */
  const [formKey, setFormKey] = useState(0)
  const recent = useRecentSearches()
  const nicknames = useNicknames()
  const location = usePosition()
  const isEstimated = useEstimates()

  useEffect(() => {
    let active = true
    void db.stops.bulkGet([initial.from ?? '', initial.to ?? '']).then(([da, a]) => {
      if (!active) return
      setFrom((s) => s ?? da)
      setTo((s) => s ?? a)
      setLoading(false)
    })
    return () => {
      active = false
    }
  }, [initial])

  useEffect(() => {
    if (from && to) void rememberSearch(from, to)
  }, [from, to])

  const choose = (nextFrom?: Stop, nextTo?: Stop) => {
    setFrom(nextFrom)
    setTo(nextTo)
    updateParams({ da: nextFrom?.id, a: nextTo?.id, righe: undefined, percorso: undefined })
  }
  const chooseAll = (nextFrom?: Stop, nextTo?: Stop) => {
    choose(nextFrom, nextTo)
    setFormKey((k) => k + 1)
  }
  const reset = () => {
    chooseAll()
    setDate(toInputDate(new Date()))
    setTime(currentTime())
    // Tutti insieme: due aggiornamenti di seguito partono dallo stesso indirizzo e vale solo l'ultimo
    updateParams({ da: undefined, a: undefined, data: undefined, ora: undefined, righe: undefined, percorso: undefined })
  }

  const [h, m] = time.split(':').map(Number)
  const fromSeconds = Number.isFinite(h) ? h * 3600 + (m || 0) * 60 : secondsOfDay()

  const searchKey = [from?.id, to?.id, date, fromSeconds].join('|')
  const results = useLiveQuery(
    () => (from && to ? journeysBetween(from.id, to.id, fromInputDate(date), fromSeconds) : Promise.resolve(null)),
    [from?.id, to?.id, date, fromSeconds],
  )
  const found = useLiveQuery(
    async () => {
      if (!from || !to) return undefined
      // Il risultato porta con sé la ricerca: mentre si calcola la nuova non si mostra la vecchia
      return { key: searchKey, connections: await connectionsBetween(from.id, to.id, fromInputDate(date), fromSeconds) }
    },
    [searchKey],
  )
  const connections = found?.key === searchKey ? worthwhile(found.connections, results ?? []) : undefined
  const shownRoutes = [...(results ?? []).map((j) => j.route), ...(connections ?? []).flatMap((c) => c.legs.map((l) => l.route))]
  const estimated = shownRoutes.some((route) => isEstimated(route, fromInputDate(date)))

  return (
    <section className="page">
      <PageHead title="Cerca una corsa">
        {(from || to) && (
          <button type="button" className="text-button" onClick={reset}>
            Azzera
          </button>
        )}
      </PageHead>
      <form onSubmit={(e) => e.preventDefault()}>
        {/* Prima dei campi, perché data e ora filtrano le fermate proposte in "A" */}
        <div className="card split">
          <DateField
            value={date}
            onChange={(value) => {
              setDate(value)
              updateParams({ data: value })
            }}
          />
          <Field label="Dalle">
            <input
              type="time"
              value={time}
              onChange={(e) => {
                setTime(e.target.value)
                updateParams({ ora: e.target.value })
              }}
            />
          </Field>
        </div>
        <div className="card journey-fields" key={formKey}>
          <StopPicker label="Da" location={location} awayFrom={to} value={from} onChange={(s) => choose(s, to)} />
          <StopPicker label="A" from={from && { stop: from, date, seconds: fromSeconds }} value={to} onChange={(s) => choose(from, s)} />
          <IconButton icon={IoSwapVertical} label="Inverti partenza e arrivo" title="Inverti" className="swap" onClick={() => chooseAll(to, from)} />
        </div>
      </form>

      {from && to && (
        <div className="list-head">
          <h3 className="list-title">Corse dirette</h3>
          <FavoriteButton kind="journey" refId={journeyId(from.id, to.id)} label={`${stopLabel(from)} → ${stopLabel(to)}`} />
        </div>
      )}

      {results === null && !loading && recent.length === 0 && (
        <p className="empty">Scegli da dove parti e dove vai: trovi le corse dirette e i percorsi con cambio.</p>
      )}
      {!(from && to) && !loading && recent.length > 0 && (
        <ListSection
          title="Ricerche recenti"
          action={
            <button type="button" className="text-button" onClick={() => void forgetAllSearches()}>
              Elimina tutte
            </button>
          }
        >
          {recent.map((r) => {
            const fromLabel = stopLabel(r.from, nicknames)
            const toLabel = stopLabel(r.to, nicknames)
            return (
              <li key={r.id} className="row">
                <button type="button" className="row-link" onClick={() => chooseAll(r.from, r.to)}>
                  <IoTimeOutline className="row-icon" />
                  <TwoLines primary={toLabel} secondary={`Da ${fromLabel}`} />
                </button>
                <IconButton
                  icon={IoClose}
                  label={`Elimina la ricerca da ${fromLabel} a ${toLabel}`}
                  title="Elimina"
                  onClick={() => void forgetSearch(r.id)}
                />
              </li>
            )
          })}
        </ListSection>
      )}
      {results?.length === 0 && (
        <p className="empty">
          Nessuna corsa diretta da quest'ora in poi.
          {connections?.length === 0 && " Non ho trovato nemmeno percorsi con cambio: prova un'altra data o una fermata vicina."}
        </p>
      )}
      {estimated && <EstimateNote />}
      <LongList items={results ?? []} step={12}>
        {(j) => (
          <TripRow
            key={`${j.trip.id}-${j.departure}`}
            trip={j.trip}
            route={j.route}
            stopId={j.stop.id}
            alightId={j.alight.id}
            time={formatTime(j.departure)}
            title={`Arrivo ${formatTime(j.arrival)}`}
            detail={`Direzione ${j.headsign}${from && j.stop.id !== from.id ? '. Si sale alla fermata opposta' : ''}`}
            aside={formatDuration(j.arrival - j.departure)}
          />
        )}
      </LongList>
      {from && to && !connections && <p className="empty">Cerco i percorsi con cambio…</p>}
      {connections && connections.length > 0 && (
        <ListSection title="Con cambio">
          {connections.map((c) => (
            <ConnectionRow
              key={c.id}
              connection={c}
              nicknames={nicknames}
              open={params.get('percorso') === c.id}
              onToggle={(open) => updateParams({ percorso: open ? c.id : undefined })}
            />
          ))}
        </ListSection>
      )}
    </section>
  )
}
