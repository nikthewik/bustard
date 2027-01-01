import { useEffect } from 'react'
import { CircleMarker, useMap } from 'react-leaflet'
import { useLocation } from 'react-router-dom'
import type { LocatedStop } from '../../data/geo'
import { SIGNAL } from './markers'
import { centerForStop, latLng, saved, STOP_ZOOM } from './view'

/** Centra la mappa sulla fermata indicata da ?fermata=… e ne apre il riquadro */
export function FocusStop({ stop, ring, onOpen }: { stop: LocatedStop; ring: boolean; onOpen: (stop: LocatedStop) => void }) {
  const map = useMap()
  const { key } = useLocation()
  useEffect(() => {
    // Tornando indietro la chiave è la stessa: restano la vista e il riquadro lasciati dall'utente
    if (saved.focusedKey === key) return
    saved.focusedKey = key
    map.setView(latLng(centerForStop(map, stop, STOP_ZOOM)), STOP_ZOOM)
    onOpen(stop)
  }, [map, key, stop, onOpen])
  if (!ring) return null
  return <CircleMarker center={latLng(stop)} radius={18} interactive={false} pathOptions={{ color: SIGNAL, weight: 5, fill: false }} />
}
