import { useLiveQuery } from 'dexie-react-hooks'
import { db } from './db'
import { toGtfsDate } from './time'
import type { Route } from './types'

/**
 * Roma pubblica gli orari della metro un mese alla volta, a volte in ritardo: la pipeline riempie i giorni
 * che mancano con l'orario abituale. Dice se una linea, in una data (oggi, se manca), ha orari stimati.
 */
export type IsEstimated = (route: Route | undefined, date?: Date | number) => boolean

export function useEstimates(): IsEstimated {
  const first = useLiveQuery(async () => (await db.meta.get('roma'))?.estimated)
  return (route, date = Date.now()) => {
    const from = route && first?.[route.id]
    return !!from && toGtfsDate(new Date(date)) >= from
  }
}
