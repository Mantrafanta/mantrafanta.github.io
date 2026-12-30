import type { ReactNode } from 'react'
import { Icona, type NomeIcona } from './Icona'

export function Sezione({ titolo, children }: { titolo: string; children: ReactNode }) {
  return (
    <section>
      <h2>{titolo}</h2>
      <ul className="righe">{children}</ul>
    </section>
  )
}

type Riga = { icona: NomeIcona; titolo: string; nota?: string; a?: string }

/** Senza indirizzo la voce è visibile ma non ancora utilizzabile. */
export function Riga({ icona, titolo, nota, a }: Riga) {
  const contenuto = (
    <>
      <Icona nome={icona} lato={22} />
      <span className="riga-testo">
        <strong>{titolo}</strong>
        {nota && <small>{nota}</small>}
      </span>
      {a ? <Icona nome="esterno" lato={18} /> : <span className="etichetta">In arrivo</span>}
    </>
  )
  return (
    <li>
      {a ? (
        <a className="riga" href={a} target="_blank" rel="noreferrer">
          {contenuto}
        </a>
      ) : (
        <div className="riga spenta">{contenuto}</div>
      )}
    </li>
  )
}
