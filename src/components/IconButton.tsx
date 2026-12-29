import type { ButtonHTMLAttributes } from 'react'
import type { IconType } from 'react-icons'

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  icon: IconType
  label: string
}

/** Pulsante con la sola icona: l'etichetta è per i lettori di schermo e, se non c'è `title`, per il suggerimento */
export function IconButton({ icon: Icon, label, className, ...props }: Props) {
  return (
    <button type="button" className={`icon-button${className ? ` ${className}` : ''}`} aria-label={label} title={label} {...props}>
      <Icon />
    </button>
  )
}
