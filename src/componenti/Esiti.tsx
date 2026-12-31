import { useState, type FormEvent } from 'react'
import { useAzione } from '../dati'
import { dataEstesa, dataOra, numero } from '../formato'
import { dopoGiorni, oggi } from '../prestiti'
import { registraEsito, segnaPagata } from '../scadenze'
import { daPagare, type DatiDettaglio, type Esito } from '../trattative'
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
                  {dati.squadre.get(e.paga!)} paga {numero(e.importo)} cr,{' '}
                  {e.sostituito
                    ? 'corretto dopo'
                    : e.pagato_il
                      ? `pagati il ${dataEstesa(e.pagato_il)}`
                      : 'da pagare'}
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

type Risposta = 'risolvi' | 'rimanda' | 'correggi'
const TITOLI = {
  risolvi: 'Condizione risolta',
  rimanda: 'Controllo rimandato',
  correggi: 'Esito corretto',
}

/** Sotto le condizioni di una trattativa effettiva: i crediti da pagare e, per il Triumvirato, come si risolvono. */
export function RisolviCondizioni(p: {
  dati: DatiDettaglio
  triumvirato: boolean
  coinvolta: boolean
  carica: () => Promise<unknown>
}) {
  const { trattativa: t, esiti } = p.dati
  const [risposta, setRisposta] = useState<Risposta>()
  const decide = p.triumvirato && !p.coinvolta
  const sospesi = esiti.filter(daPagare)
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
  return (
    <>
      {sospesi.map((e) => (
        <DaPagare key={e.id} e={e} dati={p.dati} decide={decide} carica={p.carica} />
      ))}
      {!decide && (!t.condizioni_chiuse || sospesi.length > 0) && (
        <p className="nota">
          {p.triumvirato
            ? 'Riguarda la tua squadra: se ne occupa un altro membro del Triumvirato.'
            : 'Se ne occupa il Triumvirato.'}
        </p>
      )}
      {decide && (
        <div className="azioni">
          {!t.condizioni_chiuse && (
            <>
              <button className="pulsante" onClick={() => setRisposta('risolvi')}>
                Risolvi
              </button>
              <button className="pulsante secondario" onClick={() => setRisposta('rimanda')}>
                Rimanda
              </button>
            </>
          )}
          {(t.condizioni_chiuse || sospesi.includes(esiti.at(-1)!)) && (
            <button className="pulsante secondario" onClick={() => setRisposta('correggi')}>
              Correggi l’esito
            </button>
          )}
        </div>
      )}
    </>
  )
}

/** I movimenti nascono con la conferma e non si cancellano: per questo si chiede due volte. */
function DaPagare(p: {
  e: Esito
  dati: DatiDettaglio
  decide: boolean
  carica: () => Promise<unknown>
}) {
  const [chiede, setChiede] = useState(false)
  const { attesa, esito, esegui } = useAzione(p.carica)
  const { proponente, altra } = p.dati.trattativa
  const riceve = p.e.paga === altra ? proponente : altra
  return (
    <div className="scheda">
      <p>
        <strong>Da pagare:</strong> {p.dati.squadre.get(p.e.paga!)} paga {numero(p.e.importo!)} cr a{' '}
        {p.dati.squadre.get(riceve)}
      </p>
      <MostraEsito esito={esito} />
      {p.decide && (
        <div className="azioni">
          {chiede ? (
            <>
              <button
                className="pulsante"
                disabled={attesa}
                onClick={() =>
                  void esegui(async () => {
                    await segnaPagata(p.e.id)
                    return {}
                  })
                }
              >
                Sì, pagata su Leghe
              </button>
              <button className="pulsante secondario" onClick={() => setChiede(false)}>
                Non ancora
              </button>
            </>
          ) : (
            <button className="pulsante" onClick={() => setChiede(true)}>
              Pagata
            </button>
          )}
        </div>
      )}
    </div>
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
  const rimanda = p.risposta === 'rimanda'
  const corregge = p.risposta === 'correggi'
  const [dettagli, setDettagli] = useState('')
  const [paga, setPaga] = useState('')
  const [importo, setImporto] = useState('')
  const [dopo, setDopo] = useState(rimanda ? 'data' : '')
  const [ricontrolla, setRicontrolla] = useState('')
  const { attesa, esito, esegui } = useAzione(p.carica)
  const testo = TITOLI[p.risposta]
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
            corregge,
          })
          return {}
        })
      }}
    >
      <h3>{testo}</h3>
      {corregge && (
        <p>
          {p.dati.esiti.at(-1)?.pagato_il
            ? 'I crediti di prima sono già pagati: indica solo la differenza.'
            : 'Prende il posto dell’ultimo esito.'}
        </p>
      )}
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
          nota="Restano da pagare finché non passano su Leghe."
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
