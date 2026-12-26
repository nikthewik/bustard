import { IoBus } from 'react-icons/io5'
import { routeName } from '../data/names'
import type { Route } from '../data/types'

export function RouteBadge({ route }: { route?: Route }) {
  return (
    <span
      className="route-badge"
      style={{
        background: route?.color ? `#${route.color}` : undefined,
        color: route?.text_color ? `#${route.text_color}` : undefined,
      }}
      title={routeName(route)}
    >
      <IoBus aria-hidden="true" />
      {route ? (route.short_name ?? route.id) : '?'}
    </span>
  )
}
