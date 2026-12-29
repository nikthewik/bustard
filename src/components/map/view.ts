import type { Map as LeafletMap } from 'leaflet'
import type { LocatedStop } from '../../data/geo'

/** Abbastanza vicino da distinguere i due lati della strada */
export const STOP_ZOOM = 18

/** Vista e fermata aperta, per ritrovare la mappa com'era tornando da un'altra pagina */
export const saved: { center: [number, number]; zoom: number; openId?: string; focusedKey?: string } = {
  // Il Lazio intero
  center: [41.9, 12.65],
  zoom: 9,
}

export const latLng = (at: { lat: number; lon: number }): [number, number] => [at.lat, at.lon]

/** Avvicina la mappa a una fermata; da più vicino resta allo zoom scelto dall'utente */
export function zoomToStop(map: LeafletMap, stop: LocatedStop) {
  // Durante l'animazione Leaflet ingrandisce il disegno già fatto, pallini compresi: lo nascondiamo
  // e lasciamo solo i marcatori, che mantengono la loro dimensione
  const container = map.getContainer()
  container.classList.add('flying')
  map.once('moveend', () => requestAnimationFrame(() => container.classList.remove('flying')))
  const animate = !matchMedia('(prefers-reduced-motion: reduce)').matches
  map.flyTo(latLng(stop), Math.max(map.getZoom(), STOP_ZOOM), { animate, duration: 0.7 })
}
