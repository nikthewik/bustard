import { useState } from 'react'
import { IoHome, IoHomeOutline, IoMap, IoMapOutline, IoSearch, IoSearchOutline, IoStar, IoStarOutline } from 'react-icons/io5'
import { NavLink, useLocation } from 'react-router-dom'
import { useFold } from '../hooks/useFold'

const TABS = [
  { to: '/', label: 'Home', icon: IoHomeOutline, activeIcon: IoHome },
  { to: '/mappa', label: 'Mappa', icon: IoMapOutline, activeIcon: IoMap },
  { to: '/cerca', label: 'Cerca', icon: IoSearchOutline, activeIcon: IoSearch },
  { to: '/preferiti', label: 'Preferiti', icon: IoStarOutline, activeIcon: IoStar },
]

/** A riposo resta solo la tab attuale, a sinistra: toccandola si aprono le altre */
export function TabBar() {
  const { pathname, search } = useLocation()
  const { ref, open, setOpen } = useFold<HTMLElement>()

  // La tab Cerca riapre l'ultima ricerca; la mappa ricorda da sola la sua posizione
  const [lastSearch, setLastSearch] = useState('')
  if (pathname === '/cerca' && search !== lastSearch) setLastSearch(search)

  // Le pagine di una fermata o di una corsa non hanno una tab: resta quella da cui si è arrivati
  const [current, setCurrent] = useState('/')
  if (pathname !== current && TABS.some((t) => t.to === pathname)) setCurrent(pathname)

  return (
    <nav ref={ref} className={`tab-bar${open ? ' open' : ''}`} aria-label="Navigazione principale">
      {TABS.map(({ to, label, icon: Icon, activeIcon: ActiveIcon }) => {
        const isCurrent = to === current
        return (
          <NavLink
            key={to}
            to={to === '/cerca' ? to + lastSearch : to}
            end={to === '/'}
            state={{ restore: true }}
            className={isCurrent ? 'current' : undefined}
            inert={!open && !isCurrent}
            aria-expanded={isCurrent ? open : undefined}
            onClick={(e) => {
              setOpen(!open)
              if (!open || pathname === to) e.preventDefault()
            }}
          >
            {isCurrent ? <ActiveIcon /> : <Icon />}
            {label}
          </NavLink>
        )
      })}
    </nav>
  )
}
