import type { ReactNode } from 'react'
import type { IconType } from 'react-icons'

interface Props {
  icon?: IconType
  title?: string
  /** Il messaggio cambia da solo: va annunciato dai lettori di schermo */
  live?: boolean
  children: ReactNode
}

/** Riquadro che spiega cosa manca e cosa si può fare */
export function Notice({ icon: Icon, title, live, children }: Props) {
  return (
    <div className="card notice" role={live ? 'status' : undefined}>
      {title && (
        <h3>
          {Icon && <Icon />}
          {title}
        </h3>
      )}
      {children}
    </div>
  )
}
