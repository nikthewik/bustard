import { IoSpeedometer } from 'react-icons/io5'
import { motorwayInfo } from '../data/names'
import type { Trip } from '../data/types'

/** Cartello verde con il nome dell'autostrada per le corse che fanno l'autostrada; niente per le altre */
export function MotorwayBadge({ trip }: { trip: Trip }) {
  const info = motorwayInfo(trip)
  if (!info?.uses) return null
  return (
    <span className="motorway-badge" role="img" aria-label={info.label} title={info.label}>
      <IoSpeedometer aria-hidden="true" />
      {info.sign}
    </span>
  )
}
