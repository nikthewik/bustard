import { useLiveQuery } from 'dexie-react-hooks'
import { useId, useState } from 'react'
import { IoStar } from 'react-icons/io5'
import { useNicknames } from '../data/favorites'
import { stopLabel } from '../data/names'
import { searchStops } from '../data/queries'
import type { Stop } from '../data/types'
import { StopTitle } from './StopTitle'

interface Props {
  label: string
  value?: Stop
  onChange: (stop?: Stop) => void
}

/** Campo di ricerca fermata con suggerimenti dal database locale */
export function StopPicker({ label, value, onChange }: Props) {
  const id = useId()
  const [typed, setTyped] = useState('')
  const [open, setOpen] = useState(false)
  // Con una fermata scelta mostriamo il suo nome, altrimenti il testo digitato
  const nicknames = useNicknames()
  const text = value ? stopLabel(value, nicknames) : typed
  // Prima di scrivere proponiamo le fermate preferite
  const query = value ? '' : typed.trim()
  const enabled = open && query.length !== 1
  const found = useLiveQuery(() => (enabled ? searchStops(query, 8) : Promise.resolve([])), [enabled, query])
  const results = found ?? []

  return (
    <div className="stop-picker">
      <div className="stop-picker-row">
        <label htmlFor={id}>{label}</label>
        <input
          id={id}
          type="search"
          autoComplete="off"
          placeholder="Comune, via o nome salvato"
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
                <StopTitle stop={s} nickname={nicknames.get(s.id)} showCode />
                {nicknames.has(s.id) && <IoStar className="starred" aria-label="Preferita" />}
              </button>
            </li>
          ))}
        </ul>
      )}
      {enabled && query && found?.length === 0 && (
        <p className="suggestions none" role="status">
          Nessuna fermata trovata. Prova con il nome del comune.
        </p>
      )}
    </div>
  )
}
