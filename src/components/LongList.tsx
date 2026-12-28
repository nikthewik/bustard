import type { ReactNode } from 'react'
import { useUrlParams } from '../hooks/useUrlParams'

interface Props<T> {
  items: T[]
  /** Righe mostrate all'inizio e aggiunte ogni volta */
  step: number
  /** Una riga, come <li> */
  children: (item: T) => ReactNode
}

/** Elenco che si allunga su richiesta: dalle fermate di città partono centinaia di corse al giorno */
export function LongList<T>({ items, step, children }: Props<T>) {
  const [params, updateParams] = useUrlParams()
  const shown = Math.max(step, Number(params.get('righe')) || 0)
  return (
    <>
      <ul className="list">{items.slice(0, shown).map(children)}</ul>
      {items.length > shown && (
        <button type="button" className="button soft" onClick={() => updateParams({ righe: String(shown + step) })}>
          Mostra altre corse
        </button>
      )}
    </>
  )
}
