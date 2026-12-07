import { useCallback, useEffect, useRef, useState } from 'react'
import { syncData, type SyncStatus } from './importer'

export interface SyncState {
  status: SyncStatus | 'syncing' | 'idle'
  progress?: { done: number; total: number }
  error?: string
  retry: () => void
}

/** Sincronizza i dati all'avvio e quando il dispositivo torna online. */
export function useDataSync(): SyncState {
  const [status, setStatus] = useState<SyncState['status']>('idle')
  const [progress, setProgress] = useState<SyncState['progress']>()
  const [error, setError] = useState<string>()
  const running = useRef(false)

  const run = useCallback(async () => {
    if (running.current) return
    running.current = true
    setStatus('syncing')
    setError(undefined)
    try {
      setStatus(await syncData((done, total) => setProgress({ done, total })))
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      setStatus('error')
    } finally {
      setProgress(undefined)
      running.current = false
    }
  }, [])

  useEffect(() => {
    // Sincronizzazione con un sistema esterno (rete + IndexedDB): uso legittimo dell'effect
    // oxlint-disable-next-line react/set-state-in-effect
    void run()
    window.addEventListener('online', run)
    return () => window.removeEventListener('online', run)
  }, [run])

  return { status, progress, error, retry: run }
}
