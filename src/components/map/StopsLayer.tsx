import type { Map as LeafletMap } from 'leaflet'
import { useMemo, useState } from 'react'
import { CircleMarker, Marker, useMap, useMapEvents } from 'react-leaflet'
import type { LocatedStop } from '../../data/geo'
import { stopLabel } from '../../data/names'
import { stopNetwork, type Network } from '../../data/networks'
import { clusterIcon, metroIcon, STOP_COLORS } from './markers'
import { useStopTap } from './useStopTap'
import { latLng } from './view'

/** Oltre questo numero di fermate visibili le raggruppiamo */
const MAX_MARKERS = 600
/** Lato in pixel dei riquadri usati per raggruppare */
const CLUSTER_SIZE = 80

interface Cluster {
  key: string
  lat: number
  lon: number
  count: number
  /** la rete più presente */
  network: Network
}

function clusterStops(stops: LocatedStop[], map: LeafletMap, zoom: number): Cluster[] {
  const cells = new Map<string, Omit<Cluster, 'network'> & { atac: number }>()
  for (const s of stops) {
    const p = map.project(latLng(s), zoom)
    const key = `${zoom}:${Math.floor(p.x / CLUSTER_SIZE)}:${Math.floor(p.y / CLUSTER_SIZE)}`
    const c = cells.get(key) ?? { key, lat: 0, lon: 0, count: 0, atac: 0 }
    c.lat += s.lat
    c.lon += s.lon
    c.count++
    if (stopNetwork(s) === 'atac') c.atac++
    cells.set(key, c)
  }
  // Il gruppo sta nella posizione media delle sue fermate
  return [...cells.values()].map(({ key, lat, lon, count, atac }) => ({
    key,
    lat: lat / count,
    lon: lon / count,
    count,
    network: atac > count / 2 ? 'atac' : 'cotral',
  }))
}

interface Props {
  stops: LocatedStop[]
  openId?: string
  onOpen: (stop: LocatedStop) => void
}

/** Le fermate visibili, una per una o raggruppate se sono troppe. Le stazioni della metro si vedono sempre. */
export function StopsLayer({ stops, openId, onOpen }: Props) {
  const map = useMap()
  const onTap = useStopTap(onOpen)
  const readView = () => ({ bounds: map.getBounds(), zoom: map.getZoom() })
  const [view, setView] = useState(readView)
  const update = () => setView(readView())
  useMapEvents({ moveend: update, resize: update })

  const inView = useMemo(() => stops.filter((s) => view.bounds.contains(latLng(s))), [stops, view])
  const visible = useMemo(() => inView.filter((s) => !s.metro), [inView])
  const clusters = useMemo(() => (visible.length > MAX_MARKERS ? clusterStops(visible, map, view.zoom) : null), [visible, map, view])

  const stations = inView.flatMap((s) =>
    s.metro ? (
      <Marker
        key={s.id}
        position={latLng(s)}
        icon={metroIcon(s.metro, view.zoom, s.id === openId)}
        title={stopLabel(s)}
        zIndexOffset={500}
        eventHandlers={onTap(s)}
      />
    ) : (
      []
    ),
  )

  const buses = clusters
    ? clusters.map((c) => (
        <Marker
          key={c.key}
          position={latLng(c)}
          icon={clusterIcon(c.count, c.network)}
          title={`${c.count} fermate: avvicina la mappa`}
          eventHandlers={{ click: () => map.setView(latLng(c), view.zoom + 2) }}
        />
      ))
    : visible.map((s) => (
        <CircleMarker
          key={s.id}
          center={latLng(s)}
          radius={7}
          pathOptions={{ color: '#fff', weight: 2, fillColor: STOP_COLORS[stopNetwork(s) === 'atac' ? 'atac' : 'cotral'], fillOpacity: 1 }}
          eventHandlers={onTap(s)}
        />
      ))

  return (
    <>
      {buses}
      {stations}
    </>
  )
}
