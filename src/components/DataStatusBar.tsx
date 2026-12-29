import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../data/db'
import { USING_SAMPLE_DATA } from '../data/importer'
import { formatGtfsDate } from '../data/time'
import type { SyncState } from '../hooks/useDataSync'

export function DataStatusBar({ sync }: { sync: SyncState }) {
  const meta = useLiveQuery(() => db.meta.get('dataset'))

  let text: string | null = null
  let tone = 'info'
  if (sync.status === 'syncing') {
    const p = sync.progress
    text = p
      ? `${p.phase === 'download' ? 'Scaricamento' : 'Salvataggio'} orari… ${Math.min(100, Math.floor((p.done / p.total) * 100))}%`
      : 'Controllo aggiornamenti orari…'
  } else if (sync.status === 'offline') {
    text = 'Sei offline: uso gli orari salvati sul dispositivo.'
  } else if (sync.status === 'error') {
    text = meta ? 'Aggiornamento non riuscito, uso gli orari salvati.' : 'Impossibile scaricare gli orari.'
    tone = 'error'
  } else if (USING_SAMPLE_DATA) {
    text = 'Dati di esempio: fermate e orari non sono reali.'
    tone = 'warn'
  }

  return (
    <div className={`status-bar ${tone}`} role="status" hidden={!text && !meta}>
      {text && <span>{text}</span>}
      {sync.status === 'error' && (
        <button type="button" className="link" onClick={sync.retry}>
          Riprova
        </button>
      )}
      {meta?.coverage && !text && (
        <span>
          Orari validi dal {formatGtfsDate(meta.coverage.start)} al {formatGtfsDate(meta.coverage.end)}
        </span>
      )}
    </div>
  )
}
