import { useId } from 'react'
import { NETWORK_NAMES, NETWORKS, type Network } from '../data/networks'

interface Props {
  value?: Network
  onChange: (network?: Network) => void
  className?: string
}

/** Tutti i mezzi o una rete sola */
export function NetworkFilter({ value, onChange, className = '' }: Props) {
  const name = useId()
  return (
    <fieldset className={`segments ${className}`}>
      <legend className="visually-hidden">Mezzi da mostrare</legend>
      {[undefined, ...NETWORKS].map((n) => (
        <label key={n ?? 'all'}>
          <input type="radio" name={name} checked={value === n} onChange={() => onChange(n)} />
          <span>{n ? NETWORK_NAMES[n] : 'Tutti'}</span>
        </label>
      ))}
    </fieldset>
  )
}
