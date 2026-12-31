import { Link, useParams, useSearchParams } from 'react-router'
import { useUtente } from '../accesso/sessione'
import { StatoLettura } from '../componenti/Esito'
import { EtichettaStato } from '../componenti/EtichettaStato'
import { Filtro } from '../componenti/Filtro'
import { Icona } from '../componenti/Icona'
import { Pagina } from '../componenti/Pagina'
import { EtichettaSessione } from '../componenti/StatoMercato'
import { Stemmi } from '../componenti/Stemma'
import { useDati } from '../dati'
import { dataBreve } from '../formato'
import { periodo } from '../sessioni'
import {
  leggiMercato,
  riassunto,
  statoMostrato,
  type DatiMercato,
  type Trattativa,
} from '../trattative'

/** Le trattative di una sessione. "altre" raccoglie quelle di prima dell'app rimaste senza. */
export function SessioneMercato() {
  const { sessione: parametro } = useParams()
  const id = parametro === 'altre' ? null : Number(parametro)
  const { dati, errore, carica } = useDati(leggiMercato)
  const sessione = dati?.sessioni.find((s) => s.id === id)
  return (
    <>
      <Link className="indietro" to="/mercato">
        <Icona nome="indietro" lato={18} /> Mercato
      </Link>
      <Pagina titolo={id === null ? 'Senza sessione' : (sessione?.nome ?? 'Sessione')}>
        {!dati ? (
          <StatoLettura errore={errore} carica={carica} />
        ) : id !== null && !sessione ? (
          <div className="scheda">Questa sessione non esiste.</div>
        ) : (
          <>
            <p className="sottotitolo">
              {sessione ? (
                <>
                  <EtichettaSessione sessione={sessione} /> {periodo(sessione)}
                </>
              ) : (
                'Trattative di prima dell’app'
              )}
            </p>
            <Elenco
              dati={dati}
              trattative={dati.trattative.filter((t) => t.sessione === id && t.stato !== 'bozza')}
            />
          </>
        )}
      </Pagina>
    </>
  )
}

const STATI = ['proposta', 'approvata', 'effettiva', 'da pagare', 'respinta', 'annullata']

/** I filtri stanno nell'indirizzo: tornando dal dettaglio si ritrovano. */
function Elenco({ dati, trattative }: { dati: DatiMercato; trattative: Trattativa[] }) {
  const mia = useUtente().squadra?.id
  const [filtri, setFiltri] = useSearchParams()
  const filtro = (nome: string, voci: string[], mostra?: (voce: string) => string) => {
    const chiave = nome.toLowerCase()
    return (
      <Filtro
        nome={nome}
        valore={filtri.get(chiave) ?? ''}
        voci={voci}
        mostra={mostra}
        cambia={(v) =>
          setFiltri(
            (f) => {
              if (v) f.set(chiave, v)
              else f.delete(chiave)
              return f
            },
            { replace: true },
          )
        }
      />
    )
  }
  if (trattative.length === 0) return <div className="scheda">Ancora nessuna trattativa.</div>

  const [squadra, stato] = ['squadra', 'stato'].map((f) => filtri.get(f))
  const trovate = trattative.filter(
    (t) =>
      (!squadra || [t.proponente, t.altra].includes(Number(squadra))) &&
      (!stato || statoMostrato(t) === stato),
  )
  // La propria squadra per prima.
  const squadre = [...dati.squadre.keys()].toSorted((a, b) => Number(b === mia) - Number(a === mia))
  return (
    <>
      <div className="filtri">
        {filtro('Squadra', squadre.map(String), (id) =>
          Number(id) === mia ? 'La mia squadra' : (dati.squadre.get(Number(id)) ?? ''),
        )}
        {filtro('Stato', STATI)}
      </div>
      <ul className="righe">
        {trovate.map((t) => (
          <li key={t.id}>
            <Link className="riga" to={`/mercato/${t.id}`} state={{ filtri: filtri.toString() }}>
              <Stemmi squadre={[t.proponente, t.altra].map((s) => [s, dati.squadre.get(s)])} />
              <span className="riga-testo">
                <strong>{riassunto(t)}</strong>
                <small>
                  {dati.squadre.get(t.proponente)}, {dati.squadre.get(t.altra)}
                  {t.effetto_il && ` · effetto ${dataBreve(t.effetto_il)}`}
                </small>
              </span>
              <EtichettaStato t={t} />
            </Link>
          </li>
        ))}
        {trovate.length === 0 && <li className="riga">Nessuna trattativa con questi filtri.</li>}
      </ul>
    </>
  )
}
