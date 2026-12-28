import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { db } from '../data/db'
import { NETWORKS, type Network } from '../data/networks'

const KEY = 'bustard-network'

function savedNetwork(): Network | undefined {
  const value = localStorage.getItem(KEY)
  return NETWORKS.find((n) => n === value)
}

/**
 * Rete scelta in Home e sulla mappa, ricordata sul dispositivo; undefined = tutte.
 * `available` è falso finché ci sono solo gli orari Cotral.
 */
export function useNetworkFilter() {
  const [chosen, setChosen] = useState(savedNetwork)
  const available = useLiveQuery(async () => !!(await db.meta.get('roma'))) ?? false
  const choose = (network?: Network) => {
    if (network) localStorage.setItem(KEY, network)
    else localStorage.removeItem(KEY)
    setChosen(network)
  }
  return { network: available ? chosen : undefined, available, choose }
}
