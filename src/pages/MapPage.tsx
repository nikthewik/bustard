import 'leaflet/dist/leaflet.css'
import { useLiveQuery } from 'dexie-react-hooks'
import { divIcon, DomEvent, type Map as LeafletMap } from 'leaflet'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { IoAdd, IoLocate, IoRemove } from 'react-icons/io5'
import { CircleMarker, MapContainer, Marker, Popup, TileLayer, Tooltip, useMap, useMapEvents } from 'react-leaflet'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { FavoriteButton } from '../components/FavoriteButton'
import { RenameDialog } from '../components/RenameDialog'
import { StopTitle } from '../components/StopTitle'
import { db } from '../data/db'
import { useNicknames } from '../data/favorites'
import { isSameStop } from '../data/groups'
import { stopLabel } from '../data/names'
import type { Stop } from '../data/types'

const LAZIO_CENTER: [number, number] = [41.9, 12.65]
/** Oltre questo numero di fermate visibili le raggruppiamo */
const MAX_MARKERS = 600
/** Lato in pixel dei riquadri usati per raggruppare */
const GROUP_SIZE = 80
/** Abbastanza vicino da distinguere i due lati della strada */
const STOP_ZOOM = 18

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

/** Vista e fermata aperta, per ritrovare la mappa com'era tornando da un'altra pagina */
const saved: { center: [number, number]; zoom: number; openId?: string; focusedKey?: string } = {
  center: LAZIO_CENTER,
  zoom: 9,
}

/** Avvicina la mappa a una fermata; da più vicino resta allo zoom scelto dall'utente */
function zoomToStop(map: LeafletMap, stop: Stop) {
  // Durante l'animazione Leaflet ingrandisce il disegno già fatto, pallini compresi: lo nascondiamo
  // e lasciamo solo i marcatori, che mantengono la loro dimensione
  const container = map.getContainer()
  container.classList.add('flying')
  map.once('moveend', () => requestAnimationFrame(() => container.classList.remove('flying')))
  const animate = !matchMedia('(prefers-reduced-motion: reduce)').matches
  map.flyTo([stop.lat!, stop.lon!], Math.max(map.getZoom(), STOP_ZOOM), { animate, duration: 0.7 })
}

const openedIcon = divIcon({ className: 'stop-opened', iconSize: [22, 22] })

function SaveView() {
  useMapEvents({
    moveend: (e) => {
      const map = e.target as LeafletMap
      const { lat, lng } = map.getCenter()
      saved.center = [lat, lng]
      saved.zoom = map.getZoom()
    },
  })
  return null
}

interface PopupProps {
  stop: Stop
  onClose: (stop: Stop) => void
  onRename: (stop: Stop) => void
}

/** Un solo riquadro, fuori dai marcatori: resta aperto anche quando questi vengono ridisegnati */
function StopPopup({ stop, onClose, onRename }: PopupProps) {
  const nickname = useNicknames().get(stop.id)
  return (
    <Popup position={[stop.lat!, stop.lon!]} offset={[0, -8]} maxWidth={320} autoPan={false} eventHandlers={{ remove: () => onClose(stop) }}>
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
function FavoritesLayer({ stops, focused, onOpen }: { stops: Stop[]; focused?: Stop; onOpen: (stop: Stop) => void }) {
  const map = useMap()
  const nicknames = useNicknames()
  // Il nome non deve coprire la fermata opposta, se è quella richiesta
  const isAbove = (s: Stop) => !!focused && focused.id !== s.id && isSameStop(focused, s) && focused.lat! < s.lat!
  return stops.map((s) => (
    <Marker
      key={s.id}
      position={[s.lat!, s.lon!]}
      icon={favoriteIcon}
      title={stopLabel(s, nicknames)}
      zIndexOffset={1000}
      eventHandlers={{
        click: () => {
          onOpen(s)
          zoomToStop(map, s)
        },
      }}
    >
      {nicknames.has(s.id) && (
        <Tooltip
          key={isAbove(s) ? 'top' : 'bottom'}
          permanent
          direction={isAbove(s) ? 'top' : 'bottom'}
          offset={[0, isAbove(s) ? -14 : 14]}
          className="stop-name"
        >
          {nicknames.get(s.id)}
        </Tooltip>
      )}
    </Marker>
  ))
}

/** Centra la mappa sulla fermata indicata da ?fermata=… e ne apre il riquadro */
function FocusStop({ stop, ring, onOpen }: { stop: Stop; ring: boolean; onOpen: (stop: Stop) => void }) {
  const map = useMap()
  const { key } = useLocation()
  useEffect(() => {
    // Tornando indietro la chiave è la stessa: restano la vista e il riquadro lasciati dall'utente
    if (saved.focusedKey === key) return
    saved.focusedKey = key
    map.setView([stop.lat!, stop.lon!], STOP_ZOOM)
    onOpen(stop)
  }, [map, key, stop, onOpen])
  if (!ring) return null
  return (
    <CircleMarker center={[stop.lat!, stop.lon!]} radius={18} interactive={false} pathOptions={{ color: '#ffc928', weight: 5, fill: false }} />
  )
}

function StopsLayer({ stops, onOpen }: { stops: Stop[]; onOpen: (stop: Stop) => void }) {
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
      pathOptions={{ color: '#fff', weight: 2, fillColor: '#14499a', fillOpacity: 1 }}
      eventHandlers={{
        click: () => {
          onOpen(s)
          zoomToStop(map, s)
        },
      }}
    />
  ))
}

