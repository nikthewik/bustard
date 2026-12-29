import { useRegisterSW } from 'virtual:pwa-register/react'

/** Avvisa quando è disponibile una nuova versione dell'app o quando è pronta offline. */
export function UpdatePrompt() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    offlineReady: [offlineReady, setOfflineReady],
    updateServiceWorker,
  } = useRegisterSW()

  if (!needRefresh && !offlineReady) return null

  return (
    <div className="toast" role="alert">
      <span>{needRefresh ? 'Nuova versione disponibile.' : "L'app ora funziona anche offline."}</span>
      {needRefresh && (
        <button type="button" className="button" onClick={() => void updateServiceWorker(true)}>
          Aggiorna
        </button>
      )}
      <button
        type="button"
        className="button soft"
        onClick={() => {
          setNeedRefresh(false)
          setOfflineReady(false)
        }}
      >
        Chiudi
      </button>
    </div>
  )
}
