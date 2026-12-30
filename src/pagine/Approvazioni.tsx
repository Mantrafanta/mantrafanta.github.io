import { Link } from 'react-router'
import { useUtente } from '../accesso/sessione'
import { StatoLettura } from '../componenti/Esito'
import { Icona } from '../componenti/Icona'
import { useDati } from '../dati'
import { leggiMercato, riassunto } from '../trattative'
import { SoloTriumvirato } from './SoloAdmin'

export function Approvazioni() {
  return (
    <SoloTriumvirato titolo="Approvazioni">
      <Coda />
    </SoloTriumvirato>
  )
}

/** Dalla più vecchia; contratti, svincoli e il resto si aggiungono con le loro attività. */
function Coda() {
  const mia = useUtente().squadra?.id
  const { dati, errore, carica } = useDati(leggiMercato)
  if (!dati) return <StatoLettura errore={errore} carica={carica} />
  const coda = dati.trattative.filter((t) => t.stato === 'proposta').toReversed()
  return (
    <section>
      <h2>Trattative in attesa</h2>
      <ul className="righe">
        {coda.map((t) => (
          <li key={t.id}>
            <Link className="riga" to={`/mercato/${t.id}`}>
              <span className="riga-testo">
                <strong>{riassunto(t)}</strong>
                <small>
                  {dati.squadre.get(t.proponente)}, {dati.squadre.get(t.altra)}
                </small>
                {(mia === t.proponente || mia === t.altra) && (
                  <small>È della tua squadra: serve un altro membro</small>
                )}
              </span>
              <Icona nome="avanti" lato={18} />
            </Link>
          </li>
        ))}
        {coda.length === 0 && <li className="riga">Niente da approvare.</li>}
      </ul>
    </section>
  )
}
