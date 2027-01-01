import { useLayoutEffect, useRef } from 'react'

/** Spazio minimo, in px, sotto il quale è meglio che l'elenco esca dallo schermo */
const MIN_ROOM = 160
/** Con meno spazio di così si vedrebbero una o due voci: portiamo in alto il campo */
const COMFORTABLE_ROOM = 320

/**
 * Scrive in `--room` lo spazio tra l'inizio dell'elenco e il fondo della parte visibile dello
 * schermo, sopra la barra delle tab. Su iPhone la tastiera copre la pagina senza ridurla: solo visualViewport ne tiene conto.
 */
export function useVisibleRoom(shown: boolean) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const viewport = window.visualViewport
    const list = ref.current
    if (!shown || !viewport || !list) return
    const page = list.closest<HTMLElement>('.page')
    const main = list.closest<HTMLElement>('.app-main')
    let raised = false
    // Inizio della parte visibile, nelle coordinate di getBoundingClientRect. Non basta offsetTop: quando iOS
    // scorre la finestra per la tastiera, quelle coordinate sono già spostate
    const visibleTop = () => viewport.pageTop - window.scrollY
    const room = () => {
      // Con la tastiera aperta la barra delle tab resta dietro, più in basso
      const tabBar = document.querySelector('.tab-bar')?.getBoundingClientRect().top ?? Infinity
      return Math.min(visibleTop() + viewport.height, tabBar) - list.getBoundingClientRect().top - 8
    }
    const fit = () => list.style.setProperty('--room', `${Math.max(MIN_ROOM, Math.round(room()))}px`)
    const raise = () => {
      if (page && main && (raised || room() < COMFORTABLE_ROOM)) {
        raised = true
        // Una pagina corta non scorre: le diamo spazio in fondo finché l'elenco è aperto
        page.style.paddingBottom = '100%'
        // Appena sotto l'intestazione o, se iOS ha spostato la pagina per la tastiera, in cima alla parte visibile
        const header = main.querySelector('.app-header')?.getBoundingClientRect().bottom ?? 0
        const top = Math.max(header, visibleTop() + 8)
        main.scrollTop += (list.parentElement ?? list).getBoundingClientRect().top - top
      }
      fit()
    }
    raise()
    viewport.addEventListener('resize', raise)
    viewport.addEventListener('scroll', raise)
    // Se scorre l'utente lo assecondiamo, adattando solo l'altezza
    main?.addEventListener('scroll', fit)
    return () => {
      viewport.removeEventListener('resize', raise)
      viewport.removeEventListener('scroll', raise)
      main?.removeEventListener('scroll', fit)
      if (page) page.style.paddingBottom = ''
    }
  }, [shown])
  return ref
}
