import { useLiveQuery } from 'dexie-react-hooks'
import { useState, type ReactNode } from 'react'
import { IoLocate, IoLocationSharp, IoSearch } from 'react-icons/io5'
import { Link } from 'react-router-dom'
import { CardDeck } from '../components/CardDeck'
import { IconButton } from '../components/IconButton'
import { JourneyCard } from '../components/JourneyCard'
import { ListSection } from '../components/ListSection'
import { NetworkFilter } from '../components/NetworkFilter'
import { NextBusCard } from '../components/NextBusCard'
import { Ghost, NextBusPlaceholder } from '../components/NextBusPlaceholder'
import { Notice } from '../components/Notice'
import { PageHead } from '../components/PageHead'
import { TripRow } from '../components/TripRow'
import { db } from '../data/db'
import { useNicknames } from '../data/favorites'
import { directionName, stopLabel } from '../data/names'
import { NETWORK_NAMES, type Network } from '../data/networks'
import { favoriteTrips, nearbyTrips, type NextTrip } from '../data/nearby'
import { savedConnections, type SavedConnection } from '../data/savedConnections'
import { formatClock, formatDistance } from '../data/time'
import { useNetworkFilter } from '../hooks/useNetworkFilter'
import { useNow } from '../hooks/useNow'
import { hasConsent, locate, usePosition, type PositionStatus } from '../hooks/usePosition'

