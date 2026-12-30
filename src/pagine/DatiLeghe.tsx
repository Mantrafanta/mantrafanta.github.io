import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import {
  annullaDati,
  confermaDati,
  creditiDaDati,
  daRiportare,
  leggiDatiLeghe,
  NOMI_CAUSALI,
  salvaCrediti,
  type DatiLeghe as Dati,
  type Momento,
  type Numeri,
} from '../datiLeghe'
import { Avviso } from '../componenti/Avviso'
import { Campo } from '../componenti/Campo'
import { ConMotivo } from '../componenti/ConMotivo'
import { MostraEsito, StatoLettura } from '../componenti/Esito'
import { useAzione, useDati } from '../dati'
import { conSegno, dataEstesa, numero } from '../formato'
import { oggi } from '../prestiti'
import { SoloAdmin } from './SoloAdmin'

export function DatiLeghe() {
  return (
    <SoloAdmin titolo="Dati da Leghe">
      <Contenuto />
    </SoloAdmin>
  )
}

function Contenuto() {
  const { dati, errore, carica } = useDati(leggiDatiLeghe)
  // Da maggio in poi serve la parte di fine stagione.
  const [scelto, setScelto] = useState<Momento>()
  if (!dati) return <StatoLettura errore={errore} carica={carica} />
  const momento: Momento =
    scelto ?? (oggi() >= `${dati.stagione.anno + 1}-05-01` ? 'giugno' : 'gennaio')
  return (
    <>
      <div className="schede" role="group" aria-label="Momento della stagione">
        {(['gennaio', 'giugno'] as const).map((m) => (
          <button key={m} aria-pressed={momento === m} onClick={() => setScelto(m)}>
            {m === 'gennaio' ? 'Gennaio' : 'Fine stagione'}
          </button>
        ))}
      </div>
      {/* Con dati nuovi il modulo riparte da quelli. */}
      <Passi key={momento} dati={dati} momento={momento} carica={carica} />
    </>
  )
}

type Props = { dati: Dati; momento: Momento; carica: () => Promise<unknown> }

function Passi(p: Props) {
  const confermati = p.dati.confermati.some((c) => c.momento === p.momento)
  return (
    <div className="colonne">
      <section>
        <h2>{p.momento === 'gennaio' ? '1. Gol della prima parte' : '1. Dati di fine stagione'}</h2>
        {confermati ? <Confermati {...p} /> : <Modulo {...p} />}
      </section>
      <section>
        <h2>2. Crediti residui su Leghe</h2>
        {p.momento === 'giugno' && !confermati ? (
          <div className="scheda">
            Si leggono dopo aver confermato i dati di fine stagione e riportato i crediti su Leghe.
          </div>
        ) : (
          <Crediti {...p} />
        )}
      </section>
    </div>
  )
}

const nota = (voci: (readonly [keyof typeof NOMI_CAUSALI, number])[]) =>
  voci
    .filter(([, n]) => n !== 0)
    .map(([c, n]) => `${NOMI_CAUSALI[c]} ${conSegno(n)}`)
    .join(', ') || 'niente da riportare'
const somma = (voci: (readonly [unknown, number])[]) => voci.reduce((s, [, n]) => s + n, 0)

/** Ciò che è stato confermato e che cosa va scritto su Leghe per ogni squadra. */
function Confermati({ dati, momento, carica }: Props) {
  const righe = dati.confermati.filter((c) => c.momento === momento)
  return (
    <>
      <Avviso tono="ok" titolo={`Confermati il ${dataEstesa(righe[0]!.data)}`}>
        Riporta su Leghe questi crediti, poi leggi i saldi.
      </Avviso>
      <ul className="righe">
        {dati.squadre.map((s) => {
          const voci = daRiportare(dati, momento, s.id)
          const r = righe.find((x) => x.squadra === s.id)
          return (
            <li key={s.id} className="riga">
              <span className="riga-testo">
                <strong>{s.nome}</strong>
                <small>{nota(voci)}</small>
                {r?.a_mano && <small>Numeri inseriti a mano</small>}
              </span>
              <span className="riga-numero">
                <strong>{conSegno(somma(voci))}</strong>
              </span>
            </li>
          )
        })}
      </ul>
      <ConMotivo
        apri="Annulla la conferma"
        conferma="Sì, annulla"
        domanda="Che cosa c’è da correggere?"
        nota="I crediti nati da questi dati si annullano con movimenti contrari. Poi li confermi di nuovo."
        azione={(motivo) => annullaDati(momento, motivo)}
        carica={carica}
      />
    </>
  )
}

