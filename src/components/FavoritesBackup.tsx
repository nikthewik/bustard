import { useEffect, useRef, useState } from 'react'
import { IoDownloadOutline, IoShareOutline, IoSwapVertical } from 'react-icons/io5'
import { BackupError, backupFile, importFavorites, type ImportResult } from '../data/favoritesBackup'
import type { Favorite } from '../data/types'
import { Notice } from './Notice'

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

function describe({ added, renamed, skipped }: ImportResult) {
  const parts = [
    added > 0 && count(added, 'preferito aggiunto', 'preferiti aggiunti'),
    renamed > 0 && count(renamed, 'nome aggiornato', 'nomi aggiornati'),
    skipped > 0 && count(skipped, 'voce non valida ignorata', 'voci non valide ignorate'),
  ].filter(Boolean)
  if (added + renamed === 0 && skipped === 0) return 'Nessuna novità: i preferiti del file ci sono già tutti.'
  return `${parts.join(', ')}.`
}

function download(file: File) {
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url
  link.download = file.name
  link.click()
  // Il browser legge il file dopo il clic
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

/** Su telefono si passa dalla condivisione: nell'app installata su iPhone i download aprono un'anteprima senza uscita */
async function save(file: File) {
  const data = { files: [file] }
  if (!matchMedia('(pointer: coarse)').matches || !navigator.canShare?.(data)) return download(file)
  try {
    await navigator.share(data)
  } catch (error) {
    // Condivisione annullata dall'utente
    if (!(error instanceof DOMException && error.name === 'AbortError')) download(file)
  }
}

/** Esporta e importa i preferiti come file .json */
export function FavoritesBackup({ favorites }: { favorites: Favorite[] }) {
  const input = useRef<HTMLInputElement>(null)
  const status = useRef<HTMLParagraphElement>(null)
  const [result, setResult] = useState<{ text: string; problem?: boolean }>()

  // Dopo che i preferiti aggiunti hanno allungato l'elenco, l'esito deve restare in vista
  useEffect(() => {
    if (!result) return
    const timer = setTimeout(() => status.current?.scrollIntoView({ block: 'nearest' }), 150)
    return () => clearTimeout(timer)
  }, [result])

  async function load(file: File) {
    try {
      setResult({ text: describe(await importFavorites(file)) })
    } catch (error) {
      if (!(error instanceof BackupError)) console.error('Importazione dei preferiti non riuscita', error)
      setResult({ text: error instanceof BackupError ? error.message : 'Importazione non riuscita. Riprova.', problem: true })
    }
  }

  return (
    <Notice icon={IoSwapVertical} title="Copia dei preferiti">
      <p>Salva i preferiti in un file, per conservarli o portarli su un altro dispositivo.</p>
      <div className="actions">
        {favorites.length > 0 && (
          <button
            type="button"
            className="button soft"
            onClick={() => {
              setResult(undefined)
              void save(backupFile(favorites))
            }}
          >
            <IoShareOutline />
            Esporta
          </button>
        )}
        <button type="button" className="button soft" onClick={() => input.current?.click()}>
          <IoDownloadOutline />
          Importa
        </button>
      </div>
      <input
        ref={input}
        type="file"
        accept=".json,application/json"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0]
          // Così si può scegliere di nuovo lo stesso file
          e.target.value = ''
          if (file) void load(file)
        }}
      />
      <p ref={status} role="status" className={result?.problem ? 'problem' : undefined}>
        {result?.text}
      </p>
    </Notice>
  )
}
