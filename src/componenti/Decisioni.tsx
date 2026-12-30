import { useState, type FormEvent } from 'react'
import { useUtente } from '../accesso/sessione'
import { useAzione, useDati } from '../dati'
import type { Diritto } from '../diritti'
import {
  approva,
  controllaProposta,
  correggiCrediti,
  leggiContesto,
  respingi,
  type DatiDettaglio,
  type Trattativa,
  type Verifica,
} from '../trattative'
import { Avviso } from './Avviso'
import { Campo } from './Campo'
import { RispostaRecompra } from './Diritti'
import { EffettoTrattativa } from './EffettoTrattativa'
import { MostraEsito, StatoLettura } from './Esito'

/** L'effetto di una proposta con i dati di oggi e, per il Triumvirato, la decisione. */
export function Verifiche(p: {
  t: Trattativa
  decide: boolean
  coinvolta: boolean
  carica: () => Promise<unknown>
}) {
  const { dati, errore, carica } = useDati(leggiContesto)
  const mia = useUtente().squadra?.id
  if (!dati) return <StatoLettura errore={errore} carica={carica} />
  const v = controllaProposta(dati, p.t)
  const daRispondere = (d: Diritto) =>
    d.terzo === p.t.id && d.titolare === mia && d.stato === 'aperto'
  return (
    <>
      <EffettoTrattativa lati={v.lati} comuni={v.comuni} />
      {dati.recompra.filter(daRispondere).map((d) => (
        <RispostaRecompra key={d.id} d={d} carica={carica} />
      ))}
      {v.persi.length > 0 && (
        <div className="conferma">
          <Avviso tono="errore" titolo="Non si può più approvare">
            {v.persi.join(', ')}: ha cambiato squadra o è in prestito.
          </Avviso>
        </div>
      )}
      {p.decide &&
        (p.coinvolta ? (
          <div className="conferma">
            <Avviso tono="info" titolo="Non puoi deciderla tu">
              È della tua squadra: serve un altro membro del Triumvirato.
            </Avviso>
          </div>
        ) : (
          <Decisione t={p.t} vista={v} rileggi={carica} carica={p.carica} />
        ))}
    </>
  )
}

function Decisione(p: {
  t: Trattativa
  vista: Verifica
  rileggi: () => Promise<unknown>
  carica: () => Promise<unknown>
}) {
  const [ufficiale, setUfficiale] = useState(false)
  const [respinge, setRespinge] = useState(false)
  const [motivo, setMotivo] = useState('')
  const { attesa, esito, esegui } = useAzione(p.carica)

  // Tra la lettura e il tocco può essere cambiato qualcosa: si approva solo ciò che si è visto.
  const conferma = async () => {
    const adesso = controllaProposta(await leggiContesto(), p.t)
    if (JSON.stringify(adesso) !== JSON.stringify(p.vista)) {
      await p.rileggi()
      setUfficiale(false)
      throw new Error('Rose o crediti sono cambiati: rileggi l’effetto qui sopra, poi approva.')
    }
    await approva(p.t.id)
    return {}
  }

  if (respinge) {
    return (
      <form
        className="scheda conferma"
        onSubmit={(e: FormEvent) => {
          e.preventDefault()
          void esegui(async () => {
            await respingi(p.t.id, motivo)
            return {}
          })
        }}
      >
        <Campo
          etichetta="Perché la respingi?"
          nota="Lo leggono tutti nel percorso della trattativa."
          required
          value={motivo}
          onChange={(e) => setMotivo(e.target.value)}
        />
        <MostraEsito esito={esito} />
        <div className="azioni">
          <button className="pulsante" disabled={attesa || !motivo.trim()}>
            Sì, respingi
          </button>
          <button type="button" className="pulsante secondario" onClick={() => setRespinge(false)}>
            Annulla
          </button>
        </div>
      </form>
    )
  }
  return (
    <div className="scheda conferma">
      <label className="spunta">
        <input
          type="checkbox"
          checked={ufficiale}
          onChange={(e) => setUfficiale(e.target.checked)}
        />
        <span>
          <strong>Ufficializzata su WhatsApp</strong>
          <small>Il messaggio nel gruppo riporta questo stesso accordo.</small>
        </span>
      </label>
      <MostraEsito esito={esito} />
      <div className="azioni">
        <button
          className="pulsante"
          disabled={attesa || !ufficiale || p.vista.persi.length > 0}
          onClick={() => void esegui(conferma)}
        >
          Approva
        </button>
        <button className="pulsante secondario" onClick={() => setRespinge(true)}>
          Respingi
        </button>
      </div>
      <small className="nota">Dopo l’approvazione si possono correggere solo i crediti.</small>
    </div>
  )
}

/** Importi giusti al posto di quelli registrati: il database scrive la differenza per entrambe. */
export function Correzione(p: { dati: DatiDettaglio; carica: () => Promise<unknown> }) {
  const t = p.dati.trattativa
  const [aperta, setAperta] = useState(false)
  const netto = t.crediti_proponente - t.crediti_altra
  const [paga, setPaga] = useState(netto < 0 ? t.altra : t.proponente)
  const [crediti, setCrediti] = useState(String(Math.abs(netto)))
  const [motivo, setMotivo] = useState('')
  const { attesa, esito, esegui } = useAzione(p.carica)
  if (!aperta) {
    return (
      <div className="azioni conferma">
        <button className="pulsante secondario" onClick={() => setAperta(true)}>
          Correggi crediti
        </button>
      </div>
    )
  }
  const n = Number(crediti)
  return (
    <form
      className="scheda conferma"
      onSubmit={(e: FormEvent) => {
        e.preventDefault()
        void esegui(async () => {
          await correggiCrediti(
            t.id,
            paga === t.proponente ? n : 0,
            paga === t.altra ? n : 0,
            motivo,
          )
          return {}
        })
      }}
    >
      <Campo etichetta="Chi paga">
        {(comuni) => (
          <select {...comuni} value={paga} onChange={(e) => setPaga(Number(e.target.value))}>
            {[t.proponente, t.altra].map((id) => (
              <option key={id} value={id}>
                {p.dati.squadre.get(id)}
              </option>
            ))}
          </select>
        )}
      </Campo>
      <Campo
        etichetta="Crediti giusti"
        nota="L’importo totale dell’accordo, non la differenza. Zero se era alla pari."
        type="number"
        inputMode="numeric"
        min={0}
        step={1}
        required
        value={crediti}
        onChange={(e) => setCrediti(e.target.value)}
      />
      <Campo
        etichetta="Motivo"
        nota="Resta scritto nei movimenti delle due squadre."
        required
        value={motivo}
        onChange={(e) => setMotivo(e.target.value)}
      />
      <MostraEsito esito={esito} />
      <div className="azioni">
        <button className="pulsante" disabled={attesa || !motivo.trim() || crediti === ''}>
          Correggi
        </button>
        <button type="button" className="pulsante secondario" onClick={() => setAperta(false)}>
          Annulla
        </button>
      </div>
    </form>
  )
}
