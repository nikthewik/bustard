import { lazy, Suspense } from 'react'
import { NavLink, Route, Routes } from 'react-router-dom'
import { DataStatusBar } from './components/DataStatusBar'
import { UpdatePrompt } from './components/UpdatePrompt'
import { useDataSync } from './data/useDataSync'
import FavoritesPage from './pages/FavoritesPage'
import SearchPage from './pages/SearchPage'
import StopPage from './pages/StopPage'
import TripPage from './pages/TripPage'

// Leaflet è la dipendenza più pesante: caricata solo quando serve la mappa
const MapPage = lazy(() => import('./pages/MapPage'))

export default function App() {
  const sync = useDataSync()

  return (
    <div className="app">
      <header className="app-header">
        <h1>Bustard</h1>
        <span className="subtitle">Orari bus Cotral</span>
      </header>
      <DataStatusBar sync={sync} />
      <main className="app-main">
        <Routes>
          <Route
            path="/"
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
        <NavLink to="/" end>
          <span aria-hidden="true">🗺️</span>Mappa
        </NavLink>
        <NavLink to="/cerca">
          <span aria-hidden="true">🔎</span>Cerca
        </NavLink>
        <NavLink to="/preferiti">
          <span aria-hidden="true">★</span>Preferiti
        </NavLink>
      </nav>
      <UpdatePrompt />
    </div>
  )
}
