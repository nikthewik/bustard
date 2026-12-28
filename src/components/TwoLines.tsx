import type { ReactNode } from 'react'

/** Testo di una riga d'elenco: in evidenza la prima linea, sotto il dettaglio */
export function TwoLines({ primary, secondary, children }: { primary: ReactNode; secondary?: ReactNode; children?: ReactNode }) {
  return (
    <span className="two-lines">
      <span className="primary">{primary}</span>
      {secondary && <span className="secondary">{secondary}</span>}
      {children}
    </span>
  )
}
