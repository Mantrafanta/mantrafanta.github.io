import { numero } from '../formato'
import type { Controllo } from '../controlli'
import type { LatoControllato, Conti } from '../trattative'
import { Avviso } from './Avviso'

export function Controlli({ avvisi }: { avvisi: Controllo[] }) {
  if (avvisi.length === 0) return null
  return (
    <div className="conferma">
      {avvisi.map((a) => (
        <Avviso
          key={a.titolo}
          tono={a.grave ? 'errore' : 'avviso'}
          titolo={a.titolo}
          regola={a.regola}
        >
          {a.testo}
        </Avviso>
      ))}
    </div>
  )
}

const VOCI: [keyof Conti, string][] = [
  ['giocatori', 'Giocatori'],
  ['portieri', 'Portieri'],
  ['valore', 'Valore rosa'],
  ['crediti', 'Crediti da spendere'],
  ['budget', 'Budget'],
]
const cifra = (n: number) => numero(n).replace('-', '−')

/** Le due squadre prima e dopo lo scambio, con gli avvisi del regolamento. */
export function EffettoTrattativa(p: { lati: LatoControllato[]; comuni: Controllo[] }) {
  return (
    <>
      <div className="colonne">
        {p.lati.map(({ nome, effetto: e, avvisi }) => (
          <section key={nome}>
            <h2>{nome}</h2>
            <ul className="righe">
              <li className="riga">
                <span className="riga-testo">
                  <strong>Riceve {e.riceve}</strong>
                </span>
              </li>
              {VOCI.map(([chiave, voce]) => (
                <li key={chiave} className="riga">
                  <span className="riga-testo">{voce}</span>
                  <strong>
                    {cifra(e.prima[chiave])} → {cifra(e.dopo[chiave])}
                  </strong>
                </li>
              ))}
            </ul>
            <Controlli avvisi={avvisi} />
          </section>
        ))}
      </div>
      <Controlli avvisi={p.comuni} />
    </>
  )
}
