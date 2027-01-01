import type { CSSProperties, ReactNode } from 'react'

/** Una barra al posto di un testo: il testo, invisibile, le dà la misura di quello vero */
export const Ghost = ({ children }: { children: ReactNode }) => (
  <span className="ghost" aria-hidden="true">
    {children}
  </span>
)

/**
 * La pila della Home mentre si cercano le corse. Ha la struttura di CardDeck e NextBusCard,
 * così quando arrivano i dati le card compaiono al loro posto senza spostare la pagina.
 */
export function NextBusPlaceholder() {
  return (
    <div className="placeholder" aria-hidden="true">
      <div className="deck" style={{ '--behind': 2 } as CSSProperties}>
        {[0, 1, 2].map((depth) => (
          <div key={depth} className="deck-card" style={{ '--depth': depth, zIndex: 3 - depth } as CSSProperties}>
            <div className="next-bus">{depth === 0 && <Content />}</div>
          </div>
        ))}
      </div>
      <div className="deck-nav">
        <span className="deck-dots">
          {[0, 1, 2, 3, 4].map((i) => (
            <i key={i} />
          ))}
        </span>
      </div>
    </div>
  )
}

function Content() {
  return (
    <>
      <div className="next-bus-main">
        <div className="next-bus-top">
          <div>
            <p className="countdown">
              <Ghost>Tra 12 min</Ghost>
            </p>
            <p className="departs">
              <Ghost>Parte alle 00:00</Ghost>
            </p>
          </div>
          <Ghost>Linea 00</Ghost>
        </div>
        <ol className="route-line">
          <li>
            <span>
              <Ghost>00:00</Ghost>
            </span>
            <span>
              <Ghost>Capolinea di partenza</Ghost>
            </span>
          </li>
          <li className="here">
            <span>
              <Ghost>00:00</Ghost>
            </span>
            <span>
              <strong>
                <Ghost>La tua fermata</Ghost>
              </strong>
              <small>
                <Ghost>Sali qui</Ghost>
              </small>
            </span>
          </li>
          <li>
            <span>
              <Ghost>00:00</Ghost>
            </span>
            <span>
              <Ghost>Destinazione</Ghost>
            </span>
          </li>
        </ol>
      </div>
      <ul className="facts">
        {['100 m a piedi, parti entro 5 min', "Non fa l'autostrada", 'Corsa n. 000000000'].map((text) => (
          <li key={text}>
            <Ghost>{text}</Ghost>
          </li>
        ))}
      </ul>
      <div className="next-bus-actions">
        <span>
          <Ghost>Dov'è la fermata</Ghost>
        </span>
        <span>
          <Ghost>Tutti gli orari</Ghost>
        </span>
      </div>
    </>
  )
}
