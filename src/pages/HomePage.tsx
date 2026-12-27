import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { IoLocate, IoLocationSharp, IoMapOutline, IoSearch, IoTimeOutline, IoWalk } from 'react-icons/io5'
import { MdOutlineAltRoute } from 'react-icons/md'
import { Link } from 'react-router-dom'
import { CardDeck } from '../components/CardDeck'
import { MotorwayBadge } from '../components/MotorwayBadge'
import { RouteBadge } from '../components/RouteBadge'
import { TripRow } from '../components/TripRow'
import { db } from '../data/db'
import { useNicknames } from '../data/favorites'
import { motorwayInfo, stopLabel, type Nicknames } from '../data/names'
import { favoriteTrips, nearbyTrips, type NextTrip } from '../data/nearby'
import { formatClock, formatDistance, formatMinutes } from '../data/time'
import { usePosition, type PositionStatus } from '../data/usePosition'

/** Ora corrente, aggiornata ogni 10 secondi e quando si torna nell'app */
function useNow(): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const update = () => setNow(Date.now())
    const timer = setInterval(update, 10_000)
    document.addEventListener('visibilitychange', update)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', update)
    }
  }, [])
  return now
}

const minutesUntil = (ms: number, now: number) => Math.max(0, Math.floor((ms - now) / 60_000))

function walkAdvice(next: NextTrip, now: number): string | undefined {
  if (next.walk === undefined || next.distance === undefined) return undefined
  if (next.distance > 1500) return `A ${formatDistance(next.distance)} da te`
  const spare = minutesUntil(next.departure - next.walk * 1000, now)
  const advice = spare < 2 ? 'parti adesso' : `parti entro ${formatMinutes(spare)}`
  return `${formatDistance(next.distance)} a piedi, ${advice}`
}

const WHERE: Record<NextTrip['relation'], string> = {
  first: '',
  same: '',
  opposite: ', alla fermata opposta',
  other: ', a un\'altra fermata vicina',
}

function NextBusCard({ next, now, nicknames }: { next: NextTrip; now: number; nicknames: Nicknames }) {
  const { trip, route, stop, origin, destination } = next
  const minutes = minutesUntil(next.departure, now)
  const motorway = motorwayInfo(trip)
  const advice = walkAdvice(next, now)
  const tomorrow = new Date(next.departure).getDate() !== new Date(now).getDate()
  const startsHere = origin?.id === stop.id && next.originTime === next.departure
  const tripUrl = `/corsa/${encodeURIComponent(route?.id ?? '')}/${encodeURIComponent(trip.id)}?da=${encodeURIComponent(stop.id)}`

  return (
    <article className="next-bus">
      <Link to={tripUrl} className="next-bus-main" aria-label={`Apri la corsa delle ${formatClock(next.departure)}`}>
        <div className="next-bus-top">
          <div>
            <p className="countdown">{minutes === 0 ? 'In partenza' : `Tra ${formatMinutes(minutes)}`}</p>
            <p className="departs">
              Parte {tomorrow && 'domani '}alle <time>{formatClock(next.departure)}</time>
            </p>
          </div>
          <RouteBadge route={route} />
        </div>

        <ol className="route-line">
          {!startsHere && origin && (
            <li>
              <time>{formatClock(next.originTime)}</time>
              <span>{stopLabel(origin, nicknames)}</span>
            </li>
          )}
          <li className="here">
            <time>{formatClock(next.departure)}</time>
            <span>
              <strong>{stopLabel(stop, nicknames)}</strong>
              <small>Sali qui{WHERE[next.relation]}{startsHere && ', capolinea di partenza'}</small>
            </span>
          </li>
          {destination && (
            <li>
              <time>{formatClock(next.destinationTime)}</time>
              <span>{stopLabel(destination, nicknames)}</span>
            </li>
          )}
        </ol>
      </Link>

      <ul className="facts">
        {advice && (
          <li>
            <IoWalk aria-hidden="true" />
            {advice}
          </li>
        )}
        {motorway && (
          <li>
            <MdOutlineAltRoute aria-hidden="true" />
            <span>{motorway.uses ? <>Fa l&apos;autostrada <MotorwayBadge trip={trip} /></> : motorway.label}</span>
          </li>
        )}
        <li>
          <span className="hash" aria-hidden="true">
            #
          </span>
          Corsa n. {trip.id}
        </li>
      </ul>

      <div className="next-bus-actions">
        <Link to={`/mappa?fermata=${encodeURIComponent(stop.id)}`}>
          <IoMapOutline aria-hidden="true" />
          Dov'è la fermata
        </Link>
        <Link to={`/fermata/${encodeURIComponent(stop.id)}`}>
          <IoTimeOutline aria-hidden="true" />
          Tutti gli orari
        </Link>
      </div>
    </article>
  )
}

