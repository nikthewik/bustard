import { useCallback, useEffect, useState } from 'react'
import type { Position } from '../data/geo'

export type PositionStatus = 'checking' | 'ask' | 'locating' | 'ready' | 'denied' | 'failed'

/** Ultima posizione, tenuta solo in memoria: tornando alla Home non si riparte da zero */
let last: Position | undefined

/**
 * Posizione del dispositivo. Il browser chiede il permesso solo dopo un tocco dell'utente;
 * se è già stato dato, la posizione viene letta subito e a ogni ritorno nell'app.
 */
export function usePosition() {
  const [position, setPosition] = useState(last)
  const [status, setStatus] = useState<PositionStatus>(last ? 'ready' : 'checking')

  const locate = useCallback(() => {
    if (!navigator.geolocation) {
      setStatus('failed')
      return
    }
    if (!last) setStatus('locating')
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        last = { lat: coords.latitude, lon: coords.longitude }
        setPosition(last)
        setStatus('ready')
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          last = undefined
          setPosition(undefined)
          setStatus('denied')
        } else if (!last) setStatus('failed')
      },
      { enableHighAccuracy: true, timeout: 12_000, maximumAge: 30_000 },
    )
  }, [])

  useEffect(() => {
    let active = true
    const locateIfGranted = async () => {
      const permission = await navigator.permissions?.query({ name: 'geolocation' }).catch(() => undefined)
      if (!active) return
      if (permission?.state === 'granted') locate()
      else setStatus((s) => (permission?.state === 'denied' ? 'denied' : s === 'checking' ? 'ask' : s))
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible') void locateIfGranted()
    }
    void locateIfGranted()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      active = false
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [locate])

  return { position, status, locate }
}
