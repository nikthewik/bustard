import { IoBus, IoSubway } from 'react-icons/io5'
import { MdTram } from 'react-icons/md'
import { routeName } from '../data/names'
import { isTram, routeNetwork } from '../data/networks'
import type { Route } from '../data/types'

/** "B1" ha il colore della B */
const metroClass = (line: string | null) => `metro-${(line ?? '')[0]?.toLowerCase()}`

/** Il colore dice la rete o la linea della metro. Quelli nei dati non servono: Cotral ne ha uno solo, ATAC nessuno. */
export function RouteBadge({ route }: { route?: Route }) {
  const network = route && routeNetwork(route)
  const Icon = network === 'metro' ? IoSubway : route && isTram(route) ? MdTram : IoBus
  const color = network === 'metro' ? metroClass(route!.short_name) : (network ?? '')
  return (
    <span className={`route-badge ${color}`} title={routeName(route)}>
      <Icon />
      {network === 'metro' && <span className="visually-hidden">Metro</span>}
      {route ? (route.short_name ?? route.id) : '?'}
    </span>
  )
}
