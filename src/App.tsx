import { lazy, Suspense, useRef, useState } from 'react'
import { IoChevronBack, IoHome, IoHomeOutline, IoMap, IoMapOutline, IoSearch, IoSearchOutline, IoStar, IoStarOutline } from 'react-icons/io5'
import { NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { DataStatusBar } from './components/DataStatusBar'
import { UpdatePrompt } from './components/UpdatePrompt'
import { useDataSync } from './data/useDataSync'
import FavoritesPage from './pages/FavoritesPage'
import HomePage from './pages/HomePage'
import SearchPage from './pages/SearchPage'
import StopPage from './pages/StopPage'
import TripPage from './pages/TripPage'
import { useScrollMemory } from './useScrollMemory'

// Leaflet è la dipendenza più pesante: caricata solo quando serve la mappa
const MapPage = lazy(() => import('./pages/MapPage'))

const TABS = [
  { to: '/', label: 'Home', icon: IoHomeOutline, activeIcon: IoHome },
  { to: '/mappa', label: 'Mappa', icon: IoMapOutline, activeIcon: IoMap },
  { to: '/cerca', label: 'Cerca', icon: IoSearchOutline, activeIcon: IoSearch },
  { to: '/preferiti', label: 'Preferiti', icon: IoStarOutline, activeIcon: IoStar },
]

function Header() {
  const { pathname, key } = useLocation()
  const navigate = useNavigate()
  const isDetail = /^\/(fermata|corsa)\//.test(pathname)
  return (
    <header className="app-header">
      {isDetail ? (
        // key è "default" se l'app è stata aperta direttamente su questa pagina
        <button type="button" className="back" onClick={() => (key === 'default' ? navigate('/') : navigate(-1))}>
          <IoChevronBack aria-hidden="true" />
          Indietro
        </button>
      ) : (
        <div className="app-title">
          <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" width="30" height="30" />
          <h1>Bustard</h1>
        </div>
      )}
    </header>
  )
}

export default function App() {
  const sync = useDataSync()
  const { pathname, search } = useLocation()
  const main = useRef<HTMLElement>(null)

  useScrollMemory(main)

  // La tab Cerca riapre l'ultima ricerca; la mappa ricorda da sola la sua posizione
  const [lastSearch, setLastSearch] = useState('')
  if (pathname === '/cerca' && search !== lastSearch) setLastSearch(search)

  return (
    <div className="app">
      <main className="app-main" ref={main}>
        <Header />
        <DataStatusBar sync={sync} />
        <Routes>
          <Route path="/" element={<HomePage syncing={sync.status === 'syncing' || sync.status === 'idle'} />} />
          <Route
            path="/mappa"
            element={
              <Suspense fallback={<p className="empty">Caricamento mappa…</p>}>
                <MapPage />
              </Suspense>
            }
          />
          <Route path="/cerca" element={<SearchPage />} />
          <Route path="/preferiti" element={<FavoritesPage />} />
          <Route path="/fermata/:stopId" element={<StopPage />} />
          <Route path="/corsa/:routeId/:tripId" element={<TripPage />} />
          <Route path="*" element={<p className="empty">Pagina non trovata.</p>} />
        </Routes>
      </main>
      <nav className="tab-bar" aria-label="Navigazione principale">
        {TABS.map(({ to, label, icon: Icon, activeIcon: ActiveIcon }) => (
          <NavLink
            key={to}
            to={to === '/cerca' ? to + lastSearch : to}
            end={to === '/'}
            state={{ restore: true }}
            onClick={(e) => {
              // Come in iOS: toccando la tab già aperta si torna in cima
              if (pathname !== to) return
              e.preventDefault()
              void main.current?.scrollTo({ top: 0, behavior: 'smooth' })
            }}
          >
            {({ isActive }) => (
              <>
                {isActive ? <ActiveIcon aria-hidden="true" /> : <Icon aria-hidden="true" />}
                {label}
              </>
            )}
          </NavLink>
        ))}
      </nav>
      <UpdatePrompt />
    </div>
  )
}