/** I tocchi sui pulsanti non devono arrivare alla mappa, che chiuderebbe il riquadro aperto */
const keepFromMap = (el: HTMLElement | null) => {
  if (el) DomEvent.disableClickPropagation(el)
}

function ZoomButtons() {
  const map = useMap()
  const [zoom, setZoom] = useState(() => map.getZoom())
  useMapEvents({ zoomend: () => setZoom(map.getZoom()) })
  return (
    <div className="map-buttons map-zoom" ref={keepFromMap}>
      <button type="button" aria-label="Ingrandisci" title="Ingrandisci" disabled={zoom >= map.getMaxZoom()} onClick={() => map.zoomIn()}>
        <IoAdd aria-hidden="true" />
      </button>
      <button type="button" aria-label="Riduci" title="Riduci" disabled={zoom <= map.getMinZoom()} onClick={() => map.zoomOut()}>
        <IoRemove aria-hidden="true" />
      </button>
    </div>
  )
}

function LocateButton() {
  const map = useMap()
  const [busy, setBusy] = useState(false)
  return (
    <div className="map-buttons map-locate" ref={keepFromMap}>
      <button
        type="button"
        disabled={busy}
        aria-label="Mostra la mia posizione"
        title="La mia posizione"
        onClick={() => {
          setBusy(true)
          map.locate({ setView: true, maxZoom: 15 })
          map.once('locationfound locationerror', () => setBusy(false))
        }}
      >
        <IoLocate aria-hidden="true" />
      </button>
    </div>
  )
}

export default function MapPage() {
  const [params] = useSearchParams()
  const focusId = params.get('fermata')
  const [renaming, setRenaming] = useState<Stop>()
  const [openId, setOpenId] = useState(saved.openId)
  const mounted = useRef(false)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  useEffect(() => {
    saved.openId = openId
  }, [openId])

  const open = useCallback((stop: Stop) => setOpenId(stop.id), [])
  const close = (stop: Stop) => {
    // Leaflet chiude il riquadro anche quando si lascia la pagina: in quel caso va ricordato aperto
    setTimeout(() => {
      if (mounted.current) setOpenId((id) => (id === stop.id ? undefined : id))
    })
  }
  const favoriteIds = useLiveQuery(async () => new Set((await db.favorites.where('kind').equals('stop').toArray()).map((f) => f.ref)))
  const stops = useLiveQuery(() => db.stops.filter((s) => s.lat != null && s.lon != null && (s.location_type ?? 0) === 0).toArray())
  const focused = useMemo(() => stops?.find((s) => s.id === focusId), [stops, focusId])
  const favorites = useMemo(() => stops?.filter((s) => favoriteIds?.has(s.id)), [stops, favoriteIds])
  const opened = useMemo(() => stops?.find((s) => s.id === openId), [stops, openId])
  const others = useMemo(() => stops?.filter((s) => !favorites?.includes(s)), [stops, favorites])

  return (
    <div className="map-page">
      <MapContainer center={saved.center} zoom={saved.zoom} className="map" zoomControl={false} preferCanvas>
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          maxZoom={19}
        />
        {/* Prima di FocusStop: devono già ascoltare la mappa quando si sposta sulla fermata */}
        <SaveView />
        <ZoomButtons />
        {others && <StopsLayer stops={others} onOpen={open} />}
        {favorites && <FavoritesLayer stops={favorites} focused={focused} onOpen={open} />}
        {/* La fermata aperta ha già il suo anello */}
        {focused && <FocusStop stop={focused} ring={opened !== focused || !!favorites?.includes(focused)} onOpen={open} />}
        {opened && !favorites?.includes(opened) && (
          <Marker position={[opened.lat!, opened.lon!]} icon={openedIcon} interactive={false} keyboard={false} />
        )}
        {opened && <StopPopup key={opened.id} stop={opened} onClose={close} onRename={setRenaming} />}
        <LocateButton />
      </MapContainer>
      {renaming && <RenameDialog stop={renaming} onClose={() => setRenaming(undefined)} />}
    </div>
  )
}
