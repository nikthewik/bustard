import { IoBus } from 'react-icons/io5'
import { routeName } from '../data/names'
import type { Route } from '../data/types'

/** I dati hanno un colore per linea, ma Cotral usa lo stesso per tutte: vale il blu dell'app, che segue il tema */
export function RouteBadge({ route }: { route?: Route }) {
  return (
    <span className="route-badge" title={routeName(route)}>
      <IoBus />
      {route ? (route.short_name ?? route.id) : '?'}
    </span>
  )
}
