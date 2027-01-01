import { useId, type ReactNode } from 'react'

/** Gruppo di voci con il suo titolo, nella tendina di StopPicker */
export function SuggestionGroup({ title, icon, children }: { title: string; icon: ReactNode; children: ReactNode }) {
  const id = useId()
  return (
    <ul role="group" aria-labelledby={id}>
      <li role="presentation" id={id} className="suggestions-title">
        {icon}
        {title}
      </li>
      {children}
    </ul>
  )
}

/** Voce da scegliere. Il tocco non toglie il cursore dal campo, altrimenti la tendina si chiuderebbe. */
export function Suggestion({ selected = false, onChoose, children }: { selected?: boolean; onChoose: () => void; children: ReactNode }) {
  return (
    <li role="option" aria-selected={selected}>
      <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={onChoose}>
        {children}
      </button>
    </li>
  )
}
