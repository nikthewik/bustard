import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { IoMapOutline, IoPencil, IoSearch, IoStarOutline } from 'react-icons/io5'
import { Link } from 'react-router-dom'
import { FavoriteButton } from '../components/FavoriteButton'
import { RenameDialog } from '../components/RenameDialog'
import { StopTitle } from '../components/StopTitle'
import { db } from '../data/db'
import { useNicknames } from '../data/favorites'
import { stopLabel } from '../data/names'
import type { Favorite, Stop } from '../data/types'

async function loadFavorites() {
  const favorites = await db.favorites.orderBy('created_at').reverse().toArray()
  const ids = favorites.flatMap((f) => (f.kind === 'stop' ? [f.ref] : f.kind === 'journey' ? f.ref.split('>') : []))
  const stops = (await db.stops.bulkGet(ids)).filter((s) => s !== undefined)
  return { favorites, stops: new Map(stops.map((s) => [s.id, s])) }
}

export default function FavoritesPage() {
  const data = useLiveQuery(loadFavorites)
  const nicknames = useNicknames()
  const [renaming, setRenaming] = useState<Stop>()

  if (!data) return null
  const stopFavorites = data.favorites.filter((f) => f.kind === 'stop')
  const journeys = data.favorites.filter((f) => f.kind === 'journey')

  const journeyEnds = (f: Favorite) =>
    f.ref.split('>').map((id) => {
      const stop = data.stops.get(id)
      return { id, label: stop ? stopLabel(stop, nicknames) : id }
    })

  return (
    <section className="page">
      <div className="page-head">
        <h2>Preferiti</h2>
      </div>

      {stopFavorites.length + journeys.length === 0 && (
        <div className="card notice">
          <h3>
            <IoStarOutline aria-hidden="true" />
            Salva le fermate che usi
          </h3>
          <p>Tocca la stella su una fermata o su una tratta. Alle fermate puoi dare un nome, come Casa o Lavoro.</p>
          <div className="actions">
            <Link to="/mappa" className="button">
              <IoMapOutline aria-hidden="true" />
              Apri la mappa
            </Link>
            <Link to="/cerca" className="button soft">
              <IoSearch aria-hidden="true" />
              Cerca
            </Link>
          </div>
        </div>
      )}

      {stopFavorites.length > 0 && (
        <>
          <h3 className="list-title">Fermate</h3>
          <ul className="list">
            {stopFavorites.map((f) => {
              const stop = data.stops.get(f.ref)
              return (
                <li key={f.id} className="row">
                  <Link to={`/fermata/${encodeURIComponent(f.ref)}`} className="row-link">
                    {stop ? <StopTitle stop={stop} nickname={f.nickname} showCode /> : (f.nickname ?? f.label)}
                  </Link>
                  {stop && (
                    <button
                      type="button"
                      className="icon-button"
                      aria-label={`Rinomina ${stopLabel(stop, nicknames)}`}
                      title="Rinomina"
                      onClick={() => setRenaming(stop)}
                    >
                      <IoPencil aria-hidden="true" />
                    </button>
                  )}
                  <FavoriteButton kind="stop" refId={f.ref} label={f.label} onNamed={stop && (() => setRenaming(stop))} />
                </li>
              )
            })}
          </ul>
        </>
      )}

      {journeys.length > 0 && (
        <>
          <h3 className="list-title">Tratte</h3>
          <ul className="list">
            {journeys.map((f) => {
              const [from, to] = journeyEnds(f)
              return (
                <li key={f.id} className="row">
                  <Link to={`/cerca?da=${encodeURIComponent(from.id)}&a=${encodeURIComponent(to.id)}`} className="row-link">
                    <span className="two-lines">
                      <span className="primary">{to.label}</span>
                      <span className="secondary">Da {from.label}</span>
                    </span>
                  </Link>
                  <FavoriteButton kind="journey" refId={f.ref} label={f.label} />
                </li>
              )
            })}
          </ul>
        </>
      )}
      {renaming && <RenameDialog stop={renaming} onClose={() => setRenaming(undefined)} />}
    </section>
  )
}
