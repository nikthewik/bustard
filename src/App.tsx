import { lazy, Suspense, useRef } from 'react'
import { IconContext } from 'react-icons'
import { Route, Routes } from 'react-router-dom'
import { DataStatusBar } from './components/DataStatusBar'
import { Header } from './components/Header'
import { TabBar } from './components/TabBar'
import { UpdatePrompt } from './components/UpdatePrompt'
import { useDataSync } from './hooks/useDataSync'
import { useScrollMemory } from './hooks/useScrollMemory'
import FavoritesPage from './pages/FavoritesPage'
import HomePage from './pages/HomePage'
import SearchPage from './pages/SearchPage'
import StopPage from './pages/StopPage'
import TripPage from './pages/TripPage'

// Leaflet è la dipendenza più pesante: caricata solo quando serve la mappa
const MapPage = lazy(() => import('./pages/MapPage'))

/** Le icone accompagnano sempre un testo o un'etichetta: i lettori di schermo le saltano */
const DECORATIVE_ICONS = { attr: { 'aria-hidden': true } }

export default function App() {
  const sync = useDataSync()
  const main = useRef<HTMLElement>(null)
  useScrollMemory(main)

  return (
    <IconContext.Provider value={DECORATIVE_ICONS}>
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
        {/* Come in iOS: toccando la tab già aperta si torna in cima */}
        <TabBar onReselect={() => void main.current?.scrollTo({ top: 0, behavior: 'smooth' })} />
        <UpdatePrompt />
      </div>
    </IconContext.Provider>
  )
}
