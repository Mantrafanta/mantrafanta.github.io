import { useCallback, useState, type FormEvent } from 'react'
import { useAzione, useDati } from '../dati'
import { interrompi, leggiInterruzione, type DatiInterruzione } from '../diritti'
import { numero } from '../formato'
import { oggi } from '../prestiti'
import type { InRosa } from '../rose'
import { Campo } from './Campo'
import { MostraEsito, StatoLettura } from './Esito'

type Dati = { g: InRosa; squadre: Record<number, string>; carica: () => Promise<unknown> }

/** Per il Triumvirato: il giocatore in prestito ha lasciato la Serie A. */
export function Interruzione(p: Dati) {
  const [aperta, setAperta] = useState(false)
  if (aperta) return <Lettura {...p} chiudi={() => setAperta(false)} />
  return (
    <div className="azioni conferma">
      <button className="pulsante secondario" onClick={() => setAperta(true)}>
        Interrompi il prestito
      </button>
    </div>
  )
}

function Lettura(p: Dati & { chiudi: () => void }) {
  const { g } = p
  const leggi = useCallback(() => leggiInterruzione(g), [g])
  const { dati, errore, carica } = useDati(leggi)
  if (!dati) return <StatoLettura errore={errore} carica={carica} />
  return <Modulo {...p} dati={dati} />
}

function Modulo(p: Dati & { dati: DatiInterruzione; chiudi: () => void }) {
  const { g, dati } = p
  const [esitoScelto, setEsitoScelto] = useState<'rimborso' | 'sostituto'>('rimborso')
  const [data, setData] = useState(oggi())
  const [costo, setCosto] = useState(dati.costo === null ? '' : String(dati.costo))
  const [sostituto, setSostituto] = useState('')
  const { attesa, esito, esegui } = useAzione(p.carica)
  const riceve = p.squadre[g.squadra]
  const presta = p.squadre[g.proprietaria]
  const rimborso = Math.ceil((Number(costo) * dati.percento) / 100)
  const conRimborso = esitoScelto === 'rimborso'
  if (esito.fatto) return <MostraEsito esito={esito} />
  return (
    <form
      className="scheda conferma"
      onSubmit={(e: FormEvent) => {
        e.preventDefault()
        void esegui(async () => {
          await interrompi(
            dati.prestito,
            data,
            conRimborso ? { costo: Number(costo) } : { sostituto: Number(sostituto) },
          )
          return { fatto: 'Prestito interrotto' }
        })
      }}
    >
      <p>
        Solo se {g.nome} lascia la Serie A prima della fine del prestito (regolamento, punto 13.5).
      </p>
      <Campo
        etichetta="Ultimo giorno di prestito"
        type="date"
        required
        max={oggi()}
        value={data}
        onChange={(e) => setData(e.target.value)}
      />
      <Campo etichetta={`Che cosa ha scelto ${riceve}`}>
        {(comuni) => (
          <select
            {...comuni}
            value={esitoScelto}
            onChange={(e) => setEsitoScelto(e.target.value as typeof esitoScelto)}
          >
            <option value="rimborso">Rimborso del {dati.percento}%</option>
            <option value="sostituto">Un sostituto proposto da {presta}</option>
          </select>
        )}
      </Campo>
      {conRimborso ? (
        <Campo
          etichetta="Costo del prestito"
          nota={
            costo === ''
              ? 'I crediti pagati per averlo in prestito.'
              : `${presta} restituisce ${numero(rimborso)} cr a ${riceve}.`
          }
          type="number"
          inputMode="numeric"
          min={0}
          step={1}
          required
          value={costo}
          onChange={(e) => setCosto(e.target.value)}
        />
      ) : (
        <Campo
          etichetta="Sostituto"
          nota={
            dati.sostituti.length > 0
              ? `Resta in prestito fino alla stessa data, senza rimborso. ${riceve} lo deve aver accettato.`
              : `${presta} non ha giocatori con un ruolo in comune.`
          }
        >
          {(comuni) => (
            <select
              {...comuni}
              required
              value={sostituto}
              onChange={(e) => setSostituto(e.target.value)}
            >
              <option value="">Scegli il giocatore</option>
              {dati.sostituti.map((s) => (
                <option key={s.giocatore} value={s.giocatore}>
                  {s.nome}
                </option>
              ))}
            </select>
          )}
        </Campo>
      )}
      <MostraEsito esito={esito} />
      <div className="azioni">
        <button className="pulsante" disabled={attesa}>
          Interrompi
        </button>
        <button type="button" className="pulsante secondario" onClick={p.chiudi}>
          Annulla
        </button>
      </div>
    </form>
  )
}
