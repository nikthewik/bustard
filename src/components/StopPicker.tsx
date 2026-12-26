import { useLiveQuery } from 'dexie-react-hooks'
import { useId, useState } from 'react'
import { searchStops } from '../data/queries'
import type { Stop } from '../data/types'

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
  const text = value ? value.name : typed
  const query = open && !value && typed.trim().length >= 2 ? typed : ''
  const results = useLiveQuery(() => searchStops(query, 8), [query]) ?? []

  return (
    <div className="stop-picker">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="search"
        autoComplete="off"
        placeholder="Nome o codice fermata"
        value={text}
        role="combobox"
        aria-expanded={open && results.length > 0}
        aria-controls={`${id}-list`}
        onChange={(e) => {
          setTyped(e.target.value)
          setOpen(true)
          if (value) onChange(undefined)
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
      />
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
                {s.name}
                {s.code && <small> · {s.code}</small>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
