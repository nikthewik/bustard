import { useLiveQuery } from 'dexie-react-hooks'
import { useId, useState, type ReactNode } from 'react'
import { IoArrowForward, IoBus, IoLocate, IoStar } from 'react-icons/io5'
import { towards } from '../data/directions'
import { useFavoriteStopIds, useNicknames } from '../data/favorites'
import type { Position } from '../data/geo'
import { stopLabel } from '../data/names'
import { reachableStops, suggestStops } from '../data/stopSearch'
import { formatDistance, formatTime, fromInputDate, toInputDate } from '../data/time'
import type { Stop } from '../data/types'
import { locate, POSITION_PROBLEMS, type PositionStatus } from '../hooks/usePosition'
import { useVisibleRoom } from '../hooks/useVisibleRoom'
import { NetworkIcon } from './NetworkIcon'
import { StopTitle } from './StopTitle'
import { Suggestion, SuggestionGroup } from './Suggestions'
import { TwoLines } from './TwoLines'

interface Props {
  label: string
  value?: Stop
  onChange: (stop?: Stop) => void
  /** Se presente, propone per prime le fermate raggiungibili da questa senza cambi, nella data (AAAA-MM-GG) e dall'ora scelte */
  from?: { stop: Stop; date: string; seconds: number }
  /** Se presente, propone anche le fermate vicine all'utente, escluse quelle accanto a `awayFrom` */
  location?: { position?: Position; status: PositionStatus }
  awayFrom?: Stop
}

/** Ricordano che la fermata sta anche nell'altro gruppo, tra le preferite o tra le vicine */
const STARRED = <IoStar className="starred" role="img" aria-hidden={false} aria-label="Preferita" />
const LOCATED = <IoLocate role="img" aria-hidden={false} aria-label="Vicino a te" />

