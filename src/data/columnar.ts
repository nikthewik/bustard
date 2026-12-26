import type { Columnar } from './types'

/** { fields, rows } → array di oggetti */
export function decodeColumnar<T>(table: Columnar): T[] {
  const { fields, rows } = table
  return rows.map((row) => {
    const obj: Record<string, unknown> = {}
    for (let i = 0; i < fields.length; i++) obj[fields[i]] = row[i] ?? null
    return obj as T
  })
}
