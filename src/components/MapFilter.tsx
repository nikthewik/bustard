import { useId } from 'react'
import type { Network } from '../data/networks'
import { useFold } from '../hooks/useFold'
import { NetworkFilter } from './NetworkFilter'

/** Il filtro delle reti sopra la mappa: a riposo resta solo la scelta attuale, a destra */
export function MapFilter({ value, onChange }: { value?: Network; onChange: (network?: Network) => void }) {
  const { ref, open, setOpen } = useFold<HTMLDivElement>()
  const hint = useId()
  return (
    <div ref={ref} className={`map-filter${open ? ' open' : ''}`}>
      {/* Il click arriva anche dalla voce già scelta, che non farebbe partire onChange */}
      <NetworkFilter value={value} onChange={onChange} onPick={() => setOpen(!open)} folded={!open} hintId={hint} />
      <span id={hint} hidden>
        {open ? 'Scegli cosa mostrare' : 'Premi per cambiare filtro'}
      </span>
    </div>
  )
}
