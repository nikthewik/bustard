import { useSearchParams } from 'react-router-dom'

/**
 * Parametri dell'indirizzo, dove le pagine tengono il proprio stato: tornando indietro si
 * ritrova la stessa vista. Un valore vuoto toglie il parametro.
 */
export function useUrlParams() {
  const [params, setParams] = useSearchParams()
  const update = (values: Record<string, string | undefined>) =>
    setParams(
      (old) => {
        const next = new URLSearchParams(old)
        for (const [key, value] of Object.entries(values)) {
          if (value) next.set(key, value)
          else next.delete(key)
        }
        return next
      },
      { replace: true },
    )
  return [params, update] as const
}
