import type { ReactNode } from 'react'
import { stopHeading } from '../data/names'
import type { Stop } from '../data/types'
import { TwoLines } from './TwoLines'

/** Nome della fermata su due righe, con quello scelto dall'utente se c'è. Altre righe vanno in `children`. */
export function StopTitle({ stop, nickname, children }: { stop: Stop; nickname?: string; children?: ReactNode }) {
  const { title, detail } = stopHeading(stop, nickname)
  return (
    <TwoLines primary={title} secondary={detail}>
      {children}
    </TwoLines>
  )
}
