import { Link, useSearchParams } from 'react-router'
import { useUtente } from '../accesso/sessione'
import { StatoLettura } from '../componenti/Esito'
import { EtichettaStato } from '../componenti/EtichettaStato'
import { Filtro } from '../componenti/Filtro'
import { Pagina } from '../componenti/Pagina'
import { StatoMercato } from '../componenti/StatoMercato'
import { useDati } from '../dati'
import { dataBreve } from '../formato'
import {
  leggiMercato,
  riassunto,
  statoMostrato,
  type DatiMercato,
  type Trattativa,
} from '../trattative'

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
          <Elenco dati={dati} mia={mia?.id} />
        </>
      )}
    </Pagina>
  )
}

const STATI = ['bozza', 'proposta', 'approvata', 'effettiva', 'respinta', 'annullata']

/** I filtri stanno nell'indirizzo: tornando dal dettaglio si ritrovano. */
function Elenco({ dati, mia }: { dati: DatiMercato; mia: number | undefined }) {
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
  const [squadra, stato, sessione] = ['squadra', 'stato', 'sessione'].map((f) => filtri.get(f))
  const trovate = dati.trattative.filter(
    (t) =>
      (!squadra || [t.proponente, t.altra].includes(Number(squadra))) &&
      (!stato || statoMostrato(t) === stato) &&
      (!sessione || t.sessione === Number(sessione)),
  )
  // La propria squadra per prima.
  const squadre = [...dati.squadre.keys()].toSorted((a, b) => Number(b === mia) - Number(a === mia))
  return (
    <section>
      <h2>Trattative</h2>
      {dati.trattative.length > 0 && (
        <div className="filtri">
          {filtro('Squadra', squadre.map(String), (id) =>
            Number(id) === mia ? 'La mia squadra' : (dati.squadre.get(Number(id)) ?? ''),
          )}
          {filtro('Stato', STATI)}
          {filtro(
            'Sessione',
            dati.sessioni.map((s) => String(s.id)),
            (id) => dati.sessioni.find((s) => s.id === Number(id))?.nome ?? '',
          )}
        </div>
      )}
      <ul className="righe">
        {trovate.map((t) => (
          <li key={t.id}>
            <Link
              className="riga"
              to={t.stato === 'bozza' ? `/mercato/bozza/${t.id}` : `/mercato/${t.id}`}
              state={{ filtri: filtri.toString() }}
            >
              <Riga t={t} squadre={dati.squadre} />
            </Link>
          </li>
        ))}
        {trovate.length === 0 && (
          <li className="riga">
            {dati.trattative.length === 0
              ? 'Ancora nessuna trattativa.'
              : 'Nessuna trattativa con questi filtri.'}
          </li>
        )}
      </ul>
    </section>
  )
}

function Riga({ t, squadre }: { t: Trattativa; squadre: Map<number, string> }) {
  return (
    <>
      <span className="riga-testo">
        <strong>{riassunto(t)}</strong>
        <small>
          {squadre.get(t.proponente)}, {squadre.get(t.altra)}
          {t.stato !== 'bozza' && t.effetto_il && ` · effetto ${dataBreve(t.effetto_il)}`}
        </small>
      </span>
      <EtichettaStato t={t} />
    </>
  )
}