const LOCATION_HELP: Partial<Record<PositionStatus, { title: string; text: string; button?: string }>> = {
  ask: {
    title: 'Quale bus passa vicino a te?',
    text: 'Con la tua posizione Bustard trova la prossima corsa e la fermata più comoda. La posizione resta sul dispositivo.',
    button: 'Usa la mia posizione',
  },
  denied: {
    title: 'Posizione disattivata',
    text: 'Per vedere le corse vicine, consenti la posizione a Bustard nelle impostazioni del browser o del telefono.',
  },
  failed: {
    title: 'Posizione non trovata',
    text: 'Controlla che la localizzazione sia attiva, poi riprova.',
    button: 'Riprova',
  },
}

const tripKey = (t: NextTrip) => `${t.trip.id}-${t.departure}`

/** Card lasciata davanti, per ritrovarla tornando in Home */
let savedCard: string | undefined

export default function HomePage({ syncing }: { syncing: boolean }) {
  const now = useNow()
  const minute = Math.floor(now / 60_000)
  const { position, status, locate } = usePosition()
  const nicknames = useNicknames()
  const hasData = useLiveQuery(async () => (await db.routes.count()) > 0)

  const trips = useLiveQuery(async () => {
    const at = Date.now()
    if (position) return { near: true, ...(await nearbyTrips(position, at)) }
    return { near: false, ...(await favoriteTrips(at)) }
  }, [position?.lat, position?.lon, minute])

  // Finché si cerca la posizione non mostriamo le preferite, che sparirebbero subito dopo
  const waiting = status === 'checking' || status === 'locating'
  const ready = trips && !waiting && trips.near === !!position
  const notGone = (t: NextTrip) => t.departure >= now - 30_000
  const cards = ready ? trips.cards.filter(notGone) : []
  const later = ready ? trips.later.filter(notGone) : []
  const next = cards.length > 0
  const [currentCard, setCurrentCard] = useState(savedCard)
  const showCard = (key: string | undefined) => {
    savedCard = key
    setCurrentCard(key)
  }
  const help = LOCATION_HELP[status]

  return (
    <section className="page">
      <div className="page-head">
        <h2>{position || !next ? 'Prossimo bus' : 'Dai tuoi preferiti'}</h2>
        {position && (
          <button type="button" className="icon-button" onClick={locate} aria-label="Aggiorna la posizione" title="Aggiorna la posizione">
            <IoLocate aria-hidden="true" />
          </button>
        )}
      </div>

      {next && (
        <CardDeck items={cards} itemKey={tripKey} current={currentCard} onChange={showCard}>
          {(t) => <NextBusCard next={t} now={now} nicknames={nicknames} />}
        </CardDeck>
      )}

      {!next && !help && (
        <div className="card notice" role="status">
          {hasData === false && !syncing ? (
            <p>Gli orari non sono ancora sul dispositivo. Collegati a internet per scaricarli.</p>
          ) : hasData === false ? (
            <p>Sto scaricando gli orari. Succede solo la prima volta, poi funzionano anche offline.</p>
          ) : !ready ? (
            <p>{status === 'locating' ? 'Cerco la tua posizione…' : 'Cerco la prossima corsa…'}</p>
          ) : (
            <>
              <h3>Nessuna corsa vicina</h3>
              <p>Nelle prossime 24 ore non parte nessun bus Cotral entro 30 km da te.</p>
              <Link to="/cerca" className="button">
                <IoSearch aria-hidden="true" />
                Cerca una corsa
              </Link>
            </>
          )}
        </div>
      )}

      {help && (
        <div className="card notice">
          <h3>
            <IoLocationSharp aria-hidden="true" />
            {help.title}
          </h3>
          <p>
            {help.text}
            {status !== 'ask' && !next && ' Oppure salva una fermata tra i preferiti: le sue partenze compariranno qui.'}
          </p>
          {help.button && (
            <button type="button" className="button" onClick={locate}>
              {help.button}
            </button>
          )}
        </div>
      )}

      {later.length > 0 && (
        <>
          <h3 className="list-title">Altre partenze</h3>
          <ul className="list">
            {later.map((t) => (
              <TripRow
                key={tripKey(t)}
                trip={t.trip}
                route={t.route}
                stopId={t.stop.id}
                time={formatClock(t.departure)}
                title={t.destination ? stopLabel(t.destination, nicknames) : 'Destinazione sconosciuta'}
                detail={`Da ${stopLabel(t.stop, nicknames)}${t.distance === undefined ? '' : `, a ${formatDistance(t.distance)}`}`}
              />
            ))}
          </ul>
        </>
      )}

      <footer className="credits">
        <p>Dati: Cotral S.p.A.</p>
        <p>
          Bustard non è un'app ufficiale. Gli orari sono quelli programmati e non tengono conto dei ritardi. Autostrade
          ricavate da ©{' '}
          <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
            OpenStreetMap
          </a>
          .
        </p>
      </footer>
    </section>
  )
}
