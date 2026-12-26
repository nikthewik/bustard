import 'leaflet/dist/leaflet.css'
import { useLiveQuery } from 'dexie-react-hooks'
import { divIcon, type Map as LeafletMap } from 'leaflet'
import { useMemo, useState } from 'react'
import { CircleMarker, MapContainer, Marker, Popup, TileLayer, useMap, useMapEvents } from 'react-leaflet'
import { Link } from 'react-router-dom'
import { FavoriteButton } from '../components/FavoriteButton'
import { db } from '../data/db'
import type { Stop } from '../data/types'

const LAZIO_CENTER: [number, number] = [41.9, 12.65]
/** Oltre questo numero di fermate visibili le raggruppiamo */
const MAX_MARKERS = 600
/** Lato in pixel dei riquadri usati per raggruppare */
const GROUP_SIZE = 80

interface StopGroup {
  key: string
  lat: number
  lon: number
  count: number
}

function groupStops(stops: Stop[], map: LeafletMap, zoom: number): StopGroup[] {
  const cells = new Map<string, StopGroup>()
  for (const s of stops) {
    const p = map.project([s.lat!, s.lon!], zoom)
    const key = `${zoom}:${Math.floor(p.x / GROUP_SIZE)}:${Math.floor(p.y / GROUP_SIZE)}`
    const g = cells.get(key) ?? { key, lat: 0, lon: 0, count: 0 }
    g.lat += s.lat!
    g.lon += s.lon!
    g.count++
    cells.set(key, g)
  }
  // Il gruppo sta nella posizione media delle sue fermate
  return [...cells.values()].map((g) => ({ ...g, lat: g.lat / g.count, lon: g.lon / g.count }))
}

const groupIcon = (count: number) => divIcon({ className: 'stop-group', html: String(count), iconSize: [38, 38] })

function StopsLayer({ stops }: { stops: Stop[] }) {
  const map = useMap()
  const [view, setView] = useState(() => ({ bounds: map.getBounds(), zoom: map.getZoom() }))
  const update = () => setView({ bounds: map.getBounds(), zoom: map.getZoom() })
  useMapEvents({ moveend: update, resize: update })

  const visible = useMemo(() => stops.filter((s) => view.bounds.contains([s.lat!, s.lon!])), [stops, view])
  const groups = useMemo(() => (visible.length > MAX_MARKERS ? groupStops(visible, map, view.zoom) : null), [visible, map, view])

  if (groups) {
    return groups.map((g) => (
      <Marker
        key={g.key}
        position={[g.lat, g.lon]}
        icon={groupIcon(g.count)}
        title={`${g.count} fermate: avvicina la mappa`}
        eventHandlers={{ click: () => map.setView([g.lat, g.lon], view.zoom + 2) }}
      />
    ))
  }
  return visible.map((s) => (
    <CircleMarker
      key={s.id}
      center={[s.lat!, s.lon!]}
      radius={7}
      pathOptions={{ color: '#fff', weight: 2, fillColor: '#0b4f9c', fillOpacity: 1 }}
    >
      <Popup>
        <div className="stop-popup">
          <strong>{s.name}</strong>
          {s.code && <small>Codice {s.code}</small>}
          <div className="row">
            <Link to={`/fermata/${encodeURIComponent(s.id)}`}>Prossime partenze →</Link>
            <FavoriteButton kind="stop" refId={s.id} label={s.name} />
          </div>
        </div>
      </Popup>
    </CircleMarker>
  ))
}

function LocateButton() {
  const map = useMap()
  const [busy, setBusy] = useState(false)
  return (
    <button
      type="button"
      className="map-locate"
      disabled={busy}
      aria-label="Mostra la mia posizione"
      onClick={() => {
        setBusy(true)
        map.locate({ setView: true, maxZoom: 15 })
        map.once('locationfound locationerror', () => setBusy(false))
      }}
    >
      ◎
    </button>
  )
}

export default function MapPage() {
  const stops = useLiveQuery(() => db.stops.filter((s) => s.lat != null && s.lon != null && (s.location_type ?? 0) === 0).toArray())

  return (
    <div className="map-page">
      <MapContainer center={LAZIO_CENTER} zoom={9} className="map" preferCanvas>
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          maxZoom={19}
        />
        {stops && <StopsLayer stops={stops} />}
        <LocateButton />
      </MapContainer>
    </div>
  )
}
