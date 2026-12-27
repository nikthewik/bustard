import { parseStopName, stopLabel } from '../data/names'
import type { Stop } from '../data/types'

/** Nome della fermata su due righe: quello scelto dall'utente o quello ufficiale, poi il dettaglio */
export function StopTitle({ stop, nickname, showCode }: { stop: Stop; nickname?: string; showCode?: boolean }) {
  const { title, place, code } = parseStopName(stop)
  const detail = nickname ? stopLabel(stop) : place
  const codeText = showCode && code ? `codice\u00a0${code}` : undefined
  return (
    <span className="two-lines">
      <span className="primary">{nickname ?? title}</span>
      {(detail || codeText) && <span className="secondary">{[detail, codeText].filter(Boolean).join(', ')}</span>}
    </span>
  )
}
