import type { Route, Stop } from './types'

/** Le reti mostrate nell'app. "atac" comprende tram e altri gestori dei bus urbani di Roma. */
export type Network = 'cotral' | 'atac' | 'metro'

export const NETWORKS: Network[] = ['cotral', 'atac', 'metro']

export const NETWORK_NAMES: Record<Network, string> = { cotral: 'Cotral', atac: 'ATAC', metro: 'Metro' }

/** Prefisso degli id di Roma, messo dalla pipeline perché alcune linee hanno lo stesso id di quelle Cotral */
export const ROME_PREFIX = 'rm:'

const isRome = (id: string) => id.startsWith(ROME_PREFIX)

export const stopNetwork = (stop: Stop): Network => (stop.metro ? 'metro' : isRome(stop.id) ? 'atac' : 'cotral')

/** Tipi di mezzo GTFS */
const TRAM = 0
const METRO = 1

export const isTram = (route: Route) => route.type === TRAM

export const routeNetwork = (route: Route): Network => (!isRome(route.id) ? 'cotral' : route.type === METRO ? 'metro' : 'atac')

/** Classe CSS con il colore di una linea della metro: "B1" ha quello della B */
export const lineClass = (line: string) => `metro-${line[0].toLowerCase()}`

/** Classe CSS con il colore di una linea: la rete, o la linea della metro */
export function routeClass(route?: Route): string {
  const network = route ? routeNetwork(route) : 'cotral'
  return network === 'metro' ? lineClass(route!.short_name ?? '?') : network
}

/** Linee da mostrare per una stazione: dove passa la B, la B1 è un doppione */
export const metroLines = (lines: string[]) => (lines.includes('B') ? lines.filter((l) => l !== 'B1') : lines)
