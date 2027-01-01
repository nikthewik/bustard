import { divIcon } from 'leaflet'

/** I pallini sono disegnati su canvas, che non legge le variabili CSS: stessi valori di --cotral e --signal */
export const COTRAL = '#14499a'
export const SIGNAL = '#ffc928'

export const clusterIcon = (count: number) => divIcon({ className: 'stop-group', html: String(count), iconSize: [38, 38] })

export const favoriteIcon = divIcon({
  className: 'stop-favorite',
  html: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5l2.9 6.2 6.6.8-4.9 4.6 1.3 6.7L12 17.5l-5.9 3.3 1.3-6.7L2.5 9.5l6.6-.8z"/></svg>',
  iconSize: [30, 30],
})

export const userIcon = divIcon({ className: 'user-position', iconSize: [20, 20] })

export const openedIcon = divIcon({ className: 'stop-opened', iconSize: [22, 22] })
