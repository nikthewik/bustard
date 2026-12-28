import type { Map as LeafletMap } from 'leaflet'
import { useMemo, useState } from 'react'
import { CircleMarker, Marker, useMap, useMapEvents } from 'react-leaflet'
import type { LocatedStop } from '../../data/geo'
import { stopNetwork } from '../../data/networks'
import { clusterIcon, STOP_COLORS } from './markers'
import { latLng, zoomToStop } from './view'

/** Oltre questo numero di fermate visibili le raggruppiamo */
const MAX_MARKERS = 600
/** Lato in pixel dei riquadri usati per raggruppare */
const CLUSTER_SIZE = 80

interface Cluster {
  key: string
  lat: number
  lon: number
  count: number
}

function clusterStops(stops: LocatedStop[], map: LeafletMap, zoom: number): Cluster[] {
  const cells = new Map<string, Cluster>()
  for (const s of stops) {
    const p = map.project(latLng(s), zoom)
    const key = `${zoom}:${Math.floor(p.x / CLUSTER_SIZE)}:${Math.floor(p.y / CLUSTER_SIZE)}`
    const c = cells.get(key) ?? { key, lat: 0, lon: 0, count: 0 }
    c.lat += s.lat
    c.lon += s.lon
    c.count++
    cells.set(key, c)
  }
  // Il gruppo sta nella posizione media delle sue fermate
  return [...cells.values()].map((c) => ({ ...c, lat: c.lat / c.count, lon: c.lon / c.count }))
}

/** Le fermate visibili, una per una o raggruppate se sono troppe */
export function StopsLayer({ stops, onOpen }: { stops: LocatedStop[]; onOpen: (stop: LocatedStop) => void }) {
  const map = useMap()
  const readView = () => ({ bounds: map.getBounds(), zoom: map.getZoom() })
  const [view, setView] = useState(readView)
  const update = () => setView(readView())
  useMapEvents({ moveend: update, resize: update })

  const visible = useMemo(() => stops.filter((s) => view.bounds.contains(latLng(s))), [stops, view])
  const clusters = useMemo(() => (visible.length > MAX_MARKERS ? clusterStops(visible, map, view.zoom) : null), [visible, map, view])

  if (clusters) {
    return clusters.map((c) => (
      <Marker
        key={c.key}
        position={latLng(c)}
        icon={clusterIcon(c.count)}
        title={`${c.count} fermate: avvicina la mappa`}
        eventHandlers={{ click: () => map.setView(latLng(c), view.zoom + 2) }}
      />
    ))
  }
  return visible.map((s) => {
    const network = stopNetwork(s)
    return (
      <CircleMarker
        key={s.id}
        center={latLng(s)}
        radius={network === 'metro' ? 11 : 7}
        pathOptions={{ color: '#fff', weight: 2, fillColor: STOP_COLORS[network], fillOpacity: 1 }}
        eventHandlers={{
          click: () => {
            onOpen(s)
            zoomToStop(map, s)
          },
        }}
      />
    )
  })
}
