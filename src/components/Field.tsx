import type { ReactNode } from 'react'
import type { IconType } from 'react-icons'

interface FieldProps {
  label: string
  icon?: IconType
  children: ReactNode
}

/** Etichetta a sinistra, con un'eventuale icona, e comando a destra */
export function Field({ label, icon: Icon, children }: FieldProps) {
  return (
    <label className="field">
      <span className="field-label">
        {Icon && <Icon />}
        {label}
      </span>
      {children}
    </label>
  )
}

/** Data nel formato di <input type="date">. Non può restare vuota. */
export function DateField({ value, icon, onChange }: { value: string; icon?: IconType; onChange: (value: string) => void }) {
  return (
    <Field label="Data" icon={icon}>
      <input type="date" value={value} onChange={(e) => e.target.value && onChange(e.target.value)} />
    </Field>
  )
}
