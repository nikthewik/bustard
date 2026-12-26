import { useEffect, useId, useRef, useState } from 'react'
import { favoriteId, renameStop, useFavorite } from '../data/favorites'
import { db } from '../data/db'
import { stopLabel } from '../data/names'
import type { Stop } from '../data/types'

/** Finestra per dare un nome a una fermata. Va montata solo quando serve. */
export function RenameDialog({ stop, onClose }: { stop: Stop; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  const favorite = useFavorite('stop', stop.id)
  const [typed, setTyped] = useState<string>()
  const name = typed ?? favorite?.nickname ?? ''
  const official = stopLabel(stop)

  useEffect(() => {
    const dialog = ref.current
    if (dialog && !dialog.open) dialog.showModal()
  }, [])

  return (
    <dialog ref={ref} className="alert" aria-labelledby={`${id}-title`} onClose={onClose}>
      <form
        method="dialog"
        onSubmit={() => void renameStop(stop.id, official, name)}
      >
        <h1 id={`${id}-title`}>Dai un nome alla fermata</h1>
        <p id={`${id}-help`}>
          {official}. Il nome comparirà in Home, sulla mappa e nella ricerca, e la fermata sarà tra i preferiti.
        </p>
        <input
          type="text"
          autoFocus
          autoComplete="off"
          enterKeyHint="done"
          maxLength={30}
          placeholder="Casa, Lavoro, Università…"
          aria-label="Nome della fermata"
          aria-describedby={`${id}-help`}
          value={name}
          onChange={(e) => setTyped(e.target.value)}
        />
        <div className="alert-actions">
          <button type="button" onClick={() => ref.current?.close()}>
            Annulla
          </button>
          <button type="submit" className="strong">
            Salva
          </button>
        </div>
        {favorite && (
          <button
            type="button"
            className="destructive"
            onClick={() => {
              void db.favorites.delete(favoriteId('stop', stop.id))
              ref.current?.close()
            }}
          >
            Rimuovi dai preferiti
          </button>
        )}
      </form>
    </dialog>
  )
}
