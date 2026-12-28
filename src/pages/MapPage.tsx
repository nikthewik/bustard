import 'leaflet/dist/leaflet.css'
import { useLiveQuery } from 'dexie-react-hooks'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { MapContainer, Marker, TileLayer } from 'react-leaflet'
import { useSearchParams } from 'react-router-dom'
import { FavoritesLayer } from '../components/map/FavoritesLayer'
import { FocusStop } from '../components/map/FocusStop'
import { LocateButton, SaveView, ZoomButtons } from '../components/map/MapControls'
import { openedIcon } from '../components/map/markers'
import { StopPopup } from '../components/map/StopPopup'
import { StopsLayer } from '../components/map/StopsLayer'
import { latLng, saved } from '../components/map/view'
import { NetworkFilter } from '../components/NetworkFilter'
import { RenameDialog } from '../components/RenameDialog'
import { useFavoriteStopIds } from '../data/favorites'
import { mapStops } from '../data/queries'
import { stopNetwork } from '../data/networks'
import type { Stop } from '../data/types'
import { useNetworkFilter } from '../hooks/useNetworkFilter'

/** Fermata con il riquadro aperto, ricordata anche cambiando pagina */
function useOpenStop() {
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
  return { openId, open, close }
}

export default function MapPage() {
  const [params] = useSearchParams()
  const focusId = params.get('fermata')
  const [renaming, setRenaming] = useState<Stop>()
  const { openId, open, close } = useOpenStop()

  const { network, available, choose } = useNetworkFilter()
  const stops = useLiveQuery(() => mapStops())
  const favoriteIds = useFavoriteStopIds()
  const focused = useMemo(() => stops?.find((s) => s.id === focusId), [stops, focusId])
  const opened = useMemo(() => stops?.find((s) => s.id === openId), [stops, openId])
  const favorites = useMemo(() => stops?.filter((s) => favoriteIds?.has(s.id)), [stops, favoriteIds])
  // I preferiti e la fermata richiesta si vedono sempre, il filtro vale per le altre
  const others = useMemo(
    () => stops?.filter((s) => !favoriteIds?.has(s.id) && (!network || stopNetwork(s) === network || s === focused)),
    [stops, favoriteIds, network, focused],
  )
  const isFavorite = (stop: Stop) => !!favoriteIds?.has(stop.id)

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
        {focused && <FocusStop stop={focused} ring={opened !== focused || isFavorite(focused)} onOpen={open} />}
        {opened && !isFavorite(opened) && <Marker position={latLng(opened)} icon={openedIcon} interactive={false} keyboard={false} />}
        {opened && <StopPopup key={opened.id} stop={opened} onClose={() => close(opened)} onRename={() => setRenaming(opened)} />}
        <LocateButton />
      </MapContainer>
      {available && <NetworkFilter value={network} onChange={choose} className="map-filter" />}
      {renaming && <RenameDialog stop={renaming} onClose={() => setRenaming(undefined)} />}
    </div>
  )
}
