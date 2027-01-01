import { DomEvent, type Map as LeafletMap } from 'leaflet'
import { useState } from 'react'
import type { IconType } from 'react-icons'
import { IoAdd, IoClose, IoLocate, IoRemove } from 'react-icons/io5'
import { Marker, useMap, useMapEvents } from 'react-leaflet'
import { useMounted } from '../../hooks/useMounted'
import { locate, POSITION_PROBLEMS, useLivePosition } from '../../hooks/usePosition'
import { IconButton } from '../IconButton'
import { userIcon } from './markers'
import { latLng, saved, zoomToUser } from './view'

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

/** Il punto in cui si trova l'utente e il pulsante che lo porta al centro della mappa */
export function UserPosition() {
  const map = useMap()
  const position = useLivePosition()
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string>()
  const mounted = useMounted()

  const center = async () => {
    setBusy(true)
    setProblem(undefined)
    const found = await locate()
    // Nel frattempo si può aver cambiato pagina
    if (!mounted.current) return
    setBusy(false)
    if (typeof found === 'string') setProblem(POSITION_PROBLEMS[found])
    else zoomToUser(map, found)
  }

  return (
    <>
      {position && <Marker position={latLng(position)} icon={userIcon} interactive={false} keyboard={false} zIndexOffset={2000} />}
      <div className="map-buttons map-locate" ref={keepFromMap}>
        <MapButton icon={IoLocate} label="Mostra la mia posizione" title="La mia posizione" disabled={busy} onClick={() => void center()} />
      </div>
      {problem && (
        <div className="toast" role="alert" ref={keepFromMap}>
          <span>{problem}</span>
          <IconButton icon={IoClose} label="Chiudi" onClick={() => setProblem(undefined)} />
        </div>
      )}
    </>
  )
}
