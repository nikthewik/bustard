import type { Map as LeafletMap } from 'leaflet'
import type { LocatedStop, Position } from '../../data/geo'

/** Abbastanza vicino da distinguere i due lati della strada */
export const STOP_ZOOM = 18

/** Vista e fermata aperta, per ritrovare la mappa com'era tornando da un'altra pagina */
export const saved: { center: [number, number]; zoom: number; openId?: string; focusedKey?: string } = {
  // Il Lazio intero
  center: [41.9, 12.65],
  zoom: 9,
}

export const latLng = (at: { lat: number; lon: number }): [number, number] => [at.lat, at.lon]

/** Di quanti px la fermata sta sotto il centro: il riquadro si apre sopra e non deve finire sotto i pulsanti dello zoom */
const POPUP_SHIFT = 140
/** Spazio da lasciare in fondo alla mappa, o la fermata finirebbe dietro la barra delle tab */
const BOTTOM_ROOM = 100

/** Centro della mappa da cui si vedono bene la fermata e il suo riquadro */
export function centerForStop(map: LeafletMap, stop: LocatedStop, zoom: number): Position {
  const shift = Math.max(0, Math.min(POPUP_SHIFT, map.getSize().y / 2 - BOTTOM_ROOM))
  const { lat, lng } = map.unproject(map.project(latLng(stop), zoom).subtract([0, shift]), zoom)
  return { lat, lon: lng }
}

/** Per vedere le fermate intorno all'utente */
const USER_ZOOM = 16

/** Sposta la mappa su un punto */
function flyTo(map: LeafletMap, at: Position, zoom: number) {
  // Durante l'animazione Leaflet ingrandisce il disegno già fatto, pallini compresi: lo nascondiamo
  // e lasciamo solo i marcatori, che mantengono la loro dimensione
  const container = map.getContainer()
  container.classList.add('flying')
  map.once('moveend', () => requestAnimationFrame(() => container.classList.remove('flying')))
  const animate = !matchMedia('(prefers-reduced-motion: reduce)').matches
  map.flyTo(latLng(at), zoom, { animate, duration: 0.7 })
}

// Da più vicino si resta allo zoom scelto dall'utente

export function zoomToStop(map: LeafletMap, stop: LocatedStop) {
  const zoom = Math.max(map.getZoom(), STOP_ZOOM)
  flyTo(map, centerForStop(map, stop, zoom), zoom)
}

export const zoomToUser = (map: LeafletMap, position: Position) => flyTo(map, position, Math.max(map.getZoom(), USER_ZOOM))
