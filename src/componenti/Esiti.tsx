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
                  : 'Condizioni chiuse'}
              </small>
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** Per il Triumvirato: quanti crediti si spostano e se c'è ancora qualcosa da controllare. */
export function NuovoEsito(p: { dati: DatiDettaglio; carica: () => Promise<unknown> }) {
  const t = p.dati.trattativa
  const [aperto, setAperto] = useState(false)
  const [testo, setTesto] = useState('')
  const [paga, setPaga] = useState('')
  const [importo, setImporto] = useState('')
  const [dopo, setDopo] = useState('')
  const [ricontrolla, setRicontrolla] = useState('')
  const { attesa, esito, esegui } = useAzione(p.carica)
  if (!aperto) {
    return (
      <div className="azioni conferma">
        <button className="pulsante secondario" onClick={() => setAperto(true)}>
          Registra un controllo
        </button>
      </div>
    )
  }
  return (
    <form
      className="scheda conferma"
      onSubmit={(e: FormEvent) => {
        e.preventDefault()
        void esegui(async () => {
          await registraEsito(t.id, {
            testo,
            paga: paga ? Number(paga) : null,
            importo: paga ? Number(importo) : null,
            ricontrolla_il: dopo === 'data' ? ricontrolla : null,
          })
          return {}
        })
      }}
    >
      <Campo
        etichetta="Che cosa è successo"
        nota="Resta scritto nella trattativa e, se si spostano crediti, nei movimenti."
        placeholder="Per esempio: 30 presenze raggiunte"
        required
        pattern=".*\S.*"
        value={testo}
        onChange={(e) => setTesto(e.target.value)}
      />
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
      <Campo etichetta="C’è altro da controllare?">
        {(comuni) => (
          <select {...comuni} required value={dopo} onChange={(e) => setDopo(e.target.value)}>
            <option value="">Scegli</option>
            <option value="chiudi">No, le condizioni sono chiuse</option>
            <option value="data">Sì, un altro giorno</option>
          </select>
        )}
      </Campo>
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
        <button type="button" className="pulsante secondario" onClick={() => setAperto(false)}>
          Annulla
        </button>
      </div>
    </form>
  )
}
