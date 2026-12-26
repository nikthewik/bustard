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

export interface StopName {
  /** la parte che distingue la fermata, es. "Campo Sportivo" */
  title: string
  /** il comune, quando è separato dal resto */
  place?: string
  code?: string
}

/** I nomi Cotral sono come "ARTENA | Campo Sportivo # 1021" */
export function parseStopName(stop: Pick<Stop, 'name' | 'code'>): StopName {
  const match = /^(.*?)\s*#\s*(\S+)\s*$/.exec(stop.name)
  const [place, ...rest] = (match?.[1] ?? stop.name).split('|').map((s) => s.trim())
  const detail = rest.join(' ')
  return {
    title: detail ? detail[0].toUpperCase() + detail.slice(1) : titleCase(place),
    place: detail ? titleCase(place) : undefined,
    code: stop.code ?? match?.[2],
  }
}

export type Nicknames = ReadonlyMap<string, string>

/** Nome su una riga: quello scelto dall'utente, altrimenti "Artena, Campo Sportivo" */
export function stopLabel(stop: Stop, nicknames?: Nicknames): string {
  const nickname = nicknames?.get(stop.id)
  if (nickname) return nickname
  const { title, place } = parseStopName(stop)
  return place ? `${place}, ${title}` : title
}

export function routeName(route?: Route): string | undefined {
  return route?.long_name?.replace(/\s*#.*$/, '')
}

export interface MotorwayInfo {
  uses: boolean
  label: string
}

/** undefined quando i dati non lo dicono */
export function motorwayInfo(trip: Trip): MotorwayInfo | undefined {
  if (!trip.motorways) return undefined
  const names = [...new Set(trip.motorways.map((m) => (m === 'A1dir' ? 'A1' : m)))]
  const roads = names.filter((m) => m !== 'A90')
  if (roads.length) return { uses: true, label: `Fa l'autostrada ${roads.join(' e ')}` }
  return { uses: false, label: names.length ? 'Niente autostrada, solo GRA' : "Non fa l'autostrada" }
}
