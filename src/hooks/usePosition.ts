import { useEffect, useSyncExternalStore } from 'react'
import type { Position } from '../data/geo'

export type PositionStatus = 'checking' | 'ask' | 'locating' | 'ready' | 'denied' | 'failed'

type Problem = 'denied' | 'failed'

export const POSITION_PROBLEMS: Record<Problem, string> = {
  denied: 'Per usare la tua posizione, consentila a Bustard nelle impostazioni del browser o del telefono.',
  failed: 'Posizione non trovata. Controlla che la localizzazione sia attiva, poi riprova.',
}

interface State {
  position?: Position
  status: PositionStatus
}

/** Comune a tutte le pagine e solo in memoria: la posizione non viene salvata */
let state: State = { status: 'checking' }
const listeners = new Set<() => void>()

function update(next: State) {
  state = next
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/**
 * Ricorda che l'utente ha scelto di usare la posizione. Serve soprattutto su iPhone, dove il
 * permesso risulta da chiedere a ogni apertura anche se è già stato dato.
 */
const CONSENT_KEY = 'bustard:usa-posizione'

export function hasConsent(): boolean {
  try {
    return localStorage.getItem(CONSENT_KEY) !== null
  } catch {
    return false
  }
}

function saveConsent(given: boolean) {
  try {
    if (given) localStorage.setItem(CONSENT_KEY, '1')
    else localStorage.removeItem(CONSENT_KEY)
  } catch {
    // Memoria non disponibile: si chiederà di nuovo alla prossima apertura
  }
}

const toPosition = ({ coords }: GeolocationPosition): Position => ({ lat: coords.latitude, lon: coords.longitude })

/** Legge la posizione, chiedendo il permesso se serve. Se non riesce restituisce il motivo. */
export function locate(): Promise<Position | Problem> {
  return new Promise((resolve) => {
    const fail = (problem: Problem) => {
      // Un errore passeggero non cancella l'ultima posizione nota
      if (problem === 'denied' || !state.position) update({ status: problem })
      resolve(problem)
    }
    if (!navigator.geolocation) {
      fail('failed')
      return
    }
    if (!state.position) update({ status: 'locating' })
    navigator.geolocation.getCurrentPosition(
      (found) => {
        const position = toPosition(found)
        saveConsent(true)
        update({ position, status: 'ready' })
        resolve(position)
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          saveConsent(false)
          fail('denied')
        } else fail('failed')
      },
      { enableHighAccuracy: true, timeout: 12_000, maximumAge: 30_000 },
    )
  })
}

/**
 * Posizione del dispositivo. La prima volta si chiede dopo un tocco dell'utente; se ha già
 * accettato, viene letta subito e a ogni ritorno nell'app.
 */
export function usePosition() {
  const { position, status } = useSyncExternalStore(subscribe, () => state)

  useEffect(() => {
    let active = true
    const locateIfAllowed = async () => {
      const permission = await navigator.permissions?.query({ name: 'geolocation' }).catch(() => undefined)
      if (!active) return
      if (permission?.state === 'denied') update({ status: 'denied' })
      else if (permission?.state === 'granted' || hasConsent()) void locate()
      else if (state.status === 'checking') update({ status: 'ask' })
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible') void locateIfAllowed()
    }
    void locateIfAllowed()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      active = false
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])

  return { position, status }
}

/** Come usePosition, ma segue l'utente mentre si sposta */
export function useLivePosition(): Position | undefined {
  const { position, status } = usePosition()
  const ready = status === 'ready'

  useEffect(() => {
    if (!ready) return
    const id = navigator.geolocation.watchPosition(
      (found) => update({ position: toPosition(found), status: 'ready' }),
      () => undefined,
      { enableHighAccuracy: true, maximumAge: 10_000 },
    )
    return () => navigator.geolocation.clearWatch(id)
  }, [ready])

  return position
}
