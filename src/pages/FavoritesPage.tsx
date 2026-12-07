import { useLiveQuery } from 'dexie-react-hooks'
import { Link } from 'react-router-dom'
import { db } from '../data/db'
import type { Favorite } from '../data/types'

function linkFor(f: Favorite) {
  switch (f.kind) {
    case 'stop':
      return `/fermata/${encodeURIComponent(f.ref)}`
    case 'journey': {
      const [da, a] = f.ref.split('>')
      return `/cerca?da=${encodeURIComponent(da)}&a=${encodeURIComponent(a)}`
    }
    case 'route':
      return `/cerca`
  }
}

const SECTIONS: { kind: Favorite['kind']; title: string }[] = [
  { kind: 'stop', title: 'Fermate' },
  { kind: 'journey', title: 'Tratte' },
]

export default function FavoritesPage() {
  const favorites = useLiveQuery(() => db.favorites.orderBy('created_at').reverse().toArray())

  if (!favorites) return null
  if (favorites.length === 0) {
    return (
      <section className="page">
        <h2>Preferiti</h2>
        <p className="empty">
          Non hai ancora preferiti. Tocca ☆ su una fermata nella mappa o su una tratta nella ricerca per salvarla qui.
        </p>
      </section>
    )
  }

  return (
    <section className="page">
      <h2>Preferiti</h2>
      {SECTIONS.map(({ kind, title }) => {
        const items = favorites.filter((f) => f.kind === kind)
        if (items.length === 0) return null
        return (
          <div key={kind}>
            <h3>{title}</h3>
            <ul className="list">
              {items.map((f) => (
                <li key={f.id} className="list-row">
                  <Link to={linkFor(f)} className="grow">
                    {f.label}
                  </Link>
                  <button
                    type="button"
                    className="fav-button active"
                    aria-label={`Rimuovi ${f.label} dai preferiti`}
                    onClick={() => void db.favorites.delete(f.id)}
                  >
                    ★
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )
      })}
    </section>
  )
}
