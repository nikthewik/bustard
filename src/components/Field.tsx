import type { ReactNode } from 'react'

/** Etichetta a sinistra, comando a destra */
export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  )
}

/** Data nel formato di <input type="date">. Non può restare vuota. */
export function DateField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <Field label="Data">
      <input type="date" value={value} onChange={(e) => e.target.value && onChange(e.target.value)} />
    </Field>
  )
}
