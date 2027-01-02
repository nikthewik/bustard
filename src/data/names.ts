import { metroLines, NETWORK_NAMES, ROME_PREFIX, stopNetwork } from './networks'
import type { Route, Stop, Trip } from './types'

const PARTICLES = new Set('di da de del dei della delle dello degli in la le lo il al alla sul e'.split(' '))

/** "XIII" ma non "CIVICI" */
const ROMAN_NUMBER = /^(?=.{2})C{0,3}(XC|XL|L?X{0,3})(IX|IV|V?I{0,3})$/

/** "CASTEL MADAMA" → "Castel Madama"; sigle corte come FS o (AQ) restano maiuscole */
function titleCase(text: string): string {
  return text.replace(/\p{L}+/gu, (word, at: number) => {
    if (word !== word.toUpperCase() || ROMAN_NUMBER.test(word)) return word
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
  /** "ATAC" oppure le linee della metro */
  network?: string
  code?: string
}

/** "(Metro B)" non si spezza su due righe */
const keepTogether = (text: string) => text.replace(/\([^)]{1,14}\)/g, (part) => part.replaceAll(' ', '\u00a0'))

const ABBREVIATIONS: Record<string, string> = {
  'P.ZA': 'PIAZZA', PZA: 'PIAZZA', 'P.LE': 'PIAZZALE', PLE: 'PIAZZALE', 'V.LE': 'VIALE', 'V.LO': 'VICOLO', VLO: 'VICOLO',
  'L.GO': 'LARGO', LGO: 'LARGO', 'C.SO': 'CORSO', 'C.NE': 'CIRCONVALLAZIONE', 'STAZ.NE': 'STAZIONE', 'STAZ.': 'STAZIONE',
  LGT: 'LUNGOTEVERE', LM: 'LUNGOMARE', 'M.LLO': 'MARESCIALLO', 'F.LLI': 'FRATELLI', 'CIV.': 'CIVICO', CIV: 'CIVICO',
  'MIN.': 'MINISTERO',
}

/** Sigle tra parentesi: i collegamenti che si trovano alla fermata */
const LINKS: Record<string, string> = { RL: 'Metromare', RV: 'Roma-Viterbo', H: 'ospedale', FL: 'treni', FS: 'treni' }

function linksLabel(codes: string): string {
  const parts = codes.split('-').map((c) => c.trim())
  const lines = parts.flatMap((c) => (/^M[ABC]1?$/.test(c) ? [c.slice(1)] : []))
  const others = parts.filter((c) => !/^M[ABC]1?$/.test(c)).map((c) => LINKS[c] ?? c)
  return [...(lines.length ? [`Metro ${lines.join(' e ')}`] : []), ...others].join(', ')
}

const ACCENTS: Record<string, string> = { A: 'À', E: 'È', I: 'Ì', O: 'Ò', U: 'Ù' }

const cityNames = new Map<string, string>()

/** I nomi ATAC sono come "P.ZA VENEZIA" o "CINECITTA' (MA)" */
export function cityName(raw: string): string {
  let name = cityNames.get(raw)
  if (name === undefined) {
    name = titleCase(
      raw
        .replace(/\s*\([^)]*\)/g, '')
        .replace(/[A-Z.]+/g, (word) => ABBREVIATIONS[word] ?? word)
        .replace(/([A-Z]{3})([AEIOU])'(?=$|[\s/])/g, (_, start: string, vowel: string) => start + ACCENTS[vowel]),
    )
    const links = /\(([^)]*)\)/.exec(raw)
    if (links) name += ` (${linksLabel(links[1])})`
    cityNames.set(raw, name)
  }
  return name
}

/** I nomi Cotral sono come "ARTENA | Campo Sportivo # 1021" */
function parseStopName(stop: Stop): StopName {
  if (stop.metro) return { title: stop.name, network: `Metro ${metroLines(stop.metro).join(', ')}` }
  if (stopNetwork(stop) === 'atac') return { title: keepTogether(cityName(stop.name)), network: NETWORK_NAMES.atac, code: stop.code ?? undefined }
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
  const { title, place, network, code } = parseStopName(stop)
  const detail = [nickname ? stopLabel(stop) : place, network, code && `codice\u00a0${code}`]
  return { title: nickname ?? title, detail: detail.filter(Boolean).join(', ') }
}

export type Nicknames = ReadonlyMap<string, string>

/** Nome su una riga: quello scelto dall'utente, altrimenti "Artena, Campo Sportivo" o "Metro Termini" */
export function stopLabel(stop: Stop, nicknames?: Nicknames): string {
  const nickname = nicknames?.get(stop.id)
  if (nickname) return nickname
  if (stop.metro) return `Metro ${stop.name}`
  const { title, place } = parseStopName(stop)
  return place ? `${place}, ${title}` : title
}

/** Come stopLabel, ma senza "Metro" davanti: per quando si sa già che è una stazione */
export function stationLabel(stop: Stop, nicknames?: Nicknames): string {
  return stop.metro ? (nicknames?.get(stop.id) ?? stop.name) : stopLabel(stop, nicknames)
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

/** Destinazione di una corsa. Cotral e la metro non la indicano: vale il capolinea */
export function headsignOf(trip: Trip, last?: Stop): string {
  if (trip.headsign) return trip.service.startsWith(ROME_PREFIX) ? cityName(trip.headsign) : trip.headsign
  return last ? stationLabel(last) : ''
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
