import { useState, type FormEvent } from 'react'
import { useAggiornaSessione } from '../accesso/sessione'
import { Avviso } from '../componenti/Avviso'
import { Campo } from '../componenti/Campo'
import { MostraEsito, StatoLettura } from '../componenti/Esito'
import { useAzione, useDati } from '../dati'
import {
  aggiungiNome,
  ARGOMENTI,
  daMostrare,
  daSalvare,
  leggiParametri,
  modificaParametri,
  nomeUnita,
  preparaStagione,
  rinominaSquadra,
  togliNome,
  type Argomento,
  type DatiParametri,
  type Definizione,
  type SquadraConNomi,
  type Stagione,
} from '../parametri'
import { SoloAdmin } from './SoloAdmin'

const STATI: Record<Stagione['stato'], string> = {
  preparazione: 'in preparazione',
  in_corso: 'in corso',
  chiusa: 'chiusa',
}
const nomeStagione = (s: Stagione) => `${s.nome}, ${STATI[s.stato]}`

export function Parametri() {
  return (
    <SoloAdmin titolo="Parametri">
      <Gestione />
    </SoloAdmin>
  )
}

function Gestione() {
  const { dati, errore, carica } = useDati(leggiParametri)
  const [anno, setAnno] = useState<number>()
  // Stanno qui perché cambiando scheda o stagione non vadano perse.
  const [scritti, setScritti] = useState<Record<number, Scritti>>({})
  const [scheda, setScheda] = useState<Argomento | 'squadre'>('rose')
  if (!dati) return <StatoLettura errore={errore} carica={carica} />

  const stagione =
    dati.stagioni.find((s) => s.anno === anno) ??
    dati.stagioni.find((s) => s.stato === 'in_corso') ??
    dati.stagioni.at(-1)!
  return (
    <>
      {errore && <StatoLettura errore={errore} carica={carica} />}
      <div className="schede" role="group" aria-label="Argomento">
        {[...Object.entries(ARGOMENTI), ['squadre', 'Nomi delle squadre']].map(([chiave, nome]) => (
          <button
            key={chiave}
            aria-pressed={scheda === chiave}
            onClick={() => setScheda(chiave as typeof scheda)}
          >
            {nome}
          </button>
        ))}
      </div>
      {scheda === 'squadre' ? (
        <Squadre squadre={dati.squadre} carica={carica} />
      ) : (
        <>
          <Campo etichetta="Stagione">
            {(comuni) => (
              <select
                {...comuni}
                value={stagione.anno}
                onChange={(e) => setAnno(Number(e.target.value))}
              >
                {dati.stagioni.map((s) => (
                  <option key={s.anno} value={s.anno}>
                    {nomeStagione(s)}
                  </option>
                ))}
              </select>
            )}
          </Campo>
          <Valori
            key={stagione.anno}
            dati={dati}
            stagione={stagione}
            argomento={scheda}
            scritti={scritti[stagione.anno] ?? {}}
            scrivi={(valori) => setScritti({ ...scritti, [stagione.anno]: valori })}
            carica={carica}
          />
          <NuovaStagione stagioni={dati.stagioni} carica={carica} apri={setAnno} />
        </>
      )}
    </>
  )
}

/** Valori cambiati e non ancora salvati. */
type Scritti = Record<string, string>
type Carica = { carica: () => Promise<unknown> }

