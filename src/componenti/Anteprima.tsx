import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { dataEstesa } from '../formato'
import { Avviso } from './Avviso'

/** Le parti comuni alle anteprime di importazione. */
export function GiaCaricato({
  caricato,
}: {
  caricato: { file: string; creato_il: string } | null
}) {
  if (!caricato) return null
  return (
    <Avviso titolo="Hai già caricato questo file">
      Il {dataEstesa(caricato.creato_il)}, con il nome {caricato.file}.
    </Avviso>
  )
}

/** Errori che impediscono di confermare, con il modo di risolverli. */
export function Errori({ errori }: { errori: string[] }) {
  if (errori.length === 0) return null
  return (
    <Avviso tono="errore" titolo="Prima di continuare">
      <ul className="istruzioni">
        {errori.map((e) => (
          <li key={e}>{e}</li>
        ))}
      </ul>
    </Avviso>
  )
}

export function Numero({ titolo, valore }: { titolo: string; valore: number }) {
  return (
    <div>
      <dt>{titolo}</dt>
      <dd>{valore}</dd>
    </div>
  )
}

export function Gruppo(p: { titolo: string; quanti: number; children: ReactNode }) {
  if (p.quanti === 0) return null
  return (
    <li>
      <details>
        <summary className="riga">
          <span className="riga-testo">
            <strong>
              {p.titolo}: {p.quanti}
            </strong>
          </span>
        </summary>
        <ul className="righe elenco">{p.children}</ul>
      </details>
    </li>
  )
}

/** Il collegamento si apre a parte, per non perdere il file che si sta controllando. */
export function Giocatore(p: {
  nome: string
  nota: string
  trattativa?: number
  /** Una richiesta di svincolo già registrata. */
  svincolo?: number
  /** L'id del giocatore, se lo svincolo è da registrare. */
  svincola?: number
}) {
  return (
    <li className="riga">
      <span className="riga-testo">
        <strong>{p.nome}</strong>
        <small>{p.nota}</small>
        {p.trattativa && (
          <Link to={`/mercato/${p.trattativa}`} target="_blank">
            Apri la trattativa
          </Link>
        )}
        {p.svincolo && (
          <Link to={`/altro/richieste/${p.svincolo}`} target="_blank">
            Apri lo svincolo
          </Link>
        )}
        {p.svincola && (
          <Link to={`/altro/svincoli?giocatore=${p.svincola}`} target="_blank">
            Registra lo svincolo
          </Link>
        )}
      </span>
    </li>
  )
}

/** Un caso dubbio con le sue risposte: quella scelta resta evidenziata. */
export function Domanda<T>(p: {
  titolo: string
  nota: string
  di: string
  scelte: { testo: string; valore: T }[]
  risposta: T | undefined
  rispondi: (valore: T) => void
  children?: ReactNode
}) {
  return (
    <li className="dubbio">
      <strong>{p.titolo}</strong>
      <small>{p.nota}</small>
      {p.children}
      <div className="azioni" role="group" aria-label={`${p.titolo} ${p.di}`}>
        {p.scelte.map((s) => (
          <button
            key={s.testo}
            className="pulsante secondario"
            aria-pressed={p.risposta === s.valore}
            onClick={() => p.rispondi(s.valore)}
          >
            {s.testo}
          </button>
        ))}
      </div>
    </li>
  )
}
