import { Link } from 'react-router'
import { useUtente } from '../accesso/sessione'
import { StatoLettura } from '../componenti/Esito'
import { Pagina } from '../componenti/Pagina'
import { StatoMercato } from '../componenti/StatoMercato'
import { useDati } from '../dati'
import { leggiMercato, riassunto, type StatoTrattativa, type Trattativa } from '../trattative'

const TONI: Record<StatoTrattativa, string> = {
  bozza: '',
  proposta: 'tono-avviso',
  approvata: 'tono-ok',
  respinta: 'tono-errore',
  annullata: '',
}

export function Mercato() {
  const { dati, errore, carica } = useDati(leggiMercato)
  const mia = useUtente().squadra
  return (
    <Pagina titolo="Mercato">
      {!dati ? (
        <StatoLettura errore={errore} carica={carica} />
      ) : (
        <>
          <StatoMercato sessioni={dati.sessioni} />
          {mia && (
            <Link className="pulsante largo" to="/mercato/nuova">
              Nuova trattativa
            </Link>
          )}
          <section>
            <h2>Trattative</h2>
            <ul className="righe">
              {dati.trattative.map((t) => (
                <li key={t.id}>
                  {t.stato === 'bozza' ? (
                    <Link className="riga" to={`/mercato/bozza/${t.id}`}>
                      <Riga t={t} squadre={dati.squadre} />
                    </Link>
                  ) : (
                    <div className="riga">
                      <Riga t={t} squadre={dati.squadre} />
                    </div>
                  )}
                </li>
              ))}
              {dati.trattative.length === 0 && <li className="riga">Ancora nessuna trattativa.</li>}
            </ul>
          </section>
        </>
      )}
    </Pagina>
  )
}

function Riga({ t, squadre }: { t: Trattativa; squadre: Map<number, string> }) {
  return (
    <>
      <span className="riga-testo">
        <strong>{riassunto(t)}</strong>
        <small>
          {squadre.get(t.proponente)}, {squadre.get(t.altra)}
        </small>
      </span>
      <span className={`etichetta ${TONI[t.stato]}`}>{t.stato}</span>
    </>
  )
}
