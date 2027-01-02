import { IoBus } from 'react-icons/io5'
import { MdTram } from 'react-icons/md'
import { routeName } from '../data/names'
import { isTram, routeNetwork } from '../data/networks'
import type { Route } from '../data/types'
import { MetroSign } from './MetroSign'

/** Il segno della linea: blu Cotral, bordeaux ATAC, M e lettera per la metro. I colori nei dati non bastano: Cotral ne ha uno solo, ATAC nessuno. */
export function RouteBadge({ route }: { route?: Route }) {
  const network = route && routeNetwork(route)
  if (network === 'metro') return <MetroSign lines={[route!.short_name ?? '?']} />
  const tram = !!route && isTram(route)
  const Icon = tram ? MdTram : IoBus
  return (
    <span className={`route-badge ${network ?? ''}`} title={routeName(route)}>
      <Icon />
      {tram && <span className="visually-hidden">Tram</span>}
      {route ? (route.short_name ?? route.id) : '?'}
    </span>
  )
}
