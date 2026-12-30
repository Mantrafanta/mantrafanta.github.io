import { useCallback, useState } from 'react'
import { dellaVoce, type Importi } from '../budget'
import { useDati } from '../dati'
import { conSegno, dataBreve, numero } from '../formato'
import { oggi } from '../prestiti'
import { leggiMovimenti, type Movimento, type Squadra } from '../rose'
import { Avviso } from './Avviso'
import { StatoLettura } from './Esito'

const cifra = (n: number) => numero(n).replace('-', '−')

/** Il budget si apre nelle sue voci, e ogni voce nei movimenti che la compongono. */
export function Budget({ squadra: s, stagione }: { squadra: Squadra; stagione: number }) {
  const [aperto, setAperto] = useState(false)
  const { rosa, crediti, totale } = s.budget
  return (
    <>
      {crediti.attuale < 0 && (
        <Avviso tono="errore" titolo="Crediti sotto zero">
          Ha speso {numero(-crediti.attuale)} crediti in più di quelli registrati nell’app.
        </Avviso>
      )}
      <details className="righe budget" onToggle={(e) => setAperto(e.currentTarget.open)}>
        <summary className="riga">
          <span className="riga-testo">
            <strong>Budget</strong>
            <small>
              Rosa {cifra(rosa.attuale)}, crediti {cifra(crediti.attuale)}
            </small>
          </span>
          <Valori importi={totale} scrivi={cifra} />
        </summary>
        <div className="riga">
          <span className="riga-testo">
            Valore rosa
            <small>Prezzi dei giocatori di proprietà, anche se in prestito altrove</small>
          </span>
          <Valori importi={rosa} scrivi={cifra} />
        </div>
        {aperto && <Voci squadra={s} stagione={stagione} />}
        <div className="riga">
          <span className="riga-testo">
            <strong>Crediti da spendere</strong>
          </span>
          <Valori importi={crediti} scrivi={cifra} />
        </div>
      </details>
    </>
  )
}

/** Il valore di oggi e, solo se è diverso, quello previsto. */
function Valori({ importi: i, scrivi }: { importi: Importi; scrivi: (n: number) => string }) {
  return (
    <span className="riga-numero">
      <strong>{scrivi(i.attuale)}</strong>
      {i.previsto !== i.attuale && <small>previsto {scrivi(i.previsto)}</small>}
    </span>
  )
}

function Voci({ squadra, stagione }: { squadra: Squadra; stagione: number }) {
  const leggi = useCallback(() => leggiMovimenti(squadra.id, stagione), [squadra.id, stagione])
  const { dati, errore, carica } = useDati(leggi)
  if (!dati) return <StatoLettura errore={errore} carica={carica} />
  return squadra.budget.voci.map((v) => (
    <details key={v.nome}>
      <summary className="riga">
        <span className="riga-testo">{v.nome}</span>
        <Valori importi={v} scrivi={conSegno} />
      </summary>
      <Movimenti movimenti={dellaVoce(dati, v.causali)} />
    </details>
  ))
}

function Movimenti({ movimenti }: { movimenti: Movimento[] }) {
  return (
    <ul className="movimenti">
      {movimenti.map((m) => (
        <li key={m.id} className="riga">
          <span className="riga-testo">
            {m.descrizione}
            <small>
              {[dataBreve(m.data), m.operazione, m.data > oggi() && 'in arrivo']
                .filter(Boolean)
                .join(' · ')}
            </small>
          </span>
          <strong>{conSegno(m.importo)}</strong>
        </li>
      ))}
    </ul>
  )
}
