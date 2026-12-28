import { useState } from 'react'
import { IoHome, IoHomeOutline, IoMap, IoMapOutline, IoSearch, IoSearchOutline, IoStar, IoStarOutline } from 'react-icons/io5'
import { NavLink, useLocation } from 'react-router-dom'

const TABS = [
  { to: '/', label: 'Home', icon: IoHomeOutline, activeIcon: IoHome },
  { to: '/mappa', label: 'Mappa', icon: IoMapOutline, activeIcon: IoMap },
  { to: '/cerca', label: 'Cerca', icon: IoSearchOutline, activeIcon: IoSearch },
  { to: '/preferiti', label: 'Preferiti', icon: IoStarOutline, activeIcon: IoStar },
]

/** `onReselect`: è stata toccata la tab già aperta */
export function TabBar({ onReselect }: { onReselect: () => void }) {
  const { pathname, search } = useLocation()

  // La tab Cerca riapre l'ultima ricerca; la mappa ricorda da sola la sua posizione
  const [lastSearch, setLastSearch] = useState('')
  if (pathname === '/cerca' && search !== lastSearch) setLastSearch(search)

  return (
    <nav className="tab-bar" aria-label="Navigazione principale">
      {TABS.map(({ to, label, icon: Icon, activeIcon: ActiveIcon }) => (
        <NavLink
          key={to}
          to={to === '/cerca' ? to + lastSearch : to}
          end={to === '/'}
          state={{ restore: true }}
          onClick={(e) => {
            if (pathname !== to) return
            e.preventDefault()
            onReselect()
          }}
        >
          {({ isActive }) => (
            <>
              {isActive ? <ActiveIcon /> : <Icon />}
              {label}
            </>
          )}
        </NavLink>
      ))}
    </nav>
  )
}
