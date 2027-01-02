import { IoBus } from 'react-icons/io5'
import { metroLines, stopNetwork } from '../data/networks'
import type { Stop } from '../data/types'
import { MetroSign } from './MetroSign'

/** Il segno della rete a cui appartiene la fermata: tondo per i bus, la M con le sue linee per la metro */
export function NetworkIcon({ stop }: { stop: Stop }) {
  if (stop.metro) return <MetroSign lines={metroLines(stop.metro)} />
  return (
    <span className={`network-icon ${stopNetwork(stop)}`} aria-hidden="true">
      <IoBus />
    </span>
  )
}
