/** secondi dalla mezzanotte → "HH:MM" (oltre le 24 riparte da 00) */
export function formatTime(seconds: number): string {
  const h = Math.floor(seconds / 3600) % 24
  const m = Math.floor((seconds % 3600) / 60)
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

/** Date → YYYYMMDD intero (ora locale) */
export function toGtfsDate(d: Date): number {
  return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate()
}

/** YYYYMMDD → "13/12/2026" */
export function formatGtfsDate(n: number): string {
  const s = String(n)
  return `${s.slice(6, 8)}/${s.slice(4, 6)}/${s.slice(0, 4)}`
}

/** "YYYY-MM-DD" (valore di <input type=date>) → Date locale */
export function fromInputDate(value: string): Date {
  const [y, m, d] = value.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function toInputDate(d: Date): string {
  const s = String(toGtfsDate(d))
  return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`
}

export function secondsOfDay(d: Date = new Date()): number {
  return d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds()
}

/** 95 → "1 h 35 min" */
export function formatMinutes(minutes: number): string {
  if (minutes < 60) return `${minutes} min`
  const m = minutes % 60
  return m ? `${Math.floor(minutes / 60)} h ${m} min` : `${minutes / 60} h`
}

/** 5700 secondi → "1 h 35 min" */
export const formatDuration = (seconds: number) => formatMinutes(Math.round(seconds / 60))

/** Minuti interi che mancano a un istante */
export const minutesUntil = (ms: number, now: number) => Math.max(0, Math.floor((ms - now) / 60_000))

export const changesText = (changes: number) => (changes === 0 ? 'Senza cambi' : changes === 1 ? '1 cambio' : `${changes} cambi`)

/** Istante → "HH:MM" (ora locale) */
export function formatClock(ms: number): string {
  return formatTime(secondsOfDay(new Date(ms)))
}

export function formatDistance(meters: number): string {
  if (meters < 1000) return `${Math.max(10, Math.round(meters / 10) * 10)} m`
  return `${(meters / 1000).toLocaleString('it', { maximumFractionDigits: 1 })} km`
}
