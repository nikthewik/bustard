import { IoBus, IoSubway } from 'react-icons/io5'
import { stopNetwork } from '../data/networks'
import type { Stop } from '../data/types'

/** Bollino con il colore della rete a cui appartiene la fermata */
export function NetworkIcon({ stop }: { stop: Stop }) {
  const network = stopNetwork(stop)
  return <span className={`network-icon ${network}`}>{network === 'metro' ? <IoSubway /> : <IoBus />}</span>
}
