import { useState, type FormEvent } from 'react'
import {
  correggi,
  crediti,
  eMulta,
  giaAssegnate,
  inserisci,
  leggiBonus,
  VOCI,
  type DatiBonus,
  type Movimento,
  type Voce,
} from '../bonus'
import { Avviso } from '../componenti/Avviso'
import { Campo } from '../componenti/Campo'
import { MostraEsito, StatoLettura } from '../componenti/Esito'
import { Spunta } from '../componenti/Spunta'
import { useAzione, useDati } from '../dati'
import { conSegno, dataBreve } from '../formato'
import { oggi } from '../prestiti'
import { SoloAdmin } from './SoloAdmin'

export function Bonus() {
  return (
    <SoloAdmin titolo="Bonus e rettifiche">
      <Contenuto />
    </SoloAdmin>
  )
}

type Carica = { carica: () => Promise<unknown> }

function Contenuto() {
  const { dati, errore, carica } = useDati(leggiBonus)
  // Cambia dopo ogni inserimento riuscito: il modulo riparte vuoto.
  const [giro, setGiro] = useState(0)
  const { attesa, esito, esegui } = useAzione(carica)
  if (!dati) return <StatoLettura errore={errore} carica={carica} />
  return (
    <>
      <p className="nota-pagina">
        Li vedono tutti, con la motivazione. Il saldo resta quello di Leghe: ricordati di riportarli
        lì.
      </p>
      <div className="colonne">
        <section>
          <h2>Nuova voce</h2>
          <Modulo
            key={giro}
            dati={dati}
            attesa={attesa}
            salva={(b) =>
              void esegui(async () => {
                await inserisci(b)
                return { fatto: 'Registrato' }
              }).then((fatto) => fatto && setGiro(giro + 1))
            }
          />
          <MostraEsito esito={esito} />
        </section>
        <section>
          <h2>Già inseriti nel {dati.stagione.nome}</h2>
          <Elenco dati={dati} carica={carica} />
        </section>
      </div>
    </>
  )
}

function Modulo(p: {
  dati: DatiBonus
  attesa: boolean
  salva: (b: Parameters<typeof inserisci>[0]) => void
}) {
  const { dati } = p
  const [voce, setVoce] = useState<Voce | ''>('')
  const [squadre, setSquadre] = useState<number[]>([])
  const [verso, setVerso] = useState('1')
  const [quanti, setQuanti] = useState('')
  const [data, setData] = useState(oggi)
  const [motivo, setMotivo] = useState('')
  const importo = Number(verso) * Number(quanti)
  const ripetute = voce
    ? squadre.flatMap((s) => {
        const volte = voce === 'rettifica' ? 0 : giaAssegnate(dati.movimenti, voce, s).length
        return volte ? [{ s, volte }] : []
      })
    : []
  const nome = (id: number) => dati.squadre.find((s) => s.id === id)!.nome
  return (
    <form
      className="scheda"
      onSubmit={(e: FormEvent) => {
        e.preventDefault()
        if (voce)
          p.salva({ voce, squadre, importo: voce === 'rettifica' ? importo : null, data, motivo })
      }}
    >
      <Campo etichetta="Voce">
        {(comuni) => (
          <select
            {...comuni}
            required
            value={voce}
            onChange={(e) => {
              setVoce(e.target.value as Voce | '')
              setSquadre([])
            }}
          >
            <option value="">Scegli</option>
            {Object.entries(VOCI).map(([v, { nome }]) => (
              <option key={v} value={v}>
                {nome}
              </option>
            ))}
          </select>
        )}
      </Campo>
      {voce && (
        <>
          {voce === 'rettifica' && (
            <div className="affiancati">
              <Campo etichetta="Che cosa fai">
                {(comuni) => (
                  <select {...comuni} value={verso} onChange={(e) => setVerso(e.target.value)}>
                    <option value="1">Aggiungi</option>
                    <option value="-1">Togli</option>
                  </select>
                )}
              </Campo>
              <Campo
                etichetta="Crediti"
                type="number"
                inputMode="numeric"
                min={1}
                step={1}
                required
                value={quanti}
                onChange={(e) => setQuanti(e.target.value)}
              />
            </div>
          )}
          <fieldset className="scheda">
            <legend>{voce === 'coppa_vittoria' ? 'Quale squadra' : 'Quali squadre'}</legend>
            {dati.squadre.map((s) => (
              <Spunta
                key={s.id}
                titolo={s.nome}
                nota={
                  voce === 'rettifica' ? undefined : `${conSegno(crediti(dati, voce, s.id))} cr`
                }
                scelta={squadre.includes(s.id)}
                cambia={(si) =>
                  setSquadre(
                    !si
                      ? squadre.filter((x) => x !== s.id)
                      : voce === 'coppa_vittoria'
                        ? [s.id]
                        : [...squadre, s.id],
                  )
                }
              />
            ))}
          </fieldset>
          <Campo
            etichetta="Data"
            type="date"
            required
            max={oggi()}
            value={data}
            onChange={(e) => setData(e.target.value)}
          />
          <Campo
            etichetta="Motivo"
            nota="Lo leggono tutti."
            placeholder={eMulta(voce) ? 'Per esempio: giornata 3 della Champions' : undefined}
            required
            pattern=".*\S.*"
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
          />
          {voce === 'coppa_vittoria' && (
            <p className="nota-pagina">
              Lo slot U21 in più si assegna in Sessioni di mercato, nelle date della prossima asta.
            </p>
          )}
          {ripetute.length > 0 && (
            <Avviso titolo="C’è già in questa stagione">
              {ripetute
                .map(({ s, volte }) => `${nome(s)}, ${volte === 1 ? '1 volta' : `${volte} volte`}`)
                .join('. ')}
              . Se è un’altra occasione, vai avanti.
            </Avviso>
          )}
        </>
      )}
      <button className="pulsante largo" disabled={p.attesa || squadre.length === 0}>
        {ripetute.length > 0 ? 'Registra ancora' : 'Registra'}
      </button>
    </form>
  )
}

