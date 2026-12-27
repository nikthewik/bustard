import { useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react'
import { IoChevronBack, IoChevronForward } from 'react-icons/io5'

interface Props<T> {
  items: T[]
  itemKey: (item: T) => string
  /** Card davanti; se non c'è più si torna alla prima */
  current?: string
  onChange: (key: string | undefined) => void
  children: (item: T) => ReactNode
}

/** Movimento minimo prima di capire se si sfoglia o si scorre la pagina */
const DRAG_START = 8
const SWIPE_DISTANCE = 70
/** px al millisecondo: basta un colpetto veloce */
const SWIPE_SPEED = 0.35

/** Pila di card, una dietro l'altra, da sfogliare con uno swipe o con i pulsanti */
export function CardDeck<T>({ items, itemKey, current, onChange, children }: Props<T>) {
  const deck = useRef<HTMLDivElement>(null)
  const drag = useRef<{ x: number; y: number; time: number; active: boolean }>(undefined)
  const justDragged = useRef(false)
  const [dragging, setDragging] = useState(false)
  const index = Math.max(0, items.findIndex((item) => itemKey(item) === current))

  const go = (to: number) => {
    const next = Math.min(items.length - 1, Math.max(0, to))
    // Sulla prima non fissiamo la corsa: quando parte, subentra la successiva
    onChange(next === 0 ? undefined : itemKey(items[next]))
  }

  const setOffset = (dx: number) => deck.current?.style.setProperty('--dx', `${dx}px`)

  const onPointerDown = (e: PointerEvent) => {
    justDragged.current = false
    if (e.button !== 0 || !e.isPrimary || items.length < 2) return
    drag.current = { x: e.clientX, y: e.clientY, time: e.timeStamp, active: false }
  }

  const onPointerMove = (e: PointerEvent) => {
    const d = drag.current
    if (!d) return
    const dx = e.clientX - d.x
    if (!d.active) {
      if (Math.abs(dx) < DRAG_START) return
      if (Math.abs(e.clientY - d.y) > Math.abs(dx)) {
        drag.current = undefined
        return
      }
      d.active = true
      deck.current?.setPointerCapture(e.pointerId)
      setDragging(true)
    }
    // Ai bordi della pila la card oppone resistenza
    const atEnd = (dx > 0 && index === 0) || (dx < 0 && index === items.length - 1)
    setOffset(atEnd ? dx / 4 : dx)
  }

  const finish = (e: PointerEvent, cancelled: boolean) => {
    const d = drag.current
    drag.current = undefined
    if (!d?.active) return
    justDragged.current = true
    setDragging(false)
    setOffset(0)
    if (cancelled) return
    const dx = e.clientX - d.x
    const speed = Math.abs(dx) / Math.max(1, e.timeStamp - d.time)
    if (Math.abs(dx) > SWIPE_DISTANCE || speed > SWIPE_SPEED) go(index + (dx < 0 ? 1 : -1))
  }

  const behind = Math.min(2, items.length - 1 - index)

  return (
    <div className="deck-wrap">
      <div
        ref={deck}
        className={`deck${dragging ? ' dragging' : ''}`}
        style={{ '--behind': behind } as CSSProperties}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={(e) => finish(e, false)}
        onPointerCancel={(e) => finish(e, true)}
        onDragStart={(e) => e.preventDefault()}
        onClickCapture={(e) => {
          // Uno swipe che finisce su un link non deve aprirlo
          if (!justDragged.current) return
          justDragged.current = false
          e.preventDefault()
          e.stopPropagation()
        }}
      >
        {items.map((item, i) => {
          const position = i - index
          return (
            <div
              key={itemKey(item)}
              className={`deck-card${position < 0 ? ' gone' : position === 0 ? ' front' : ''}${position === -1 ? ' previous' : ''}`}
              style={{ '--depth': Math.min(Math.max(position, 0), 3), zIndex: items.length - i } as CSSProperties}
              inert={position !== 0}
            >
              {children(item)}
            </div>
          )
        })}
      </div>
      {items.length > 1 && (
        <div className="deck-nav">
          <button type="button" className="icon-button" disabled={index === 0} onClick={() => go(index - 1)} aria-label="Corsa precedente">
            <IoChevronBack aria-hidden="true" />
          </button>
          <span className="deck-dots" aria-hidden="true">
            {items.map((item, i) => (
              <i key={itemKey(item)} className={i === index ? 'active' : undefined} />
            ))}
          </span>
          <button type="button" className="icon-button" disabled={index === items.length - 1} onClick={() => go(index + 1)} aria-label="Corsa successiva">
            <IoChevronForward aria-hidden="true" />
          </button>
          <span className="visually-hidden" aria-live="polite">
            Corsa {index + 1} di {items.length}
          </span>
        </div>
      )}
    </div>
  )
}
