import { divIcon, type DivIcon } from 'leaflet'
import { lineClass, metroLines, type Network } from '../../data/networks'

/** I pallini sono disegnati su canvas, che non legge le variabili CSS: stessi valori di --cotral e --atac in index.css */
export const STOP_COLORS: Record<Exclude<Network, 'metro'>, string> = { cotral: '#1b57b5', atac: '#98205a' }
export const SIGNAL = '#ffc928'

/** Il gruppo ha il colore della rete più presente */
export const clusterIcon = (count: number, network: Network) =>
  divIcon({ className: `stop-group ${network}`, html: String(count), iconSize: [38, 38] })

export const favoriteIcon = divIcon({
  className: 'stop-favorite',
  html: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5l2.9 6.2 6.6.8-4.9 4.6 1.3 6.7L12 17.5l-5.9 3.3 1.3-6.7L2.5 9.5l6.6-.8z"/></svg>',
  iconSize: [30, 30],
})

export const userIcon = divIcon({ className: 'user-position', iconSize: [20, 20] })

export const openedIcon = (network: Network) => divIcon({ className: `stop-opened ${network}`, iconSize: [22, 22] })

const metroIcons = new Map<string, DivIcon>()

/**
 * Una stazione: un quadrato per linea, con la lettera. Da lontano resta solo il colore, in piccolo,
 * altrimenti le stazioni del centro si coprirebbero.
 */
export function metroIcon(lines: string[], zoom: number, opened: boolean): DivIcon {
  const size = zoom < 11 ? 8 : zoom < 13 ? 13 : 24
  const shown = metroLines(lines)
  const key = [shown, size, opened].join('|')
  const known = metroIcons.get(key)
  if (known) return known
  const html = shown.map((line) => `<b class="${lineClass(line)}">${size === 24 ? line : ''}</b>`).join('')
  const className = `metro-stop${size === 24 ? '' : ' small'}${opened ? ' opened' : ''}`
  // Da lontano le linee si dividono lo stesso quadrato
  const icon = divIcon({ className, html, iconSize: [size === 24 ? size * shown.length : size, size] })
  metroIcons.set(key, icon)
  return icon
}