function Elenco({ dati, carica }: { dati: DatiBonus } & Carica) {
  const [aperto, setAperto] = useState<number>()
  if (dati.movimenti.length === 0) return <div className="scheda">Niente, per ora.</div>
  const corretti = new Set(dati.movimenti.map((m) => m.corregge))
  return (
    <ul className="righe">
      {dati.movimenti.map((m) => (
        <li key={m.id}>
          <div className="riga">
            <span className="riga-testo">
              <strong>{dati.squadre.find((s) => s.id === m.squadra)?.nome}</strong>
              <small>{m.descrizione}</small>
              <small>
                {[dataBreve(m.data), m.autore, corretti.has(m.id) && 'corretto']
                  .filter(Boolean)
                  .join(', ')}
              </small>
            </span>
            <span className="riga-numero">
              <strong>{conSegno(m.importo)}</strong>
              {m.corregge === null && !corretti.has(m.id) && m.operazione === null && (
                <button
                  className="collegamento"
                  aria-expanded={aperto === m.id}
                  onClick={() => setAperto(aperto === m.id ? undefined : m.id)}
                >
                  Correggi
                </button>
              )}
            </span>
          </div>
          {aperto === m.id && (
            <Correzione m={m} carica={carica} chiudi={() => setAperto(undefined)} />
          )}
        </li>
      ))}
    </ul>
  )
}

function Correzione({ m, carica, chiudi }: { m: Movimento; chiudi: () => void } & Carica) {
  const [motivo, setMotivo] = useState('')
  const { attesa, esito, esegui } = useAzione(carica)
  return (
    <form
      className="dettaglio"
      onSubmit={(e: FormEvent) => {
        e.preventDefault()
        void esegui(async () => {
          await correggi(m.id, motivo)
          return {}
        }).then((fatto) => fatto && chiudi())
      }}
    >
      <Campo
        etichetta="Perché è sbagliato?"
        nota={`Aggiunge un movimento contrario, ${conSegno(-m.importo)} cr. Poi inserisci quello giusto.`}
        required
        pattern=".*\S.*"
        value={motivo}
        onChange={(e) => setMotivo(e.target.value)}
      />
      <MostraEsito esito={esito} />
      <div className="azioni">
        <button className="pulsante" disabled={attesa}>
          Annulla il movimento
        </button>
        <button type="button" className="pulsante secondario" onClick={chiudi}>
          Lascia com’è
        </button>
      </div>
    </form>
  )
}