const CAMPI = {
  gol: 'Gol fatti',
  posizione: 'Posizione',
  pareggiate: 'Pareggi',
  perse: 'Sconfitte',
} as const
type Scritto = Record<keyof typeof CAMPI | 'gettoni' | 'obiettivo', string>
const intero = (s: string) => (s === '' ? null : Number(s))

function Modulo({ dati, momento, carica }: Props) {
  const giugno = momento === 'giugno'
  const file = dati.file.filter((f) => f.momento === momento)
  const [data, setData] = useState(oggi)
  const [scritti, setScritti] = useState<Record<number, Scritto>>(() =>
    Object.fromEntries(
      dati.squadre.map((s) => {
        const f = file.find((x) => x.squadra === s.id)
        const testo = (n: number | null | undefined) => String(n ?? '')
        return [
          s.id,
          {
            gol: testo(f?.gol),
            posizione: testo(f?.posizione),
            pareggiate: testo(f?.pareggiate),
            perse: testo(f?.perse),
            gettoni: '',
            obiettivo: testo(dati.obiettivi.find((o) => o.squadra === s.id)?.obiettivo),
          },
        ]
      }),
    ),
  )
  const [controllo, setControllo] = useState(false)
  const { attesa, esito, esegui } = useAzione(carica)
  const numeri: Numeri[] = dati.squadre.map((s) => {
    const x = scritti[s.id]!
    return {
      squadra: s.id,
      gol: Number(x.gol),
      posizione: giugno ? intero(x.posizione) : null,
      pareggiate: giugno ? intero(x.pareggiate) : null,
      perse: giugno ? intero(x.perse) : null,
      gettoni: giugno ? intero(x.gettoni) : null,
      obiettivo: giugno ? intero(x.obiettivo) : null,
    }
  })
  const nome = (id: number) => dati.squadre.find((s) => s.id === id)!.nome

  if (controllo) {
    return (
      <div>
        <p className="nota-pagina">Questi crediti verranno registrati con la data scelta.</p>
        <ul className="righe">
          {numeri
            .toSorted((a, b) => (a.posizione ?? 0) - (b.posizione ?? 0))
            .map((n) => {
              const c = creditiDaDati(dati, n)
              const voci = [
                ['gol', c.gol],
                ['dirigenza', c.dirigenza],
                ['gettoni', c.gettoni],
              ] as const
              return (
                <li key={n.squadra} className="riga">
                  <span className="riga-testo">
                    <strong>
                      {n.posizione && `${n.posizione}. `}
                      {nome(n.squadra)}
                    </strong>
                    <small>{nota([...voci])}</small>
                  </span>
                  <span className="riga-numero">
                    <strong>{conSegno(somma([...voci]))}</strong>
                  </span>
                </li>
              )
            })}
        </ul>
        <div className="esito-pagina">
          <MostraEsito esito={esito} />
        </div>
        <div className="azioni conferma">
          <button
            className="pulsante"
            disabled={attesa}
            onClick={() =>
              void esegui(async () => {
                await confermaDati(momento, data, numeri)
                return {}
              })
            }
          >
            Conferma
          </button>
          <button
            className="pulsante secondario"
            disabled={attesa}
            onClick={() => setControllo(false)}
          >
            Torna ai numeri
          </button>
        </div>
      </div>
    )
  }
  return (
    <form
      onSubmit={(e: FormEvent) => {
        e.preventDefault()
        setControllo(true)
      }}
    >
      {file.length > 0 ? (
        <p className="nota-pagina">
          Numeri presi dal file della classifica.{' '}
          {giugno && 'Aggiungi i gettoni usati e, se manca, l’obiettivo promesso alla dirigenza.'}
        </p>
      ) : (
        <Avviso tono="info" titolo="Manca il file della classifica">
          <Link to="/altro/importazione">Caricalo</Link> e troverai i numeri già scritti. Oppure
          inseriscili a mano da{' '}
          <a
            href="https://leghe.fantacalcio.it/mantrafanta/classifica"
            target="_blank"
            rel="noreferrer"
          >
            Leghe
          </a>
          .
        </Avviso>
      )}
      <ul className="righe">
        {dati.squadre.map((s) => {
          const x = scritti[s.id]!
          const cambia = (campo: Partial<Scritto>) =>
            setScritti({ ...scritti, [s.id]: { ...x, ...campo } })
          const dichiarato = dati.obiettivi.some((o) => o.squadra === s.id)
          // Se arrivano dal file si leggono in una riga, e si aprono solo per correggerli.
          const letti = file.some((f) => f.squadra === s.id)
          const classifica = (Object.keys(CAMPI) as (keyof typeof CAMPI)[])
            .filter((c) => giugno || c === 'gol')
            .map((c) => (
              <Campo
                key={c}
                etichetta={CAMPI[c]}
                type="number"
                inputMode="numeric"
                required
                min={c === 'posizione' ? 1 : 0}
                max={c === 'posizione' ? dati.squadre.length : undefined}
                step={1}
                value={x[c]}
                onChange={(e) => cambia({ [c]: e.target.value })}
              />
            ))
          return (
            <li key={s.id} className="squadra-dati" role="group" aria-label={s.nome}>
              <strong>{s.nome}</strong>
              {letti && giugno ? (
                <details>
                  <summary className="riga">
                    <span className="riga-testo">
                      <small>
                        {x.posizione}ª, {x.gol} gol, {x.pareggiate} pareggi, {x.perse} sconfitte
                      </small>
                    </span>
                  </summary>
                  <div className="quattro">{classifica}</div>
                </details>
              ) : (
                <div className="quattro">{classifica}</div>
              )}
              <div className="quattro">
                {giugno && (
                  <>
                    <Campo
                      etichetta="Gettoni usati"
                      type="number"
                      inputMode="numeric"
                      required
                      min={0}
                      max={dati.parametri.get('gettoni_max')}
                      step={1}
                      value={x.gettoni}
                      onChange={(e) => cambia({ gettoni: e.target.value })}
                    />
                    <Campo etichetta="Obiettivo">
                      {(comuni) => (
                        <select
                          {...comuni}
                          disabled={dichiarato}
                          value={x.obiettivo}
                          onChange={(e) => cambia({ obiettivo: e.target.value })}
                        >
                          <option value="">Nessuno</option>
                          {[1, 2, 3, 4, 5].map((n) => (
                            <option key={n} value={n}>
                              {n}° posto
                            </option>
                          ))}
                        </select>
                      )}
                    </Campo>
                  </>
                )}
              </div>
            </li>
          )
        })}
      </ul>
      <div className="conferma">
        <Campo
          etichetta="Data dei crediti"
          type="date"
          required
          max={oggi()}
          value={data}
          onChange={(e) => setData(e.target.value)}
        />
        <button className="pulsante largo">Controlla i crediti</button>
      </div>
    </form>
  )
}

