import { useEffect, useRef } from 'react'

/** `current` è false dopo che il componente è stato tolto: serve alle operazioni che finiscono più tardi */
export function useMounted() {
  const mounted = useRef(false)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  return mounted
}
