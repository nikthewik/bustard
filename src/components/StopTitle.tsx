import type { ReactNode } from 'react'
import { stopHeading } from '../data/names'
import type { Stop } from '../data/types'
import { NetworkIcon } from './NetworkIcon'
import { TwoLines } from './TwoLines'

/** Segno della rete e nome della fermata su due righe, con quello scelto dall'utente se c'è. Altre righe vanno in `children`. */
export function StopTitle({ stop, nickname, children }: { stop: Stop; nickname?: string; children?: ReactNode }) {
  const { title, detail } = stopHeading(stop, nickname)
  return (
    <>
      <NetworkIcon stop={stop} />
      <TwoLines
        primary={title}
        // Le linee della metro sono già nel segno
        secondary={stop.metro ? nickname && stop.name : detail}
      >
        {children}
      </TwoLines>
    </>
  )
}
