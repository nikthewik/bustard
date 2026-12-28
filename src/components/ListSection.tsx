import type { ReactNode } from 'react'

interface Props {
  title: string
  /** Comando a destra del titolo */
  action?: ReactNode
  /** Le righe, come <li> */
  children: ReactNode
}

/** Titolo ed elenco */
export function ListSection({ title, action, children }: Props) {
  const heading = <h3 className="list-title">{title}</h3>
  return (
    <>
      {action ? (
        <div className="list-head">
          {heading}
          {action}
        </div>
      ) : (
        heading
      )}
      <ul className="list">{children}</ul>
    </>
  )
}
