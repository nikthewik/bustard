import type { Stop } from './types'

export interface Position {
  lat: number
  lon: number
}

/** Fermata con le coordinate: alcune, nei dati, non le hanno */
export type LocatedStop = Stop & Position

export const hasPosition = (stop: Stop): stop is LocatedStop => stop.lat != null && stop.lon != null

export function distanceMeters(a: Position, b: Position): number {
  const rad = Math.PI / 180
  const x = (b.lon - a.lon) * rad * Math.cos(((a.lat + b.lat) / 2) * rad)
  const y = (b.lat - a.lat) * rad
  return Math.hypot(x, y) * 6_371_000
}
