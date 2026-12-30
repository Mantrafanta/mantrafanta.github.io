import { useEffect, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useUtente } from '../accesso/sessione'
import { Punti } from '../componenti/Avviso'
import { Campo } from '../componenti/Campo'
import { MostraEsito, StatoLettura } from '../componenti/Esito'
import { Icona } from '../componenti/Icona'
import { Pagina } from '../componenti/Pagina'
import { useAzione, useDati } from '../dati'
import { dataEstesa, numero } from '../formato'
import { ARGOMENTI, daMostrare, nomeUnita, type Argomento } from '../parametri'
import {
  cercaNelTesto,
  dividi,
  leggiRegolamento,
  numeroDi,
  salvaRegolamento,
  type Blocco,
  type Capitolo,
  type DatiRegolamento,
} from '../regolamento'
import { useSchermoLargo } from '../schermo'

export function Regolamento() {
  const { dati, errore, carica } = useDati(leggiRegolamento)
  return (
    <>
      <Link className="indietro" to="/altro">
        <Icona nome="indietro" lato={18} /> Altro
      </Link>
      <Pagina titolo="Regolamento">
        {dati ? (
          <Contenuto dati={dati} carica={carica} />
        ) : (
          <StatoLettura errore={errore} carica={carica} />
        )}
      </Pagina>
    </>
  )
}

const SCHEDE = { testo: 'Testo', valori: 'Valori applicati', differenze: 'Differenze' }

function Contenuto({ dati, carica }: { dati: DatiRegolamento; carica: () => Promise<unknown> }) {
  const { admin } = useUtente()
  const { stagioni } = dati.parametri
  const inCorso = stagioni.find((s) => s.stato === 'in_corso')!
  const [anno, setAnno] = useState(inCorso.anno)
  const [scheda, setScheda] = useState<keyof typeof SCHEDE>('testo')
  const [modifica, setModifica] = useState(false)
  // Finché una stagione non ha il suo, vale quello di prima.
  const regolamento = dati.regolamenti.find((r) => r.stagione <= anno)
  const stagione = stagioni.find((s) => s.anno === anno)!

  if (modifica)
    return (
      <Modifica
        titolo={stagione.nome}
        testo={regolamento?.testo ?? ''}
        differenze={regolamento?.differenze ?? ''}
        salva={(testo, differenze) => salvaRegolamento(anno, testo, differenze)}
        carica={carica}
        chiudi={() => setModifica(false)}
      />
    )
  return (
    <>
      <div className="schede" role="group" aria-label="Che cosa mostrare">
        {Object.entries(SCHEDE).map(([chiave, nome]) => (
          <button
            key={chiave}
            aria-pressed={scheda === chiave}
            onClick={() => setScheda(chiave as typeof scheda)}
          >
            {nome}
          </button>
        ))}
      </div>
      <div className="filtri">
        <select
          aria-label="Stagione"
          value={anno}
          onChange={(e) => setAnno(Number(e.target.value))}
        >
          {stagioni.map((s) => (
            <option key={s.anno} value={s.anno}>
              {s.nome}
            </option>
          ))}
        </select>
      </div>
      {scheda === 'valori' ? (
        <Valori dati={dati} anno={anno} />
      ) : !regolamento ? (
        <div className="scheda conferma">
          {admin
            ? 'Il testo non è ancora stato caricato.'
            : 'Il testo non è ancora stato caricato dall’admin.'}
        </div>
      ) : scheda === 'testo' ? (
        <Testo key={regolamento.stagione} testo={regolamento.testo} />
      ) : (
        <div className="scheda conferma">
          {regolamento.differenze ? (
            <Blocchi blocchi={dividi(regolamento.differenze).flatMap((c) => c.blocchi)} />
          ) : (
            'L’app segue il testo del regolamento, senza differenze note.'
          )}
        </div>
      )}
      {scheda !== 'valori' && regolamento && (
        <p className="nota">
          {regolamento.stagione !== anno && 'È ancora quello della stagione precedente. '}
          Aggiornato il {dataEstesa(regolamento.aggiornato_il)}.
        </p>
      )}
      {admin && scheda !== 'valori' && stagione.stato !== 'chiusa' && (
        <button className="pulsante secondario conferma" onClick={() => setModifica(true)}>
          {regolamento ? 'Modifica il testo' : 'Carica il testo'}
        </button>
      )}
    </>
  )
}

/** Capitoli da aprire sul telefono; sul computer l'indice resta a sinistra. */
function Testo({ testo }: { testo: string }) {
  const largo = useSchermoLargo()
  const [ricerca, setRicerca] = useSearchParams()
  const [cerca, setCerca] = useState('')
  const punto = ricerca.get('punto') ?? ''
  const capitoli = dividi(testo)
  const aperto =
    capitoli.find((c) => c.numero && c.numero === punto.split('.')[0]) ??
    (largo ? capitoli[0] : undefined)
  const apri = (p: string) => {
    setCerca('')
    setRicerca(p ? { punto: p } : {}, { replace: true })
  }

  // Il capitolo compare in questo stesso disegno: poi si scorre fino al punto.
  useEffect(() => {
    if (!punto) return
    const riga =
      document.getElementById(`punto-${punto}`) ??
      document.getElementById(`punto-${punto.split('.')[0]}`)
    riga?.scrollIntoView?.({ block: 'start' })
  }, [punto])

  return (
    <>
      <input
        type="search"
        className="cerca conferma"
        aria-label="Cerca nel regolamento"
        placeholder="Cerca nel regolamento"
        value={cerca}
        onChange={(e) => setCerca(e.target.value)}
      />
      {cerca.trim().length > 1 ? (
        <Trovati capitoli={capitoli} cerca={cerca} apri={apri} />
      ) : (
        <div className="regolamento">
          <nav aria-label="Capitoli" className="righe">
            {capitoli.map((c) => (
              <button
                key={c.titolo}
                className="riga riga-pulsante"
                aria-current={c === aperto ? 'true' : undefined}
                onClick={() => apri(c.numero)}
              >
                {c.titolo}
              </button>
            ))}
          </nav>
          <div>
            {capitoli.map((c) => (
              <details
                key={c.titolo}
                id={c.numero ? `punto-${c.numero}` : undefined}
                className="capitolo righe"
                data-scelto={c === aperto || undefined}
                open={c === aperto}
              >
                <summary className="riga">
                  <span className="riga-testo">
                    <strong>{c.titolo}</strong>
                  </span>
                </summary>
                <Blocchi blocchi={c.blocchi} />
              </details>
            ))}
          </div>
        </div>
      )}
    </>
  )
}

