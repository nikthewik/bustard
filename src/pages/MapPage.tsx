import 'leaflet/dist/leaflet.css'
import { useLiveQuery } from 'dexie-react-hooks'
import type { LatLngBounds } from 'leaflet'
import { useMemo, useState } from 'react'
import { CircleMarker, MapContainer, Popup, TileLayer, useMap, useMapEvents } from 'react-leaflet'
import { Link } from 'react-router-dom'
import { FavoriteButton } from '../components/FavoriteButton'
import { db } from '../data/db'
import type { Stop } from '../data/types'

const LAZIO_CENTER: [number, number] = [41.9, 12.65]
/** Oltre questo numero di fermate visibili chiediamo di avvicinare la mappa */
const MAX_MARKERS = 600

function BoundsWatcher({ onChange }: { onChange: (b: LatLngBounds) => void }) {
  const map = useMapEvents({
    moveend: () => onChange(map.getBounds()),
  })
  return null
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
  const [bounds, setBounds] = useState<LatLngBounds>()

  const visible = useMemo<Stop[]>(() => {
    if (!stops) return []
    if (!bounds) return stops.length <= MAX_MARKERS ? stops : []
    return stops.filter((s) => bounds.contains([s.lat!, s.lon!]))
  }, [stops, bounds])

  const tooMany = visible.length > MAX_MARKERS

  return (
    <div className="map-page">
      <MapContainer center={LAZIO_CENTER} zoom={9} className="map" preferCanvas>
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          maxZoom={19}
        />
        <BoundsWatcher onChange={setBounds} />
        <LocateButton />
        {!tooMany &&
          visible.map((s) => (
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
          ))}
      </MapContainer>
      {tooMany && <div className="map-hint">Avvicina la mappa per vedere le fermate</div>}
    </div>
  )
}
