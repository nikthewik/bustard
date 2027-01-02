import { useState } from 'react'
import { Link } from 'react-router-dom'
import { metroLines } from '../data/networks'
import type { Departure } from '../data/queries'
import { formatTime } from '../data/time'
import { tripUrl } from '../links'
import { MetroSign } from './MetroSign'

const FIRST_TIMES = 8

/** Un riquadro per direzione con gli orari dei treni: in metro si sceglie il binario, non la corsa */
export function MetroBoard({ departures }: { departures: Departure[] }) {
  const directions = new Map<string, Departure[]>()
  for (const d of departures) {
    const same = directions.get(d.headsign)
    if (same) same.push(d)
    else directions.set(d.headsign, [d])
  }
  const line = (list: Departure[]) => list.map((d) => d.route?.short_name ?? '').sort()[0]
  return [...directions]
    .sort((a, b) => line(a[1]).localeCompare(line(b[1])) || a[0].localeCompare(b[0]))
    .map(([headsign, list]) => <Direction key={headsign} headsign={headsign} departures={list} />)
}

function Direction({ headsign, departures }: { headsign: string; departures: Departure[] }) {
  const [all, setAll] = useState(false)
  const lines = [...new Set(departures.flatMap((d) => d.route?.short_name ?? []))].sort()
  const shown = all ? departures : departures.slice(0, FIRST_TIMES)
  return (
    <section className="card metro-direction">
      <h4>
        <MetroSign lines={metroLines(lines)} />
        Verso {headsign}
      </h4>
      <ul>
        {shown.map((d) => (
          <li key={`${d.trip.id}-${d.departure}`}>
            <Link to={tripUrl(d.route?.id ?? '', d.trip.id, d.stop.id)}>{formatTime(d.departure)}</Link>
          </li>
        ))}
      </ul>
      {departures.length > FIRST_TIMES && (
        <button type="button" className="button soft" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? 'Mostra meno orari' : `Tutti gli orari (${departures.length})`}
        </button>
      )}
    </section>
  )
}
