import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'
import { useLocation, useNavigationType } from 'react-router-dom'

/** Scorrimento di ogni pagina visitata, per indirizzo */
const positions = new Map<string, number>()

/** I dati arrivano da IndexedDB dopo il primo disegno: aspettiamo che la pagina sia abbastanza lunga */
const RESTORE_TIMEOUT = 2000

/**
 * Tornando indietro (o cambiando tab, con state.restore) la pagina riappare dove la si era
 * lasciata; aprendo una pagina nuova si parte dall'alto.
 */
export function useScrollMemory(ref: RefObject<HTMLElement | null>) {
  const { pathname, search, state } = useLocation()
  const type = useNavigationType()
  const path = pathname + search
  const current = useRef({ path, pathname: '', restoring: false })

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const samePage = current.current.pathname === pathname
    current.current = { path, pathname, restoring: false }
    // La pagina ha solo aggiornato i propri parametri: non si muove nulla
    if (samePage && type === 'REPLACE') {
      positions.set(path, el.scrollTop)
      return
    }

    const restore = type === 'POP' || (state as { restore?: boolean } | null)?.restore
    const target = restore ? (positions.get(path) ?? 0) : 0
    void el.scrollTo(0, target)
    if (el.scrollTop >= target - 1) return

    const nav = current.current
    nav.restoring = true
    const start = performance.now()
    let frame = 0
    const stop = () => {
      nav.restoring = false
      cancelAnimationFrame(frame)
      el.removeEventListener('wheel', stop)
      el.removeEventListener('touchstart', stop)
    }
    const step = () => {
      void el.scrollTo(0, target)
      if (el.scrollTop >= target - 1 || performance.now() - start > RESTORE_TIMEOUT) stop()
      else frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    // Se l'utente scorre, comanda lui
    el.addEventListener('wheel', stop, { passive: true })
    el.addEventListener('touchstart', stop, { passive: true })
    return stop
  }, [ref, path, pathname, state, type])

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const save = () => {
      if (!current.current.restoring) positions.set(current.current.path, el.scrollTop)
    }
    el.addEventListener('scroll', save, { passive: true })
    return () => el.removeEventListener('scroll', save)
  }, [ref])
}
