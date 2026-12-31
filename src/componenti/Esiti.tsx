import { useState, type FormEvent } from 'react'
import { useAzione } from '../dati'
import { dataEstesa, dataOra, numero } from '../formato'
import { dopoGiorni, oggi } from '../prestiti'
import { registraEsito } from '../scadenze'
import type { DatiDettaglio } from '../trattative'
import { Campo } from './Campo'
import { MostraEsito } from './Esito'

/** Che cosa è successo alle condizioni, dal primo controllo all'ultimo. */
export function Esiti({ dati }: { dati: DatiDettaglio }) {
  if (dati.esiti.length === 0) return null
  return (
    <section>
      <h2>Controlli delle condizioni</h2>
      <ul className="righe">
        {dati.esiti.map((e) => (
          <li key={e.id} className="riga">
            <span className="riga-testo">
              <strong>{e.testo}</strong>
              {e.importo && (
                <small>
                  {dati.squadre.get(e.paga!)} paga {numero(e.importo)} cr
                </small>
              )}
              <small>
                {e.chi}, {dataOra(e.quando)}.{' '}
                {e.ricontrolla_il
                  ? `Si ricontrolla il ${dataEstesa(e.ricontrolla_il)}`
                  : 'Tutto risolto'}
              </small>
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}

const RISPOSTE = {
  verificata: { pulsante: 'Verificata', testo: 'Condizione verificata' },
  mancata: { pulsante: 'Non verificata', testo: 'Condizione non verificata' },
  rimandata: { pulsante: 'Rimanda', testo: 'Controllo rimandato' },
}
type Risposta = keyof typeof RISPOSTE

/** Sotto le condizioni di una trattativa effettiva: il Triumvirato dice com'è andata, gli altri sanno chi decide. */
export function RisolviCondizioni(p: {
  dati: DatiDettaglio
  triumvirato: boolean
  coinvolta: boolean
  carica: () => Promise<unknown>
}) {
  const chiuse = p.dati.trattativa.condizioni_chiuse
  const [risposta, setRisposta] = useState<Risposta>()
  const [corregge, setCorregge] = useState(false)
  if (!p.triumvirato || p.coinvolta) {
    if (chiuse) return null
    return (
      <p className="nota">
        {p.triumvirato
          ? 'Riguarda la tua squadra: la risolve un altro membro del Triumvirato.'
          : 'La risolve il Triumvirato, dopo il controllo.'}
      </p>
    )
  }
  if (risposta) {
    return (
      <Risoluzione
        dati={p.dati}
        risposta={risposta}
        carica={p.carica}
        annulla={() => setRisposta(undefined)}
      />
    )
  }
  if (chiuse && !corregge) {
    return (
      <div className="azioni">
        <button className="pulsante secondario" onClick={() => setCorregge(true)}>
          Correggi l’esito
        </button>
      </div>
    )
  }
  return (
    <>
      <p className="nota">
        {chiuse
          ? 'Il nuovo esito si aggiunge a quello di prima. Se i crediti erano sbagliati, registra la differenza.'
          : 'Com’è andata?'}
      </p>
      <div className="azioni">
        {(Object.keys(RISPOSTE) as Risposta[]).map((r) => (
          <button
            key={r}
            className={r === 'verificata' ? 'pulsante' : 'pulsante secondario'}
            onClick={() => setRisposta(r)}
          >
            {RISPOSTE[r].pulsante}
          </button>
        ))}
      </div>
    </>
  )
}

/** I crediti dovuti e se nella stessa trattativa c'è ancora qualcosa da controllare. */
function Risoluzione(p: {
  dati: DatiDettaglio
  risposta: Risposta
  carica: () => Promise<unknown>
  annulla: () => void
}) {
  const t = p.dati.trattativa
  const rimanda = p.risposta === 'rimandata'
  const [dettagli, setDettagli] = useState('')
  const [paga, setPaga] = useState('')
  const [importo, setImporto] = useState('')
  const [dopo, setDopo] = useState(rimanda ? 'data' : '')
  const [ricontrolla, setRicontrolla] = useState('')
  const { attesa, esito, esegui } = useAzione(p.carica)
  const { testo } = RISPOSTE[p.risposta]
  return (
    <form
      className="scheda"
      onSubmit={(e: FormEvent) => {
        e.preventDefault()
        void esegui(async () => {
          await registraEsito(t.id, {
            testo: dettagli.trim() ? `${testo}: ${dettagli.trim()}` : testo,
            paga: paga ? Number(paga) : null,
            importo: paga ? Number(importo) : null,
            ricontrolla_il: dopo === 'data' ? ricontrolla : null,
          })
          return {}
        })
      }}
    >
      <h3>{testo}</h3>
      <Campo
        etichetta="Dettagli (facoltativi)"
        nota="Restano scritti nella trattativa e, se si spostano crediti, nei movimenti."
        placeholder="Per esempio: 30 presenze raggiunte"
        value={dettagli}
        onChange={(e) => setDettagli(e.target.value)}
      />
      {!rimanda && (
        <Campo etichetta="Chi paga">
          {(comuni) => (
            <select {...comuni} value={paga} onChange={(e) => setPaga(e.target.value)}>
              <option value="">Nessuno: niente crediti</option>
              {[t.proponente, t.altra].map((id) => (
                <option key={id} value={id}>
                  {p.dati.squadre.get(id)}
                </option>
              ))}
            </select>
          )}
        </Campo>
      )}
      {paga && (
        <Campo
          etichetta="Crediti"
          nota="Si spostano oggi."
          type="number"
          inputMode="numeric"
          min={1}
          step={1}
          required
          value={importo}
          onChange={(e) => setImporto(e.target.value)}
        />
      )}
      {!rimanda && (
        <Campo etichetta="C’è altro da controllare in questa trattativa?">
          {(comuni) => (
            <select {...comuni} required value={dopo} onChange={(e) => setDopo(e.target.value)}>
              <option value="">Scegli</option>
              <option value="chiudi">No, è tutto risolto</option>
              <option value="data">Sì, un altro giorno</option>
            </select>
          )}
        </Campo>
      )}
      {dopo === 'data' && (
        <Campo
          etichetta="Prossimo controllo"
          type="date"
          required
          min={dopoGiorni(oggi(), 1)}
          value={ricontrolla}
          onChange={(e) => setRicontrolla(e.target.value)}
        />
      )}
      <MostraEsito esito={esito} />
      <div className="azioni">
        <button className="pulsante" disabled={attesa}>
          Registra
        </button>
        <button type="button" className="pulsante secondario" onClick={p.annulla}>
          Annulla
        </button>
      </div>
    </form>
  )
}
