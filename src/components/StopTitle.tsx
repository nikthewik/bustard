import { stopHeading } from '../data/names'
import type { Stop } from '../data/types'
import { TwoLines } from './TwoLines'

/** Nome della fermata su due righe, con quello scelto dall'utente se c'è */
export function StopTitle({ stop, nickname }: { stop: Stop; nickname?: string }) {
  const { title, detail } = stopHeading(stop, nickname)
  return <TwoLines primary={title} secondary={detail} />
}
