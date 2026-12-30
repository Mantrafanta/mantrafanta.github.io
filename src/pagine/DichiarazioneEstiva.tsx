import { useCallback, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { useUtente } from '../accesso/sessione'
import { Avviso } from '../componenti/Avviso'
import { EtichettaDichiarazione } from '../componenti/EtichettaStato'
import { MostraEsito, StatoLettura } from '../componenti/Esito'
import { Ruoli } from '../componenti/Giocatore'
import { Icona } from '../componenti/Icona'
import { NumeriSlot } from '../componenti/NumeriSlot'
import { Pagina } from '../componenti/Pagina'
import { Passi } from '../componenti/Passi'
import { malus, RiepilogoDichiarazione } from '../componenti/RiepilogoDichiarazione'
import { useAzione, useDati } from '../dati'
import {
  contaScelte,
  creaDichiarazione,
  inviaDichiarazione,
  leggiEstiva,
  ritiraDichiarazione,
  salvaDichiarazione,
  scelteValide,
  type Candidato,
  type Come,
  type DatiEstiva,
  type Dichiarazione,
  type Scelte,
} from '../dichiarazioni'
import { dataOra, numero } from '../formato'
import { useSalvataggio } from '../salvataggio'
import { useSchermoLargo } from '../schermo'
import { postiLiberi } from '../slot'

export function DichiarazioneEstiva() {
  const { squadra } = useUtente()
  return (
    <>
      <Link className="indietro" to="/altro/contratti">
        <Icona nome="indietro" lato={18} /> Contratti e conferme
      </Link>
      <Pagina titolo="Dichiarazione estiva">
        {squadra ? (
          <Lettura squadra={squadra.id} />
        ) : (
          <div className="scheda">Non sei presidente di nessuna squadra.</div>
        )}
      </Pagina>
    </>
  )
}

function Lettura({ squadra }: { squadra: number }) {
  const leggi = useCallback(() => leggiEstiva(squadra), [squadra])
  const { dati, errore, carica } = useDati(leggi)
  if (dati === undefined) return <StatoLettura errore={errore} carica={carica} />
  if (!dati)
    return (
      <div className="scheda">
        Le dichiarazioni non sono aperte: il termine lo fissa il Triumvirato, prima dell’asta.
      </div>
    )
  const d = dati.dichiarazione
  if (!d) return <Inizio dati={dati} carica={carica} />
  if (d.stato === 'bozza')
    return <Modulo key={`${d.id}-${d.inviata_il}`} dati={dati} bozza={d} carica={carica} />
  return <Inviata dati={dati} d={d} carica={carica} />
}

function Inizio({ dati, carica }: { dati: DatiEstiva; carica: () => Promise<unknown> }) {
  const { attesa, esito, esegui } = useAzione(carica)
  return (
    <div className="scheda">
      <p>
        Indichi chi resta nella stagione {dati.stagione.nome}: contratti in corso, conferme,
        acquisti estivi e U21. Gli altri tornano disponibili all’asta.
      </p>
      <p>Si invia entro il {dataOra(dati.stagione.dichiarazioni_al!)}.</p>
      <MostraEsito esito={esito} />
      <button
        className="pulsante"
        disabled={attesa}
        onClick={() =>
          void esegui(async () => {
            await creaDichiarazione()
            return {}
          })
        }
      >
        Comincia
      </button>
    </div>
  )
}

function Inviata(p: { dati: DatiEstiva; d: Dichiarazione; carica: () => Promise<unknown> }) {
  const { d } = p
  const { attesa, esito, esegui } = useAzione(p.carica)
  return (
    <>
      <p className="sottotitolo">
        Stagione {p.dati.stagione.nome} <EtichettaDichiarazione stato={d.stato} />
      </p>
      {d.stato === 'respinta' && (
        <Avviso tono="errore" titolo="Il Triumvirato l’ha respinta">
          {d.motivo}
        </Avviso>
      )}
      {d.stato === 'inviata' && (
        <Avviso tono="info" titolo="Aspetta il Triumvirato">
          Finché non è approvata la vedete solo tu e loro.
        </Avviso>
      )}
      <RiepilogoDichiarazione
        giocatori={d.giocatori}
        obiettivo={d.obiettivo}
        regole={p.dati.regole}
      />
      <MostraEsito esito={esito} />
      {d.stato === 'approvata' ? (
        <p className="nota">Per cambiarla deve riaprirla il Triumvirato.</p>
      ) : (
        <div className="azioni conferma">
          <button
            className="pulsante secondario"
            disabled={attesa}
            onClick={() =>
              void esegui(async () => {
                await ritiraDichiarazione(d.id)
                return {}
              })
            }
          >
            {d.stato === 'respinta' ? 'Modifica' : 'Ritira e modifica'}
          </button>
        </div>
      )}
    </>
  )
}

const PASSI = [
  'contratti',
  'conferme',
  'acquisti estivi e U21',
  'obiettivo dirigenza',
  'riepilogo',
] as const

function Modulo(p: { dati: DatiEstiva; bozza: Dichiarazione; carica: () => Promise<unknown> }) {
  const { stagione, regole, candidati } = p.dati
  const { id, squadra } = p.bozza
  const [s, setS] = useState<Scelte>(() => scelteValide(p.bozza, candidati))
  const [passo, setPasso] = useState(1)
  const largo = useSchermoLargo()
  const scrivi = useCallback((x: Scelte) => salvaDichiarazione(id, x), [id])
  const { salva, errore } = useSalvataggio(s, scrivi)
  const { attesa, esito, esegui } = useAzione(p.carica)
  const conteggio = contaScelte(regole, candidati, s.come, stagione.coppa === squadra)
  const persi = p.bozza.giocatori.filter((g) => !candidati.some((c) => c.giocatore === g.giocatore))
  const passaA = (n: number) => {
    setPasso(n)
    window.scrollTo(0, 0)
  }
  const scegli = (g: number, come: Come) =>
    setS((prima) => {
      const { [g]: era, ...altri } = prima.come
      return { ...prima, come: era === come ? altri : { ...altri, [g]: come } }
    })

  const sotto = candidati.filter((c) => c.contratto_anni)
  const u21 = candidati.filter((c) => c.u21 && !c.contratto_anni)
  const estivi = candidati.filter((c) => c.estivo && !c.u21)
  const confermabili = candidati.filter((c) => !c.contratto_anni && !c.estivo && !c.u21)
  const daVerificare = candidati.filter((c) => c.u21 === null && !c.contratto_anni && !c.estivo)
  const scelti = [
    ...sotto.map((c) => ({ ...c, come: 'contratto' as const, importo: null })),
    ...candidati.flatMap((c) => {
      const come = s.come[c.giocatore]
      return come ? [{ ...c, come, importo: come === 'conferma' ? c.conferma : null }] : []
    }),
  ]
  const riga = (come: Come, si: string, no: string, nota: (c: Candidato) => string) =>
    function Scelta(c: Candidato) {
      const vietato = come === 'conferma' ? c.conferma_no : null
      return (
        <Riga key={c.giocatore} c={c} nota={vietato ?? nota(c)}>
          {vietato ? (
            <span className="etichetta">Non si può</span>
          ) : (
            <Interruttore
              nome={c.nome}
              scelto={s.come[c.giocatore] === come}
              si={si}
              no={no}
              cambia={() => scegli(c.giocatore, come)}
            />
          )}
        </Riga>
      )
    }
  const fvm = (c: Candidato) =>
    `FVM: giugno ${c.fvm_giugno ?? 'da caricare'}, agosto ${c.fvm_agosto ?? 'da caricare'}`

  const passi: ReactNode[] = [
    <section key="contratti">
      <h2>Contratti in corso</h2>
      <ul className="righe">
        {sotto.map((c) => (
          <Riga key={c.giocatore} c={c} nota={`Prezzo ${numero(c.prezzo)}`}>
            <span className="etichetta tono-ok">{c.contratto_anni} ANNI</span>
          </Riga>
        ))}
        {sotto.length === 0 && <li className="riga">Nessun contratto.</li>}
      </ul>
      <p className="nota">
        Contano da soli, con la durata che hanno nella stagione {stagione.nome}. Quelli nuovi si
        dichiarano dopo l’asta. Per liberare un posto c’è lo{' '}
        <Link to="/altro/svincoli">svincolo</Link>.
      </p>
    </section>,
    <section key="conferme">
      <h2>Conferme</h2>
      <ul className="righe">
        {confermabili.map(
          riga(
            'conferma',
            'Confermato',
            'Conferma',
            (c) => `Prezzo ${numero(c.prezzo)}, costa ${numero(c.conferma!)}`,
          ),
        )}
        {confermabili.length === 0 && <li className="riga">Nessun giocatore da confermare.</li>}
      </ul>
      <p className="nota">Ogni giocatore si conferma una volta sola. Il suo prezzo non cambia.</p>
    </section>,
    <section key="altri">
      <h2>Acquisti estivi</h2>
      <ul className="righe">
        {estivi.map(riga('estivo', 'Resta', 'Mantieni', (c) => `Prezzo ${numero(c.prezzo)}`))}
        {estivi.length === 0 && <li className="riga">Nessun acquisto estivo.</li>}
      </ul>
      <h2>U21</h2>
      <ul className="righe">
        {u21.map(riga('u21', 'Resta', 'Mantieni', fvm))}
        {u21.length === 0 && <li className="riga">Nessun U21.</li>}
      </ul>
      <p className="nota">
        Un U21 mantenuto prende il FVM di agosto. Uno non mantenuto si svincola senza penale.
      </p>
      {daVerificare.length > 0 && (
        <details>
          <summary className="riga">
            <span className="riga-testo">
              Età da verificare
              <small>Manca la data di nascita: decide il Triumvirato</small>
            </span>
            <strong>{daVerificare.length}</strong>
          </summary>
          <ul className="righe">{daVerificare.map(riga('u21', 'Resta', 'È un U21', fvm))}</ul>
        </details>
      )}
    </section>,
    <section key="obiettivo">
      <h2>Obiettivo dirigenza</h2>
      <ul className="righe">
        {[null, 1, 2, 3, 4, 5].map((n) => (
          <li key={n}>
            <label className="spunta">
              <input
                type="radio"
                name="obiettivo"
                checked={s.obiettivo === n}
                onChange={() => setS((prima) => ({ ...prima, obiettivo: n }))}
              />
              <span>
                <strong>
                  {n ? `${n}° posto: +${regole.bonus[n - 1]} cr` : 'Nessun obiettivo'}
                </strong>
                <small>
                  {n
                    ? `Se non lo raggiungi restituisci ${numero(malus(regole, n))} cr`
                    : 'Né bonus né penale'}
                </small>
              </span>
            </label>
          </li>
        ))}
      </ul>
    </section>,
    <section key="riepilogo">
      <h2>Riepilogo</h2>
      <RiepilogoDichiarazione giocatori={scelti} obiettivo={s.obiettivo} regole={regole} />
      <MostraEsito esito={esito} />
      <button
        className="pulsante largo conferma"
        disabled={attesa || conteggio.problemi.length > 0}
        onClick={() =>
          void esegui(async () => {
            await salva()
            await inviaDichiarazione(id)
            window.scrollTo(0, 0)
            return {}
          })
        }
      >
        {conteggio.problemi.length > 0 ? 'Invia: prima rientra nei limiti' : 'Invia al Triumvirato'}
      </button>
      <p className="nota">
        Si può ritirare e correggere fino al {dataOra(stagione.dichiarazioni_al!)}. Chi non è qui
        torna disponibile all’asta.
      </p>
    </section>,
  ]

  return (
    <>
      {largo ? (
        <p className="sottotitolo">Stagione {stagione.nome}</p>
      ) : (
        <Passi passo={passo} di={PASSI.length} nome={PASSI[passo - 1]!} />
      )}
      {errore && (
        <Avviso tono="errore" titolo="Bozza non salvata">
          {errore}{' '}
          <button className="collegamento" onClick={() => void salva().catch(() => {})}>
            Riprova
          </button>
        </Avviso>
      )}
      {p.bozza.motivo && (
        <Avviso titolo="Da rivedere, secondo il Triumvirato">{p.bozza.motivo}</Avviso>
      )}
      {persi.length > 0 && (
        <Avviso titolo="La rosa è cambiata">
          {persi.map((g) => g.nome).join(', ')}: non sarà più tuo il giorno dell’asta.
        </Avviso>
      )}
      <NumeriSlot
        voci={[
          ['Contratti', conteggio.contratti, regole.slot_ordinari],
          [
            'Conferme',
            Object.values(s.come).filter((c) => c === 'conferma').length,
            regole.slot_extra,
          ],
          ['Totale', conteggio.totale, conteggio.massimo],
        ]}
      />
      {conteggio.problemi.length > 0 ? (
        <Avviso tono="errore" titolo="Fuori limite" regola="12.1">
          {conteggio.problemi.join('. ')}.
        </Avviso>
      ) : (
        <p className="nota">{postiLiberi(conteggio)}</p>
      )}
      {largo ? (
        <div className="colonne">
          <div>{passi.slice(0, -1)}</div>
          <div className="riepilogo-fisso">{passi.at(-1)}</div>
        </div>
      ) : (
        <>
          {passi[passo - 1]}
          <div className="azioni conferma">
            {passo > 1 && (
              <button className="pulsante secondario" onClick={() => passaA(passo - 1)}>
                Indietro
              </button>
            )}
            {passo < PASSI.length && (
              <button className="pulsante" onClick={() => passaA(passo + 1)}>
                Avanti
              </button>
            )}
          </div>
        </>
      )}
      <small className="nota">La bozza si salva da sola e la vedi solo tu.</small>
    </>
  )
}

function Riga(p: { c: Candidato; nota: string; children: ReactNode }) {
  return (
    <li className="riga">
      <Ruoli ruoli={p.c.ruoli} />
      <span className="riga-testo">
        <strong>{p.c.nome}</strong>
        <small>{p.nota}</small>
      </span>
      {p.children}
    </li>
  )
}

function Interruttore(p: {
  nome: string
  scelto: boolean
  si: string
  no: string
  cambia: () => void
}) {
  return (
    <button
      className="pulsante secondario breve"
      aria-pressed={p.scelto}
      aria-label={`${p.scelto ? p.si : p.no}: ${p.nome}`}
      onClick={p.cambia}
    >
      {p.scelto ? p.si : p.no}
    </button>
  )
}
