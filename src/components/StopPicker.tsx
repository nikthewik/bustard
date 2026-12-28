import { useLiveQuery } from 'dexie-react-hooks'
import { useId, useState } from 'react'
import { IoStar } from 'react-icons/io5'
import { useNicknames } from '../data/favorites'
import { stopLabel } from '../data/names'
import { reachableStops, searchStops } from '../data/stopSearch'
import type { Stop } from '../data/types'
import { NetworkIcon } from './NetworkIcon'
import { StopTitle } from './StopTitle'

interface Props {
  label: string
  value?: Stop
  onChange: (stop?: Stop) => void
  /** Se presente, propone per prime le fermate raggiungibili da questa senza cambi */
  from?: Stop
}

/** Campo di ricerca fermata con suggerimenti dal database locale */
export function StopPicker({ label, value, onChange, from }: Props) {
  const id = useId()
  const [typed, setTyped] = useState('')
  const [open, setOpen] = useState(false)
  // Con una fermata scelta mostriamo il suo nome, altrimenti il testo digitato
  const nicknames = useNicknames()
  const text = value ? stopLabel(value, nicknames) : typed
  // Prima di scrivere proponiamo le fermate preferite
  const query = value ? '' : typed.trim()
  const enabled = open && query.length !== 1
  const reachable = useLiveQuery(async () => (from ? { from: from.id, ids: await reachableStops(from.id) } : undefined), [from?.id])
  const loading = !!from && reachable?.from !== from.id
  const direct = from && !loading ? reachable?.ids : undefined
  const found = useLiveQuery(
    () => (enabled && !loading ? searchStops(query, 8, direct) : Promise.resolve(undefined)),
    [enabled, loading, query, direct],
  )
  const results = found ?? []

  return (
    <div className="stop-picker">
      <div className="stop-picker-row">
        <label htmlFor={id}>{label}</label>
        <input
          id={id}
          type="search"
          autoComplete="off"
          placeholder="Fermata, via o comune"
          value={text}
          role="combobox"
          aria-expanded={open && results.length > 0}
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
      {open && results.length > 0 && (
        <ul id={`${id}-list`} className="suggestions" role="listbox">
          {from && !query && (
            <li role="presentation" className="suggestions-title">
              Raggiungibili senza cambi da {stopLabel(from, nicknames)}
            </li>
          )}
          {results.map((s) => (
            <li key={s.id} role="option" aria-selected={value?.id === s.id}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onChange(s)
                  setOpen(false)
                }}
              >
                <NetworkIcon stop={s} />
                <StopTitle stop={s} nickname={nicknames.get(s.id)} />
                {nicknames.has(s.id) && <IoStar className="starred" role="img" aria-hidden={false} aria-label="Preferita" />}
              </button>
            </li>
          ))}
        </ul>
      )}
      {enabled && (query || from) && found?.length === 0 && (
        <p className="suggestions none" role="status">
          {query ? 'Nessuna fermata trovata. Prova con il nome della via o del comune.' : 'Scrivi il nome della fermata di arrivo.'}
        </p>
      )}
    </div>
  )
}