function Trovati(p: { capitoli: Capitolo[]; cerca: string; apri: (punto: string) => void }) {
  const trovati = cercaNelTesto(p.capitoli, p.cerca)
  if (trovati.length === 0) return <div className="scheda">Nessun punto con queste parole.</div>
  return (
    <ul className="righe">
      {trovati.slice(0, 40).map((t, i) => (
        <li key={i}>
          <button
            className="riga riga-pulsante"
            onClick={() => p.apri(numeroDi(t.punto) || t.capitolo.numero)}
          >
            <span className="riga-testo">
              <strong>{t.punto}</strong>
              {t.testo !== t.punto && <small>{t.testo}</small>}
            </span>
          </button>
        </li>
      ))}
    </ul>
  )
}

function Blocchi({ blocchi }: { blocchi: Blocco[] }) {
  return (
    <div className="testo-regolamento">
      {blocchi.map((b, i) =>
        b.tipo === 'punto' ? (
          <h3 key={i} id={numeroDi(b.testo) ? `punto-${numeroDi(b.testo)}` : undefined}>
            {b.testo}
          </h3>
        ) : b.tipo === 'testo' ? (
          <p key={i}>{b.testo}</p>
        ) : b.tipo === 'elenco' ? (
          <ul key={i}>
            {b.voci.map((v, n) => (
              <li key={n}>{v}</li>
            ))}
          </ul>
        ) : (
          <div key={i} className="tabella">
            <table>
              <thead>
                <tr>
                  {b.righe[0]!.map((c, n) => (
                    <th key={n} scope="col">
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {b.righe.slice(1).map((r, n) => (
                  <tr key={n}>
                    {r.map((c, m) => (
                      <td key={m}>{c}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ),
      )}
    </div>
  )
}

/** Gli stessi parametri che usano i calcoli. */
function Valori({ dati, anno }: { dati: DatiRegolamento; anno: number }) {
  const { definizioni, valori } = dati.parametri
  const valore = (chiave: string) =>
    valori.find((v) => v.stagione === anno && v.chiave === chiave)?.valore
  return (
    <>
      <p className="nota-pagina conferma">
        I valori con cui l’app fa i calcoli. Li cambia l’admin, e ogni cambio resta nel registro.
      </p>
      <div className="affianca">
        {Object.entries(ARGOMENTI).map(([argomento, nome]) => (
          <section key={argomento}>
            <h2>{nome}</h2>
            <ul className="righe">
              {definizioni
                .filter((d) => d.argomento === (argomento as Argomento))
                .map((d) => {
                  const v = valore(d.chiave)
                  return (
                    <li key={d.chiave} className="riga">
                      <span className="riga-testo">
                        {d.nome}
                        {d.regola && (
                          <small>
                            Punto <Punti regola={d.regola} />
                          </small>
                        )}
                      </span>
                      <span className="riga-numero">
                        <strong>{v === undefined ? '–' : numero(daMostrare(d, v))}</strong>
                        <small>{nomeUnita(d)}</small>
                      </span>
                    </li>
                  )
                })}
            </ul>
          </section>
        ))}
      </div>
    </>
  )
}

function Modifica(p: {
  titolo: string
  testo: string
  differenze: string
  salva: (testo: string, differenze: string) => Promise<unknown>
  carica: () => Promise<unknown>
  chiudi: () => void
}) {
  const [testo, setTesto] = useState(p.testo)
  const [differenze, setDifferenze] = useState(p.differenze)
  const { attesa, esito, esegui } = useAzione(p.carica)
  async function salva(e: FormEvent) {
    e.preventDefault()
    const riuscito = await esegui(async () => {
      await p.salva(testo, differenze)
      return {}
    })
    if (riuscito) p.chiudi()
  }
  return (
    <form onSubmit={(e) => void salva(e)}>
      <p className="nota-pagina">
        Stagione {p.titolo}. Comincia la riga con «# » per un capitolo, «## » per un punto, «- » per
        un elenco e «| » per una tabella, con le celle divise da «|».
      </p>
      <Campo etichetta="Testo">
        {(comuni) => (
          <textarea
            {...comuni}
            rows={20}
            required
            value={testo}
            onChange={(e) => setTesto(e.target.value)}
          />
        )}
      </Campo>
      <Campo etichetta="Differenze note tra il testo e l’app" nota="Facoltative">
        {(comuni) => (
          <textarea
            {...comuni}
            rows={6}
            value={differenze}
            onChange={(e) => setDifferenze(e.target.value)}
          />
        )}
      </Campo>
      <MostraEsito esito={esito} />
      <div className="azioni">
        <button className="pulsante" disabled={attesa}>
          Salva per tutti
        </button>
        <button type="button" className="pulsante secondario" onClick={p.chiudi}>
          Lascia com’era
        </button>
      </div>
    </form>
  )
}