function Crediti({ dati, momento, carica }: Props) {
  const letti = dati.crediti.filter((c) => c.momento === momento)
  const [scritti, setScritti] = useState<Record<number, string>>(() =>
    Object.fromEntries(letti.map((c) => [c.squadra, String(c.crediti)])),
  )
  const [data, setData] = useState(letti[0]?.letti_il ?? oggi())
  const { attesa, esito, esegui } = useAzione(carica)
  const totale = Object.values(scritti).reduce((s, x) => s + (Number(x) || 0), 0)
  return (
    <form
      onSubmit={(e: FormEvent) => {
        e.preventDefault()
        void esegui(async () => {
          await salvaCrediti(
            momento,
            data,
            dati.squadre.map((s) => ({ squadra: s.id, crediti: Number(scritti[s.id]) })),
          )
          return { fatto: 'Crediti salvati' }
        })
      }}
    >
      <p className="nota-pagina">
        {momento === 'gennaio'
          ? 'Leggili appena chiude il mercato invernale: servono per l’FPF di fine estate.'
          : 'Leggili tutti insieme, quando i crediti di giugno sono già su Leghe e prima dell’NBA.'}{' '}
        <a href="https://leghe.fantacalcio.it/mantrafanta/rose" target="_blank" rel="noreferrer">
          Apri Leghe
        </a>
      </p>
      <ul className="righe">
        {dati.squadre.map((s) => (
          <li key={s.id} className="parametro">
            <label htmlFor={`crediti-${s.id}`}>{s.nome}</label>
            <span className="valore">
              <input
                id={`crediti-${s.id}`}
                type="number"
                // La tastiera numerica dell'iPhone non ha il segno meno.
                inputMode="text"
                step={1}
                required
                value={scritti[s.id] ?? ''}
                onChange={(e) => setScritti({ ...scritti, [s.id]: e.target.value })}
              />
            </span>
          </li>
        ))}
        <li className="riga">
          <span className="riga-testo">
            <strong>Totale</strong>
          </span>
          <strong>{numero(totale)}</strong>
        </li>
      </ul>
      <div className="conferma">
        <Campo
          etichetta="Letti il"
          type="date"
          required
          max={oggi()}
          value={data}
          onChange={(e) => setData(e.target.value)}
        />
        <MostraEsito esito={esito} />
        <button className="pulsante largo" disabled={attesa}>
          {letti.length > 0 ? 'Salva di nuovo' : 'Salva i crediti'}
        </button>
      </div>
    </form>
  )
}
