import { useId } from 'react'
import { NETWORK_NAMES, NETWORKS, type Network } from '../data/networks'

interface Props {
  value?: Network
  onChange: (network?: Network) => void
  /** È stata toccata una voce, anche quella già scelta */
  onPick?: () => void
  /** Si vede solo la voce scelta */
  folded?: boolean
  hintId?: string
}

/** Tutti i mezzi o una rete sola */
export function NetworkFilter({ value, onChange, onPick, folded = false, hintId }: Props) {
  const name = useId()
  return (
    <fieldset className="segments networks" aria-describedby={hintId}>
      <legend className="visually-hidden">Mezzi da mostrare</legend>
      {[undefined, ...NETWORKS].map((n) => (
        <label key={n ?? 'all'} className={n} inert={folded && value !== n}>
          <input type="radio" name={name} checked={value === n} onChange={() => onChange(n)} onClick={onPick} />
          <span>{n ? NETWORK_NAMES[n] : 'Tutti'}</span>
        </label>
      ))}
    </fieldset>
  )
}