function Valori(
  p: {
    dati: DatiParametri
    stagione: Stagione
    argomento: Argomento
    scritti: Scritti
    scrivi: (valori: Scritti) => void
  } & Carica,
) {
  const { dati, stagione, scritti, scrivi } = p
  const [motivo, setMotivo] = useState('')
  // Finché si modifica la barra resta bassa, per non coprire i valori.
  const [conferma, setConferma] = useState(false)
  const { attesa, esito, esegui } = useAzione(p.carica)

  const valore = (anno: number, d: Definizione) => {
    const v = dati.valori.find((x) => x.stagione === anno && x.chiave === d.chiave)
    return v && daMostrare(d, v.valore)
  }
  const definizioni = dati.definizioni.filter((d) => d.argomento === p.argomento)
  const cambiati = dati.definizioni.filter((d) => {
    const s = scritti[d.chiave]
    return s !== undefined && (s === '' || Number(s) !== valore(stagione.anno, d))
  })
  const chiusa = stagione.stato === 'chiusa'
  const chiediMotivo = stagione.stato === 'in_corso'
  const precedente = dati.stagioni.find((s) => s.anno === stagione.anno - 1)

  async function salva(e: FormEvent) {
    e.preventDefault()
    if (chiediMotivo && !conferma) return setConferma(true)
    const riuscito = await esegui(async () => {
      await modificaParametri(
        stagione.anno,
        Object.fromEntries(
          cambiati.map((d) => [
            d.chiave,
            scritti[d.chiave] === '' ? null : daSalvare(d, scritti[d.chiave]!),
          ]),
        ),
        motivo,
      )
      return { fatto: 'Modifiche salvate' }
    })
    if (riuscito) {
      scrivi({})
      setMotivo('')
      setConferma(false)
    }
  }

  return (
    <form onSubmit={(e) => void salva(e)}>
      {chiusa && (
        <Avviso tono="info" titolo="Stagione chiusa">
          I suoi valori si possono solo consultare.
        </Avviso>
      )}
      <ul className="righe">
        {definizioni.map((d) => {
          const attuale = valore(stagione.anno, d)
          const prima = precedente && valore(precedente.anno, d)
          const passo = daMostrare(d, d.passo)
          return (
            <li key={d.chiave} className="parametro">
              <label htmlFor={d.chiave}>
                {d.nome}
                <small>
                  {[
                    nomeUnita(d),
                    d.regola && `regolamento ${d.regola}`,
                    prima !== undefined &&
                      prima !== attuale &&
                      `${precedente!.nome}: ${prima.toLocaleString('it-IT')}`,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </small>
              </label>
              <span className="valore">
                <input
                  id={d.chiave}
                  type="number"
                  // La tastiera numerica dell'iPhone non ha il segno meno.
                  inputMode={d.minimo < 0 ? 'text' : 'decimal'}
                  min={daMostrare(d, d.minimo)}
                  max={daMostrare(d, d.massimo)}
                  step={passo}
                  required
                  disabled={chiusa}
                  data-cambiato={cambiati.includes(d) || undefined}
                  value={scritti[d.chiave] ?? attuale ?? ''}
                  onChange={(e) => {
                    setConferma(false)
                    scrivi({ ...scritti, [d.chiave]: e.target.value })
                  }}
                />
              </span>
            </li>
          )
        })}
      </ul>
      {cambiati.length > 0 && (
        <div className="scheda salvataggio">
          <strong>
            {cambiati.length === 1 ? '1 valore cambiato' : `${cambiati.length} valori cambiati`}
          </strong>
          {conferma && <p>{cambiati.map((d) => d.nome).join(', ')}</p>}
          {chiediMotivo && conferma && (
            <Campo
              etichetta="Perché cambi?"
              nota="La stagione è già iniziata: il motivo resta nel registro."
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              required
            />
          )}
          <div className="azioni">
            {chiediMotivo && !conferma ? (
              // La chiave evita che lo stesso pulsante, appena premuto, invii già il modulo.
              <button
                key="continua"
                type="button"
                className="pulsante"
                onClick={() => setConferma(true)}
              >
                Continua
              </button>
            ) : (
              <button key="salva" className="pulsante" disabled={attesa}>
                {attesa ? 'Un momento…' : 'Salva'}
              </button>
            )}
            <button
              type="button"
              className="pulsante secondario"
              onClick={() => {
                scrivi({})
                setConferma(false)
              }}
            >
              Annulla
            </button>
          </div>
          {esito.errore && conferma === chiediMotivo && <MostraEsito esito={esito} />}
        </div>
      )}
      {esito.fatto && (
        <div className="esito-pagina">
          <MostraEsito esito={esito} />
        </div>
      )}
    </form>
  )
}

function NuovaStagione(p: { stagioni: Stagione[]; apri: (anno: number) => void } & Carica) {
  const { attesa, esito, esegui } = useAzione(p.carica)
  const ultima = p.stagioni.at(-1)!
  if (ultima.stato === 'preparazione') return null
  return (
    <section>
      <h2>Prossima stagione</h2>
      <div className="scheda">
        <p>Parte con gli stessi valori della {ultima.nome}, poi li cambi quando vuoi.</p>
        <button
          className="pulsante secondario"
          disabled={attesa}
          onClick={() =>
            void esegui(async () => {
              p.apri(await preparaStagione())
              return {}
            })
          }
        >
          Prepara la nuova stagione
        </button>
        <MostraEsito esito={esito} />
      </div>
    </section>
  )
}

function Squadre({ squadre, carica }: { squadre: SquadraConNomi[] } & Carica) {
  const aggiornaSessione = useAggiornaSessione()
  // Il nome della propria squadra compare anche in Home.
  const ricarica = () => Promise.all([carica(), aggiornaSessione()])
  return (
    <>
      <p className="nota-pagina">
        Quando carichi un file, ogni squadra viene riconosciuta da uno di questi nomi. Maiuscole,
        accenti e punti non contano.
      </p>
      <ul className="righe">
        {squadre.map((s) => (
          <RigaSquadra key={s.id} squadra={s} carica={ricarica} />
        ))}
      </ul>
    </>
  )
}

function RigaSquadra({ squadra, carica }: { squadra: SquadraConNomi } & Carica) {
  const { attesa, esito, esegui } = useAzione(carica)
  const altri = squadra.nomi.filter((n) => n.nome !== squadra.nome)

  function invia(e: FormEvent<HTMLFormElement>, azione: (nome: string) => Promise<string>) {
    e.preventDefault()
    const modulo = e.currentTarget
    const nome = String(new FormData(modulo).get('nome')).trim()
    void esegui(async () => ({ fatto: await azione(nome) })).then((riuscito) => {
      if (riuscito) modulo.reset()
    })
  }

  return (
    <li>
      <details>
        <summary className="riga">
          <span className="riga-testo">
            <strong>{squadra.nome}</strong>
            <small>
              {altri.length === 0
                ? 'Nessun altro nome'
                : altri.length === 1
                  ? '1 altro nome'
                  : `${altri.length} altri nomi`}
            </small>
          </span>
        </summary>
        <div className="dettaglio">
          <MostraEsito esito={esito} />
          <form
            onSubmit={(e) =>
              invia(e, async (nome) => {
                await rinominaSquadra(squadra.id, nome)
                return 'Nome cambiato'
              })
            }
          >
            <Campo
              key={squadra.nome}
              etichetta="Nome attuale"
              name="nome"
              defaultValue={squadra.nome}
              nota="Se lo cambi, quello di prima resta tra i nomi riconosciuti."
              required
            />
            <button className="pulsante secondario" disabled={attesa}>
              Cambia nome
            </button>
          </form>
          {altri.length > 0 && (
            <ul className="nomi" aria-label={`Altri nomi di ${squadra.nome}`}>
              {altri.map((n) => (
                <li key={n.id}>
                  {n.nome}
                  <button
                    className="collegamento"
                    aria-label={`Togli ${n.nome}`}
                    disabled={attesa}
                    onClick={() =>
                      void esegui(async () => {
                        await togliNome(n.id)
                        return { fatto: `Tolto: ${n.nome}` }
                      })
                    }
                  >
                    Togli
                  </button>
                </li>
              ))}
            </ul>
          )}
          <form
            onSubmit={(e) =>
              invia(e, async (nome) => {
                await aggiungiNome(squadra.id, nome)
                return `Aggiunto: ${nome}`
              })
            }
          >
            <Campo etichetta="Altro nome usato nei file" name="nome" required />
            <button className="pulsante secondario" disabled={attesa}>
              Aggiungi
            </button>
          </form>
        </div>
      </details>
    </li>
  )
}
