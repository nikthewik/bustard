import { useMap } from 'react-leaflet'
import type { LocatedStop } from '../../data/geo'
import { zoomToStop } from './view'

/** Toccando una fermata si apre il suo riquadro e la mappa si avvicina */
export function useStopTap(onOpen: (stop: LocatedStop) => void) {
  const map = useMap()
  return (stop: LocatedStop) => ({
    click: () => {
      onOpen(stop)
      zoomToStop(map, stop)
    },
  })
}
