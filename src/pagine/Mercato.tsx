import { Link } from 'react-router'
import { useUtente } from '../accesso/sessione'
import { StatoLettura } from '../componenti/Esito'
import { Icona } from '../componenti/Icona'
import { Pagina } from '../componenti/Pagina'
import { EtichettaSessione, StatoMercato } from '../componenti/StatoMercato'
import { useDati } from '../dati'
import { periodo, situazione, type SessioneMercato } from '../sessioni'
import { leggiMercato, riassunto, type DatiMercato } from '../trattative'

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
          {mia && situazione(dati.sessioni).aperta && (
            <Link className="pulsante largo" to="/mercato/nuova">
              Nuova trattativa
            </Link>
          )}
          <Bozze dati={dati} />
          <Sessioni dati={dati} />
        </>
      )}
    </Pagina>
  )
}

/** Non sono ancora in una sessione: ci entrano quando si propongono. Ognuno vede solo le sue. */
function Bozze({ dati }: { dati: DatiMercato }) {
  const bozze = dati.trattative.filter((t) => t.stato === 'bozza')
  if (bozze.length === 0) return null
  return (
    <section>
      <h2>Le tue bozze</h2>
      <ul className="righe">
        {bozze.map((t) => (
          <Voce
            key={t.id}
            a={`/mercato/bozza/${t.id}`}
            titolo={riassunto(t)}
            nota={`${dati.squadre.get(t.proponente)}, ${dati.squadre.get(t.altra)}`}
          />
        ))}
      </ul>
    </section>
  )
}

/** Le sessioni raggruppate per l'anno in cui iniziano, dalla più recente. */
function Sessioni({ dati }: { dati: DatiMercato }) {
  const proposte = dati.trattative.filter((t) => t.stato !== 'bozza')
  const quante = (sessione: number | null) => {
    const n = proposte.filter((t) => t.sessione === sessione).length
    return n === 0 ? 'nessuna trattativa' : n === 1 ? '1 trattativa' : `${n} trattative`
  }
  const anni = Map.groupBy(dati.sessioni, (s) => s.dal.slice(0, 4))
  const altre = proposte.some((t) => t.sessione === null)
  return (
    <>
      {[...anni].map(([anno, sessioni]) => (
        <section key={anno}>
          <h2>{anno}</h2>
          <ul className="righe">
            {sessioni.map((s) => (
              <Voce
                key={s.id}
                a={`/mercato/sessione/${s.id}`}
                titolo={s.nome}
                nota={`${periodo(s)}, ${quante(s.id)}`}
                sessione={s}
              />
            ))}
          </ul>
        </section>
      ))}
      {altre && (
        <section>
          <h2>Prima dell’app</h2>
          <ul className="righe">
            <Voce a="/mercato/sessione/altre" titolo="Senza sessione" nota={quante(null)} />
          </ul>
        </section>
      )}
      {anni.size === 0 && !altre && (
        <div className="scheda">Ancora nessuna sessione di mercato.</div>
      )}
    </>
  )
}

function Voce(p: { a: string; titolo: string; nota: string; sessione?: SessioneMercato }) {
  return (
    <li>
      <Link className="riga" to={p.a}>
        <span className="riga-testo">
          <strong>{p.titolo}</strong>
          <small>{p.nota}</small>
        </span>
        {p.sessione && <EtichettaSessione sessione={p.sessione} />}
        <Icona nome="avanti" lato={18} />
      </Link>
    </li>
  )
}