const LOCATION_HELP: Partial<Record<PositionStatus, { title: string; text: string; button?: string }>> = {
  ask: {
    title: 'Quale mezzo passa vicino a te?',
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

const Direction = ({ label, children }: { label: string; children: ReactNode }) => (
  <span className="direction">
    <small>{label}</small> {children}
  </span>
)

const tripKey = (t: NextTrip) => `${t.trip.id}-${t.departure}`

/** Una corsa sola, o un percorso con più mezzi per una tratta salvata */
type Card = NextTrip | SavedConnection
const isConnection = (card: Card): card is SavedConnection => 'connection' in card
const cardKey = (card: Card) => (isConnection(card) ? `${card.ref}@${card.connection.id}` : tripKey(card))
const MAX_CARDS = 5

/** Card lasciata davanti, per ritrovarla tornando in Home */
let savedCard: string | undefined

interface HomeTrips extends Awaited<ReturnType<typeof nearbyTrips>> {
  /** Cercate intorno all'utente, non tra i preferiti */
  near: boolean
  network?: Network
  at: number
}

/** Ultime corse trovate: tornando in Home entro un minuto si rivedono subito, mentre si aggiornano */
let savedTrips: HomeTrips | undefined
let lastConnections: { key: string; at: number; found: SavedConnection[] } | undefined
const SAVED_FOR = 60_000

export default function HomePage({ syncing }: { syncing: boolean }) {
  const now = useNow()
  const minute = Math.floor(now / 60_000)
  const { position, status } = usePosition()
  const nicknames = useNicknames()
  const { network, available, choose } = useNetworkFilter()
  const hasData = useLiveQuery(async () => (await db.routes.count()) > 0)

  const trips = useLiveQuery(async () => {
    const at = Date.now()
    const found = position ? await nearbyTrips(position, at, network) : await favoriteTrips(at, network)
    savedTrips = { ...found, near: !!position, network, at }
    return savedTrips
  }, [position?.lat, position?.lon, minute, network], savedTrips && savedTrips.network === network && now - savedTrips.at < SAVED_FOR ? savedTrips : undefined)

  // A parte, perché ci mettono di più: le altre card non devono aspettarli, e basta rifarli ogni cinque minuti
  const slot = Math.floor(minute / 5)
  const connectionsKey = [position?.lat, position?.lon, network].join()
  const connections = useLiveQuery(async () => {
    const at = Date.now()
    lastConnections = { key: connectionsKey, at, found: await savedConnections(at, position, network) }
    return lastConnections
  }, [connectionsKey, slot], lastConnections && now - lastConnections.at < SAVED_FOR ? lastConnections : undefined)

  // Finché si cerca la posizione non mostriamo le preferite, che sparirebbero subito dopo
  const waiting = status === 'checking' || status === 'locating'
  const ready = trips && !waiting && trips.near === !!position
  const notGone = (t: { departure: number }) => t.departure >= now - 30_000
  const direct = ready ? trips.cards.filter(notGone) : []
  const withChanges = ready && connections?.key === connectionsKey ? connections.found.filter(notGone) : []
  // Dopo la prima, che resta davanti anche quando questi arrivano
  const all: Card[] = [...direct.slice(0, 1), ...withChanges, ...direct.slice(1)]
  const cards = all.slice(0, MAX_CARDS)
  const extra = all.slice(MAX_CARDS).flatMap((card) => (isConnection(card) ? [] : card))
  const later = ready ? [...extra, ...trips.later.filter(notGone)].slice(0, MAX_CARDS) : []
  const next = cards.length > 0
  const [currentCard, setCurrentCard] = useState(savedCard)
  const showCard = (key: string | undefined) => {
    savedCard = key
    setCurrentCard(key)
  }
  // Come in CardDeck: se la card scelta non c'è più, davanti torna la prima
  const front = cards.find((c) => cardKey(c) === currentCard) ?? cards[0]
  // La prima card viene dalla posizione anche quando parte da una fermata preferita
  const fromFavorites =
    !position || (front && (isConnection(front) || (front.favorite && (front !== cards[0] || !!front.alight))))
  const destination = front && (isConnection(front) ? front.to : front.destination)
  const help = LOCATION_HELP[status]
  // Senza un consenso già dato, dopo il controllo del permesso arriva la richiesta: le card non servono
  const undecided = status === 'checking' && !hasConsent()
  const placeholder = !ready && !help && !undecided && hasData !== false
  const progress = position ? 'Cerco la prossima corsa…' : 'Cerco la tua posizione…'

  return (
    <section className="page">
      <PageHead
        title={
          front && destination ? (
            <Direction label={`${fromFavorites ? 'Dai tuoi preferiti' : 'Dalla tua posizione'}, direzione:`}>
              {directionName(destination, isConnection(front) ? front.from : front.stop)}
            </Direction>
          ) : placeholder ? (
            <Direction label={progress}>
              <Ghost>Destinazione</Ghost>
            </Direction>
          ) : (
            'Prossima partenza'
          )
        }
      >
        {(position || placeholder) && <IconButton icon={IoLocate} label="Aggiorna la posizione" disabled={!position} onClick={() => void locate()} />}
      </PageHead>

      {available && <NetworkFilter value={network} onChange={choose} />}

      <p className="visually-hidden" role="status">
        {placeholder && progress}
      </p>

      {placeholder && <NextBusPlaceholder />}

      {next && (
        <CardDeck items={cards} itemKey={cardKey} current={currentCard} onChange={showCard}>
          {(card) =>
            isConnection(card) ? (
              <JourneyCard journey={card} now={now} nicknames={nicknames} />
            ) : (
              <NextBusCard next={card} now={now} nicknames={nicknames} />
            )
          }
        </CardDeck>
      )}

      {!next && !help && (ready || hasData === false) && (
        <Notice live title={hasData !== false ? 'Nessuna corsa vicina' : undefined}>
          {hasData === false ? (
            <p>
              {syncing
                ? 'Sto scaricando gli orari. Succede solo la prima volta, poi funzionano anche offline.'
                : 'Gli orari non sono ancora sul dispositivo. Collegati a internet per scaricarli.'}
            </p>
          ) : (
            <>
              <p>Nelle prossime 24 ore non parte niente {network && `di ${NETWORK_NAMES[network]} `}entro 30 km da te.</p>
              <Link to="/cerca" className="button">
                <IoSearch />
                Cerca una corsa
              </Link>
            </>
          )}
        </Notice>
      )}

      {help && (
        <Notice icon={IoLocationSharp} title={help.title}>
          <p>
            {help.text}
            {status !== 'ask' && !next && ' Oppure salva una fermata o una corsa tra i preferiti: le prossime partenze compariranno qui.'}
          </p>
          {help.button && (
            <button type="button" className="button" onClick={() => void locate()}>
              {help.button}
            </button>
          )}
        </Notice>
      )}

      {later.length > 0 && (
        <ListSection title="Altre partenze">
          {later.map((t) => (
            <TripRow
              key={tripKey(t)}
              trip={t.trip}
              route={t.route}
              stopId={t.stop.id}
              alightId={t.alight?.id}
              time={formatClock(t.departure)}
              title={t.destination ? stopLabel(t.destination, nicknames) : 'Destinazione sconosciuta'}
              detail={`Da ${stopLabel(t.stop, nicknames)}${t.distance === undefined ? '' : `, a ${formatDistance(t.distance)}`}`}
            />
          ))}
        </ListSection>
      )}

      <footer className="credits">
        <p>
          Dati: Cotral S.p.A.
          {available && (
            <>
              {' '}
              e{' '}
              <a href="https://romamobilita.it/sistemi-e-tecnologie/open-data/" target="_blank" rel="noreferrer">
                Roma Servizi per la Mobilità
              </a>{' '}
              (
              <a href="https://creativecommons.org/licenses/by-sa/4.0/deed.it" target="_blank" rel="noreferrer">
                CC BY-SA
              </a>
              , dati convertiti)
            </>
          )}
        </p>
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
