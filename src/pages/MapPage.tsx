import 'leaflet/dist/leaflet.css'
import { useLiveQuery } from 'dexie-react-hooks'
import { divIcon, type Map as LeafletMap } from 'leaflet'
import { useEffect, useMemo, useState } from 'react'
import { IoLocate } from 'react-icons/io5'
import { CircleMarker, MapContainer, Marker, Popup, TileLayer, Tooltip, useMap, useMapEvents } from 'react-leaflet'
import { Link, useSearchParams } from 'react-router-dom'
import { FavoriteButton } from '../components/FavoriteButton'
import { RenameDialog } from '../components/RenameDialog'
import { StopTitle } from '../components/StopTitle'
import { db } from '../data/db'
import { useNicknames } from '../data/favorites'
import { stopLabel } from '../data/names'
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

const favoriteIcon = divIcon({
  className: 'stop-favorite',
  html: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5l2.9 6.2 6.6.8-4.9 4.6 1.3 6.7L12 17.5l-5.9 3.3 1.3-6.7L2.5 9.5l6.6-.8z"/></svg>',
  iconSize: [30, 30],
})

function StopPopup({ stop, nickname, onRename }: { stop: Stop; nickname?: string; onRename: (stop: Stop) => void }) {
  return (
    <Popup>
      <div className="stop-popup">
        <div className="stop-popup-head">
          <StopTitle stop={stop} nickname={nickname} showCode />
          <FavoriteButton kind="stop" refId={stop.id} label={stopLabel(stop)} onNamed={() => onRename(stop)} />
        </div>
        <Link to={`/fermata/${encodeURIComponent(stop.id)}`} className="button">
          Prossime partenze
        </Link>
        <button type="button" className="button soft" onClick={() => onRename(stop)}>
          {nickname ? 'Cambia nome' : 'Dai un nome'}
        </button>
      </div>
    </Popup>
  )
}

/** Fermate preferite: sempre visibili, anche quando le altre sono raggruppate */
function FavoritesLayer({ stops, onRename }: { stops: Stop[]; onRename: (stop: Stop) => void }) {
  const nicknames = useNicknames()
  return stops.map((s) => (
    <Marker key={s.id} position={[s.lat!, s.lon!]} icon={favoriteIcon} title={stopLabel(s, nicknames)} zIndexOffset={1000}>
      {nicknames.has(s.id) && (
        <Tooltip permanent direction="bottom" offset={[0, 14]} className="stop-name">
          {nicknames.get(s.id)}
        </Tooltip>
      )}
      <StopPopup stop={s} nickname={nicknames.get(s.id)} onRename={onRename} />
    </Marker>
  ))
}

/** Centra la mappa sulla fermata indicata da ?fermata=… */
function FocusStop({ stop }: { stop: Stop }) {
  const map = useMap()
  useEffect(() => {
    map.setView([stop.lat!, stop.lon!], 17)
  }, [map, stop.lat, stop.lon])
  return (
    <CircleMarker center={[stop.lat!, stop.lon!]} radius={18} interactive={false} pathOptions={{ color: '#f5b700', weight: 5, fill: false }} />
  )
}

function StopsLayer({ stops, onRename }: { stops: Stop[]; onRename: (stop: Stop) => void }) {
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
      pathOptions={{ color: '#fff', weight: 2, fillColor: '#003c71', fillOpacity: 1 }}
    >
      <StopPopup stop={s} onRename={onRename} />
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
      <IoLocate aria-hidden="true" />
    </button>
  )
}

export default function MapPage() {
  const [params] = useSearchParams()
  const focusId = params.get('fermata')
  const [renaming, setRenaming] = useState<Stop>()
  const favoriteIds = useLiveQuery(async () => new Set((await db.favorites.where('kind').equals('stop').toArray()).map((f) => f.ref)))
  const stops = useLiveQuery(() => db.stops.filter((s) => s.lat != null && s.lon != null && (s.location_type ?? 0) === 0).toArray())
  const others = useMemo(() => stops?.filter((s) => !favoriteIds?.has(s.id)), [stops, favoriteIds])
  const favorites = useMemo(() => stops?.filter((s) => favoriteIds?.has(s.id)), [stops, favoriteIds])
  const focused = useMemo(() => stops?.find((s) => s.id === focusId), [stops, focusId])

  return (
    <div className="map-page">
      <MapContainer center={LAZIO_CENTER} zoom={9} className="map" preferCanvas>
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          maxZoom={19}
        />
        {others && <StopsLayer stops={others} onRename={setRenaming} />}
        {favorites && <FavoritesLayer stops={favorites} onRename={setRenaming} />}
        {focused && <FocusStop stop={focused} />}
        <LocateButton />
      </MapContainer>
      {renaming && <RenameDialog stop={renaming} onClose={() => setRenaming(undefined)} />}
    </div>
  )
}
