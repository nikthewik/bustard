import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { IoClose, IoSwapVertical, IoTimeOutline } from 'react-icons/io5'
import { useSearchParams } from 'react-router-dom'
import { FavoriteButton } from '../components/FavoriteButton'
import { StopPicker } from '../components/StopPicker'
import { TripRow } from '../components/TripRow'
import { db } from '../data/db'
import { useNicknames } from '../data/favorites'
import { stopLabel } from '../data/names'
import { journeysBetween } from '../data/queries'
import { forgetAllSearches, forgetSearch, rememberSearch, useRecentSearches } from '../data/recentSearches'
import { formatMinutes, formatTime, fromInputDate, secondsOfDay, toInputDate } from '../data/time'
import type { Stop } from '../data/types'

const currentTime = () => formatTime(secondsOfDay())

/** Lo stato della ricerca sta anche nell'indirizzo, così tornando indietro si ritrova tutto */
export default function SearchPage() {
  const [params, setParams] = useSearchParams()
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

  const setParam = (values: Record<string, string | undefined>) =>
    setParams(
      (old) => {
        const next = new URLSearchParams(old)
        for (const [key, value] of Object.entries(values)) {
          if (value) next.set(key, value)
          else next.delete(key)
        }
        return next
      },
      { replace: true },
    )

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
    setParam({ da: nextFrom?.id, a: nextTo?.id })
  }
  const chooseAll = (nextFrom?: Stop, nextTo?: Stop) => {
    choose(nextFrom, nextTo)
    setFormKey((k) => k + 1)
  }
  const reset = () => {
    chooseAll()
    setDate(toInputDate(new Date()))
    setTime(currentTime())
    setParam({ da: undefined, a: undefined, data: undefined, ora: undefined })
  }

  const [h, m] = time.split(':').map(Number)
  const fromSeconds = Number.isFinite(h) ? h * 3600 + (m || 0) * 60 : secondsOfDay()

  const results = useLiveQuery(
    () => (from && to ? journeysBetween(from.id, to.id, fromInputDate(date), fromSeconds) : Promise.resolve(null)),
    [from?.id, to?.id, date, fromSeconds],
  )

  return (
    <section className="page">
      <div className="page-head">
        <h2>Cerca una corsa</h2>
        {(from || to) && (
          <button type="button" className="text-button" onClick={reset}>
            Azzera
          </button>
        )}
      </div>
      <form onSubmit={(e) => e.preventDefault()}>
        <div className="card fields journey-fields" key={formKey}>
          <StopPicker label="Da" value={from} onChange={(s) => choose(s, to)} />
          <StopPicker label="A" from={from} value={to} onChange={(s) => choose(from, s)} />
          <button type="button" className="icon-button swap" onClick={() => chooseAll(to, from)} aria-label="Inverti partenza e arrivo" title="Inverti">
            <IoSwapVertical aria-hidden="true" />
          </button>
        </div>
        <div className="card fields split">
          <label className="field">
            <span>Data</span>
            <input
              type="date"
              value={date}
              onChange={(e) => {
                if (!e.target.value) return
                setDate(e.target.value)
                setParam({ data: e.target.value })
              }}
            />
          </label>
          <label className="field">
            <span>Dalle</span>
            <input
              type="time"
              value={time}
              onChange={(e) => {
                setTime(e.target.value)
                setParam({ ora: e.target.value })
              }}
            />
          </label>
        </div>
      </form>

      {from && to && (
        <div className="list-head">
          <h3 className="list-title">Corse dirette</h3>
          <FavoriteButton kind="journey" refId={`${from.id}>${to.id}`} label={`${stopLabel(from)} → ${stopLabel(to)}`} />
        </div>
      )}

      {results === null && !loading && recent.length === 0 && (
        <p className="empty">Scegli da dove parti e dove vai per vedere le corse dirette.</p>
      )}
      {!(from && to) && !loading && recent.length > 0 && (
        <>
          <div className="list-head">
            <h3 className="list-title">Ricerche recenti</h3>
            <button type="button" className="text-button" onClick={() => void forgetAllSearches()}>
              Elimina tutte
            </button>
          </div>
          <ul className="list">
            {recent.map((r) => {
              const fromLabel = stopLabel(r.from, nicknames)
              const toLabel = stopLabel(r.to, nicknames)
              return (
                <li key={r.id} className="row">
                  <button type="button" className="row-link" onClick={() => chooseAll(r.from, r.to)}>
                    <IoTimeOutline className="row-icon" aria-hidden="true" />
                    <span className="two-lines">
                      <span className="primary">{toLabel}</span>
                      <span className="secondary">Da {fromLabel}</span>
                    </span>
                  </button>
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={`Elimina la ricerca da ${fromLabel} a ${toLabel}`}
                    title="Elimina"
                    onClick={() => void forgetSearch(r.id)}
                  >
                    <IoClose aria-hidden="true" />
                  </button>
                </li>
              )
            })}
          </ul>
        </>
      )}
      {results?.length === 0 && (
        <p className="empty">
          Nessuna corsa diretta da quest'ora in poi. Prova un'altra data o una fermata vicina.
        </p>
      )}
      <ul className="list">
        {results?.map((j) => (
          <TripRow
            key={`${j.trip.id}-${j.departure}`}
            trip={j.trip}
            route={j.route}
            stopId={j.stop.id}
            alightId={j.alight.id}
            time={formatTime(j.departure)}
            title={`Arrivo ${formatTime(j.arrival)}`}
            detail={`Direzione ${j.headsign}${from && j.stop.id !== from.id ? '. Si sale alla fermata opposta' : ''}`}
            aside={formatMinutes(Math.round((j.arrival - j.departure) / 60))}
          />
        ))}
      </ul>
    </section>
  )
}
