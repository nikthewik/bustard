import { DomEvent, type Map as LeafletMap } from 'leaflet'
import { useState } from 'react'
import type { IconType } from 'react-icons'
import { IoAdd, IoLocate, IoRemove } from 'react-icons/io5'
import { useMap, useMapEvents } from 'react-leaflet'
import { saved } from './view'

/** Ricorda la vista a ogni spostamento */
export function SaveView() {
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

/** I tocchi sui pulsanti non devono arrivare alla mappa, che chiuderebbe il riquadro aperto */
const keepFromMap = (el: HTMLElement | null) => {
  if (el) DomEvent.disableClickPropagation(el)
}

interface ButtonProps {
  icon: IconType
  label: string
  title?: string
  disabled: boolean
  onClick: () => void
}

const MapButton = ({ icon: Icon, label, title = label, disabled, onClick }: ButtonProps) => (
  <button type="button" aria-label={label} title={title} disabled={disabled} onClick={onClick}>
    <Icon />
  </button>
)

export function ZoomButtons() {
  const map = useMap()
  const [zoom, setZoom] = useState(() => map.getZoom())
  useMapEvents({ zoomend: () => setZoom(map.getZoom()) })
  return (
    <div className="map-buttons map-zoom" ref={keepFromMap}>
      <MapButton icon={IoAdd} label="Ingrandisci" disabled={zoom >= map.getMaxZoom()} onClick={() => map.zoomIn()} />
      <MapButton icon={IoRemove} label="Riduci" disabled={zoom <= map.getMinZoom()} onClick={() => map.zoomOut()} />
    </div>
  )
}

export function LocateButton() {
  const map = useMap()
  const [busy, setBusy] = useState(false)
  const locate = () => {
    setBusy(true)
    map.locate({ setView: true, maxZoom: 15 })
    map.once('locationfound locationerror', () => setBusy(false))
  }
  return (
    <div className="map-buttons map-locate" ref={keepFromMap}>
      <MapButton icon={IoLocate} label="Mostra la mia posizione" title="La mia posizione" disabled={busy} onClick={locate} />
    </div>
  )
}
