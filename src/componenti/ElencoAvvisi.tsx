import { Link } from 'react-router'
import { useUtente } from '../accesso/sessione'
import { dove, type Avvisato } from '../avvisi'
import { dataEstesa } from '../formato'
import { Icona } from './Icona'

/** Ogni avviso porta dove si risolve. */
export function ElencoAvvisi({ avvisi }: { avvisi: Avvisato[] }) {
  const { squadra } = useUtente()
  return (
    <ul className="righe">
      {avvisi.map((a) => {
        const { a: indirizzo, icona } = dove(a, squadra?.id)
        return (
          <li key={[a.cosa, a.id, a.titolo].join()}>
            <Link className="riga" to={indirizzo}>
              <Icona nome={icona} lato={22} />
              <span className="riga-testo">
                <strong>{a.titolo}</strong>
                <small className="testo-breve">{a.testo}</small>
                {a.entro && (
                  <small>
                    {quando(a)} {dataEstesa(a.entro)}
                  </small>
                )}
              </span>
              <Icona nome="avanti" lato={18} />
            </Link>
          </li>
        )
      })}
    </ul>
  )
}

const quando = (a: Avvisato) =>
  a.genere === 'fare' ? 'Entro il' : ['mercato', 'contratti'].includes(a.cosa) ? 'Fino al' : 'Il'
