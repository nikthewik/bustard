import { IoChevronBack } from 'react-icons/io5'
import { useLocation, useNavigate } from 'react-router-dom'

/** Nome dell'app o, nelle pagine di dettaglio, il pulsante per tornare indietro */
export function Header() {
  const { pathname, key } = useLocation()
  const navigate = useNavigate()
  const isDetail = /^\/(fermata|corsa)\//.test(pathname)
  return (
    <header className="app-header">
      {isDetail ? (
        // key è "default" se l'app è stata aperta direttamente su questa pagina
        <button type="button" className="back" onClick={() => (key === 'default' ? navigate('/') : navigate(-1))}>
          <IoChevronBack />
          Indietro
        </button>
      ) : (
        <div className="app-title">
          <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" width="34" height="34" />
          <h1>Bustard</h1>
        </div>
      )}
    </header>
  )
}
