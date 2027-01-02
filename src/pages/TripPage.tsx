import { useLiveQuery } from 'dexie-react-hooks'
import { Fragment, type ReactNode } from 'react'
import type { IconType } from 'react-icons'
import { IoBusOutline, IoChevronDown, IoChevronUp, IoPersonOutline, IoSubwayOutline, IoTimeOutline } from 'react-icons/io5'
import { MdOutlineAltRoute, MdTag, MdTram } from 'react-icons/md'
import { Link, useParams } from 'react-router-dom'
import { EstimateNote } from '../components/EstimateNote'
import { MapLink } from '../components/MapLink'
import { MotorwayBadge } from '../components/MotorwayBadge'
import { PageHead } from '../components/PageHead'
import { RouteBadge } from '../components/RouteBadge'
import { useEstimates } from '../data/estimates'
import { useNicknames } from '../data/favorites'
import { hasPosition } from '../data/geo'
import { headsignOf, motorwayInfo, routeName, stationLabel } from '../data/names'
import { isTram, routeClass, routeNetwork } from '../data/networks'
import { tripStops } from '../data/queries'
import { formatDuration, formatTime } from '../data/time'
import { useUrlParams } from '../hooks/useUrlParams'
import { stopUrl } from '../links'

/** Quante fermate restano visibili subito prima della salita e subito dopo la discesa */
const SHOWN_AROUND = 1

/** Fermate raggruppate in una riga; param ricorda nell'indirizzo se sono aperte */
interface SkippedStops {
  param: 'prima' | 'dopo'
  from: number
  to: number
}

/** Il viaggio di chi legge si concentra tra salita e discesa: il resto si raggruppa, tranne i capolinea */
function skippedStops(boarding: number, alighting: number, last: number): SkippedStops[] {
  const groups: SkippedStops[] = []
  if (boarding >= 0) groups.push({ param: 'prima', from: 1, to: boarding - SHOWN_AROUND - 1 })
  if (alighting >= 0) groups.push({ param: 'dopo', from: alighting + SHOWN_AROUND + 1, to: last - 1 })
  // Una sola non si nasconde: la riga occuperebbe lo stesso spazio
  return groups.filter((g) => g.to > g.from)
}

/** Riga del riepilogo */
const Detail = ({ icon: Icon, label, children }: { icon: IconType; label: string; children: ReactNode }) => (
  <div>
    <dt>
      <Icon /> {label}
    </dt>
    <dd>{children}</dd>
  </div>
)

export default function TripPage() {
  const { routeId = '', tripId = '' } = useParams()
  const [params, setParams] = useUrlParams()
  const boarding = params.get('da')
  const alighting = params.get('a')
  const nicknames = useNicknames()
  const isEstimated = useEstimates()
  const data = useLiveQuery(() => tripStops(routeId, tripId), [routeId, tripId])

  if (!data) return <p className="empty">Caricamento…</p>
  const { trip, route, stops } = data
  if (!trip) return <p className="empty">Corsa non trovata.</p>

  const first = stops[0]
  const last = stops[stops.length - 1]
  const firstBoarding = stops.findIndex((s) => s.stop_id === boarding)
  const alightIndex = firstBoarding < 0 ? -1 : stops.findIndex((s, i) => i > firstBoarding && s.stop_id === alighting)
  // Se la corsa ripassa dalla stessa fermata si sale all'ultima prima di scendere, come nella ricerca
  const boardingIndex =
    alightIndex < 0 ? firstBoarding : stops.findLastIndex((s, i) => i < alightIndex && s.stop_id === boarding)
  const stopClass = (i: number) => {
    if (i === boardingIndex) return 'here'
    if (i === alightIndex) return 'alight'
    if (i < boardingIndex) return 'before'
    return alightIndex >= 0 && i > alightIndex ? 'after' : undefined
  }
  const stopHint = (i: number) => (i === boardingIndex ? 'Sali qui' : i === alightIndex ? 'Scendi qui' : undefined)
  const motorway = motorwayInfo(trip)
  const skipped = skippedStops(boardingIndex, alightIndex, stops.length - 1)
  const isOpen = (group: SkippedStops) => params.get(group.param) === '1'
  const travelTime = alightIndex < 0 ? undefined : stops[alightIndex].arrival - stops[boardingIndex].departure

  return (
    <section className="page">
      <PageHead
        title={headsignOf(trip, last.stop) || routeName(route)}
        subtitle={`Da ${first.stop ? stationLabel(first.stop) : first.stop_id}`}
      >
        <RouteBadge route={route} />
      </PageHead>

      <dl className="card details">
        {travelTime !== undefined && (
          <Detail icon={IoPersonOutline} label="Durata viaggio">
            {formatDuration(travelTime)}
          </Detail>
        )}
        <Detail icon={route && routeNetwork(route) === 'metro' ? IoSubwayOutline : route && isTram(route) ? MdTram : IoBusOutline} label="Durata corsa">
          {formatDuration(last.arrival - first.departure)}
        </Detail>
        <Detail icon={IoTimeOutline} label="Orario corsa">
          {formatTime(first.departure)} – {formatTime(last.arrival)}
        </Detail>
        {motorway && (
          <Detail icon={MdOutlineAltRoute} label="Autostrada">
            {motorway.uses ? <MotorwayBadge trip={trip} /> : motorway.label}
          </Detail>
        )}
        {/* Quelle di Roma non hanno un numero da mostrare */}
        {route && routeNetwork(route) === 'cotral' && (
          <Detail icon={MdTag} label="Numero corsa">
            {trip.id}
          </Detail>
        )}
      </dl>

      {isEstimated(route) && <EstimateNote />}

      <h3 className="list-title">{stops.length} fermate</h3>
      <ol className={`card timeline ${routeClass(route)}`}>
        {stops.map((s, i) => {
          const group = skipped.find((g) => i >= g.from && i <= g.to)
          const open = group && isOpen(group)
          if (group && !open && i > group.from) return null
          return (
            <Fragment key={`${s.stop_id}-${i}`}>
              {group && i === group.from && (
                <li className={`${stopClass(i)} skipped`}>
                  <button type="button" aria-expanded={open} onClick={() => setParams({ [group.param]: open ? undefined : '1' })}>
                    {open ? 'Mostra meno' : `Altre ${group.to - group.from + 1} fermate`}
                    {open ? <IoChevronUp /> : <IoChevronDown />}
                  </button>
                </li>
              )}
              {(!group || open) && (
                <li className={stopClass(i)}>
                  <time className="time">{formatTime(i === 0 ? s.departure : s.arrival)}</time>
                  <Link to={stopUrl(s.stop_id)}>
                    {s.stop ? stationLabel(s.stop, nicknames) : s.stop_id}
                    {stopHint(i) && <small>{stopHint(i)}</small>}
                  </Link>
                  {stopHint(i) && s.stop && hasPosition(s.stop) && (
                    <MapLink
                      stopId={s.stop_id}
                      label={`Mostra sulla mappa dove ${i === boardingIndex ? 'salire' : 'scendere'}`}
                      title={i === boardingIndex ? 'Dove salire' : 'Dove scendere'}
                    />
                  )}
                </li>
              )}
            </Fragment>
          )
        })}
      </ol>
    </section>
  )
}
