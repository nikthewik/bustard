import type { Route, Stop, Trip } from './types'

const PARTICLES = new Set('di da de del dei della delle dello degli in la le lo il al alla sul e'.split(' '))

/** "CASTEL MADAMA" → "Castel Madama"; sigle corte come FS o (AQ) restano maiuscole */
function titleCase(text: string): string {
  return text.replace(/\p{L}+/gu, (word, at: number) => {
    if (word !== word.toUpperCase()) return word
    const lower = word.toLowerCase()
    if (at > 0 && PARTICLES.has(lower)) return lower
    return word.length < 3 && !PARTICLES.has(lower) ? word : word[0] + lower.slice(1)
  })
}

interface StopName {
  /** la parte che distingue la fermata, es. "Campo Sportivo" */
  title: string
  /** il comune, quando è separato dal resto */
  place?: string
  code?: string
}

/** "(Metro B)" non si spezza su due righe */
const keepTogether = (text: string) => text.replace(/\([^)]{1,14}\)/g, (part) => part.replaceAll(' ', '\u00a0'))

/** I nomi Cotral sono come "ARTENA | Campo Sportivo # 1021" */
function parseStopName(stop: Pick<Stop, 'name' | 'code'>): StopName {
  const match = /^(.*?)\s*#\s*(\S+)\s*$/.exec(stop.name)
  const [place, ...rest] = (match?.[1] ?? stop.name).split('|').map((s) => s.trim())
  const detail = rest.join(' ')
  return {
    title: keepTogether(detail ? detail[0].toUpperCase() + detail.slice(1) : titleCase(place)),
    place: detail ? titleCase(place) : undefined,
    code: stop.code ?? match?.[2],
  }
}

/** Nome su due righe: quello scelto dall'utente o quello ufficiale, poi comune e codice */
export function stopHeading(stop: Stop, nickname?: string): { title: string; detail: string } {
  const { title, place, code } = parseStopName(stop)
  const detail = [nickname ? stopLabel(stop) : place, code && `codice\u00a0${code}`]
  return { title: nickname ?? title, detail: detail.filter(Boolean).join(', ') }
}

export type Nicknames = ReadonlyMap<string, string>

/** Nome su una riga: quello scelto dall'utente, altrimenti "Artena, Campo Sportivo" */
export function stopLabel(stop: Stop, nicknames?: Nicknames): string {
  const nickname = nicknames?.get(stop.id)
  if (nickname) return nickname
  const { title, place } = parseStopName(stop)
  return place ? `${place}, ${title}` : title
}

/** Comune verso cui va il bus. Se ci si è già, la fermata di arrivo: a Roma "Laurentina (Metro B)" dice più di "Roma" */
export function directionName(destination: Stop, boarding: Stop): string {
  const { title, place } = parseStopName(destination)
  const from = parseStopName(boarding)
  return place && place !== (from.place ?? from.title) ? place : title
}

/** "Fermata f3583", per distinguere i lati della strada quando le corse partono da più di uno */
export function sideLabel(stop: Stop, all: { stop: Stop }[]): string | undefined {
  if (all.every((d) => d.stop.id === all[0].stop.id)) return undefined
  return `Fermata ${parseStopName(stop).code ?? stop.id}`
}

export function routeName(route?: Route): string | undefined {
  return route?.long_name?.replace(/\s*#.*$/, '')
}

interface MotorwayInfo {
  uses: boolean
  /** testo del cartello: "A24", "A1 A24" o "AUTOSTRADA" se il nome non è noto */
  sign: string
  label: string
}

/** undefined quando i dati non lo dicono */
export function motorwayInfo(trip: Trip): MotorwayInfo | undefined {
  if (!trip.motorways) return undefined
  const names = [...new Set(trip.motorways.map((m) => (m === 'A1dir' ? 'A1' : m)))]
  const roads = names.filter((m) => m !== 'A90')
  if (roads.length) {
    const known = roads.filter((m) => /^A\d+$/.test(m))
    return { uses: true, sign: known.join(' ') || 'AUTOSTRADA', label: `Fa l'autostrada ${known.join(' e ')}`.trim() }
  }
  return { uses: false, sign: '', label: names.length ? 'Niente autostrada, solo GRA' : "Non fa l'autostrada" }
}