/** Campo di ricerca fermata con suggerimenti dal database locale, divisi in vicine, preferite e altre */
export function StopPicker({ label, value, onChange, from, location, awayFrom }: Props) {
  const id = useId()
  const [typed, setTyped] = useState('')
  const [open, setOpen] = useState(false)
  const [today] = useState(() => toInputDate(new Date()))
  /** L'utente ha chiesto le fermate vicine da qui: solo allora spieghiamo perché non arrivano */
  const [asked, setAsked] = useState(false)
  // Con una fermata scelta mostriamo il suo nome, altrimenti il testo digitato
  const nicknames = useNicknames()
  const favoriteIds = useFavoriteStopIds()
  const text = value ? stopLabel(value, nicknames) : typed
  // Prima di scrivere proponiamo le fermate vicine e le preferite
  const query = value ? '' : typed.trim()
  const enabled = open && query.length !== 1
  const fromKey = from && `${from.stop.id} ${from.date} ${from.seconds}`
  const reachable = useLiveQuery(
    async () => (from ? { key: fromKey, ids: await reachableStops(from.stop.id, fromInputDate(from.date), from.seconds) } : undefined),
    [fromKey],
  )
  const loading = !!from && reachable?.key !== fromKey
  const direct = from && !loading ? reachable?.ids : undefined
  const { position, status } = location ?? {}
  const found = useLiveQuery(
    () => (enabled && !loading ? suggestStops(query, { direct, position, awayFrom }) : Promise.resolve(undefined)),
    [enabled, loading, query, direct, position?.lat, position?.lon, awayFrom?.id],
  )
  const { nearby = [], favorites = [], others = [] } = found ?? {}
  const withoutChanges = others.filter((s) => direct?.has(s.id))
  const rest = others.filter((s) => !direct?.has(s.id))
  const count = nearby.length + favorites.length + others.length
  // Mentre si scrive, le fermate vicine compaiono solo se corrispondono al testo
  const showNearby = nearby.length > 0 || (!!location && !query)
  const expanded = open && (showNearby || count > 0)
  const list = useVisibleRoom(expanded)

  const distances = new Map(nearby.map((n) => [n.stop.id, n.distance]))

  const option = (stop: Stop, mark?: ReactNode, detail?: string) => (
    <Suggestion
      key={stop.id}
      selected={value?.id === stop.id}
      onChoose={() => {
        onChange(stop)
        setOpen(false)
      }}
    >
      <NetworkIcon stop={stop} />
      <StopTitle stop={stop} nickname={nicknames.get(stop.id)}>
        {detail && <span className="secondary">{detail}</span>}
      </StopTitle>
      {distances.has(stop.id) && (
        <span className="distance">
          {mark}
          {formatDistance(distances.get(stop.id)!)}
        </span>
      )}
    </Suggestion>
  )

  const waiting = status === 'checking' || status === 'locating'
  const nearbyItems =
    nearby.length > 0 ? (
      nearby.map((n) => option(n.stop, favoriteIds?.has(n.stop.id) && STARRED, towards(n.directions)))
    ) : position || waiting ? (
      <li role="presentation" className="suggestions-note">
        {waiting || !found ? 'Cerco le fermate vicine…' : 'Non ci sono fermate entro 30 km da te.'}
      </li>
    ) : (
      <Suggestion
        onChoose={() => {
          setAsked(true)
          void locate()
        }}
      >
        <TwoLines
          primary="Mostra le fermate vicine a me"
          secondary={asked && (status === 'denied' || status === 'failed') ? POSITION_PROBLEMS[status] : 'Usa la tua posizione'}
        />
      </Suggestion>
    )

  // "da Roma, Anagnina (Metro A) oggi dalle 15:30"
  const departing =
    from &&
    `da ${stopLabel(from.stop, nicknames)} ${from.date === today ? 'oggi' : `il ${from.date.slice(8)}/${from.date.slice(5, 7)}`} dalle ${formatTime(from.seconds)}`

  return (
    <div className="stop-picker">
      <div className="stop-picker-row">
        <label htmlFor={id}>{label}</label>
        <input
          id={id}
          type="search"
          autoComplete="off"
          spellCheck={false}
          placeholder="Fermata, via o comune"
          value={text}
          role="combobox"
          aria-expanded={expanded}
          aria-controls={`${id}-list`}
          onChange={(e) => {
            setTyped(e.target.value)
            setOpen(true)
            if (value) onChange(undefined)
          }}
          onFocus={(e) => {
            setOpen(true)
            e.target.select()
          }}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
        />
      </div>
      {expanded && (
        <div ref={list} id={`${id}-list`} className="suggestions" role="listbox" aria-label={`Fermate per il campo ${label}`}>
          {from && !query && <p className="suggestions-note">Fermate raggiungibili senza cambi {departing}. Per le altre, scrivi il nome.</p>}
          {showNearby && (
            <SuggestionGroup title="Vicino a te" icon={<IoLocate />}>
              {nearbyItems}
            </SuggestionGroup>
          )}
          {favorites.length > 0 && (
            <SuggestionGroup title="Preferite" icon={<IoStar className="starred" />}>
              {favorites.map((s) => option(s, LOCATED))}
            </SuggestionGroup>
          )}
          {withoutChanges.length > 0 && (
            <SuggestionGroup title="Senza cambi" icon={<IoArrowForward />}>
              {withoutChanges.map((s) => option(s))}
            </SuggestionGroup>
          )}
          {rest.length > 0 && (
            <SuggestionGroup title={count > rest.length ? 'Altre fermate' : 'Fermate'} icon={<IoBus />}>
              {rest.map((s) => option(s))}
            </SuggestionGroup>
          )}
        </div>
      )}
      {enabled && (query || from) && found && count === 0 && (
        <p className="suggestions none" role="status">
          {!from || query
            ? 'Nessuna fermata trovata. Prova con il nome della via o del comune.'
            : `Nessuna corsa diretta ${departing}. Scrivi il nome della fermata di arrivo per cercare anche i percorsi con cambio.`}
        </p>
      )}
    </div>
  )
}
