import type { Route } from '../data/types'

export function RouteBadge({ route }: { route?: Route }) {
  if (!route) return <span className="route-badge">?</span>
  return (
    <span
      className="route-badge"
      style={{
        background: route.color ? `#${route.color}` : undefined,
        color: route.text_color ? `#${route.text_color}` : undefined,
      }}
      title={route.long_name ?? undefined}
    >
      {route.short_name ?? route.id}
    </span>
  )
}
