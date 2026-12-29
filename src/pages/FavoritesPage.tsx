import { useState } from 'react'
import { IoMapOutline, IoPencil, IoSearch, IoStarOutline } from 'react-icons/io5'
import { Link } from 'react-router-dom'
import { FavoriteButton } from '../components/FavoriteButton'
import { FavoritesBackup } from '../components/FavoritesBackup'
import { IconButton } from '../components/IconButton'
import { ListSection } from '../components/ListSection'
import { Notice } from '../components/Notice'
import { PageHead } from '../components/PageHead'
import { RenameDialog } from '../components/RenameDialog'
import { StopFavoriteButton } from '../components/StopFavoriteButton'
import { StopTitle } from '../components/StopTitle'
import { TwoLines } from '../components/TwoLines'
import { useFavorites, useNicknames } from '../data/favorites'
import { journeyEnds } from '../data/journeyId'
import { stopLabel } from '../data/names'
import type { Stop } from '../data/types'
import { searchUrl, stopUrl } from '../links'

export default function FavoritesPage() {
  const data = useFavorites()
  const nicknames = useNicknames()
  const [renaming, setRenaming] = useState<Stop>()

  if (!data) return null
  const { favorites, journeys, stops } = data
  const labelOf = (id: string) => {
    const stop = stops.get(id)
    return stop ? stopLabel(stop, nicknames) : id
  }

  return (
    <section className="page">
      <PageHead title="Preferiti" />

      {favorites.length + journeys.length === 0 && (
        <Notice icon={IoStarOutline} title="Salva le fermate che usi">
          <p>Tocca la stella su una fermata o su una corsa trovata in Cerca. Alle fermate puoi dare un nome, come Casa o Lavoro.</p>
          <div className="actions">
            <Link to="/mappa" className="button">
              <IoMapOutline />
              Apri la mappa
            </Link>
            <Link to="/cerca" className="button soft">
              <IoSearch />
              Cerca
            </Link>
          </div>
        </Notice>
      )}

      {favorites.length > 0 && (
        <ListSection title="Fermate">
          {favorites.map((f) => {
            const stop = stops.get(f.ref)
            return (
              <li key={f.id} className="row">
                <Link to={stopUrl(f.ref)} className="row-link">
                  {stop ? <StopTitle stop={stop} nickname={f.nickname} /> : (f.nickname ?? f.label)}
                </Link>
                {stop ? (
                  <>
                    <IconButton icon={IoPencil} label={`Rinomina ${labelOf(f.ref)}`} title="Rinomina" onClick={() => setRenaming(stop)} />
                    <StopFavoriteButton stop={stop} onRename={setRenaming} />
                  </>
                ) : (
                  <FavoriteButton kind="stop" refId={f.ref} label={f.label} />
                )}
              </li>
            )
          })}
        </ListSection>
      )}

      {journeys.length > 0 && (
        <ListSection title="Corse">
          {journeys.map((f) => {
            const [from, to] = journeyEnds(f.ref)
            return (
              <li key={f.id} className="row">
                <Link to={searchUrl(from, to)} className="row-link">
                  <TwoLines primary={labelOf(to)} secondary={`Da ${labelOf(from)}`} />
                </Link>
                <FavoriteButton kind="journey" refId={f.ref} label={f.label} />
              </li>
            )
          })}
        </ListSection>
      )}

      <FavoritesBackup favorites={[...favorites, ...journeys]} />
      {renaming && <RenameDialog stop={renaming} onClose={() => setRenaming(undefined)} />}
    </section>
  )
}
