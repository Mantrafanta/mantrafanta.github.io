import { useEffect } from 'react'
import { NavLink, Outlet, useLocation, useNavigationType } from 'react-router'
import { useUtente } from '../accesso/sessione'
import { useInRete } from '../rete'
import { Avviso } from './Avviso'
import { Icona, type NomeIcona } from './Icona'

const VOCI: { a: string; nome: string; icona: NomeIcona }[] = [
  { a: '/', nome: 'Home', icona: 'home' },
  { a: '/rose', nome: 'Rose', icona: 'maglia' },
  { a: '/mercato', nome: 'Mercato', icona: 'scambio' },
  { a: '/bilanci', nome: 'Bilanci', icona: 'grafico' },
  { a: '/altro', nome: 'Altro', icona: 'menu' },
]

/** Barra in basso sul telefono, menu laterale sul computer: è lo stesso elemento. */
export function Struttura() {
  const inRete = useInRete()
  const { admin, triumvirato } = useUtente()
  const { pathname } = useLocation()
  const navigazione = useNavigationType()

  // Una pagina nuova si apre dall'inizio; tornando indietro la posizione la gestisce il browser.
  useEffect(() => {
    if (navigazione !== 'POP') window.scrollTo(0, 0)
  }, [pathname, navigazione])

  return (
    <div className="struttura">
      <nav className="menu" aria-label="Menu principale">
        <p className="marchio">Mantrafanta</p>
        <ul>
          {VOCI.map((v) => (
            <li key={v.a}>
              <NavLink to={v.a} end={v.a === '/'}>
                <Icona nome={v.icona} />
                {v.nome}
              </NavLink>
            </li>
          ))}
          {(admin || triumvirato) && (
            <li className="solo-largo">
              <NavLink to="/altro/gestione">
                <Icona nome="regola" />
                Gestione
              </NavLink>
            </li>
          )}
        </ul>
      </nav>
      <main className="contenuto">
        <div role="status" className="rete">
          {!inRete && (
            <Avviso titolo="Sei senza rete">
              Quello che vedi potrebbe non essere aggiornato. Le modifiche tornano disponibili con
              la connessione.
            </Avviso>
          )}
        </div>
        <Outlet />
      </main>
    </div>
  )
}
