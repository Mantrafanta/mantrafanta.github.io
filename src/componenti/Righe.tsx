import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { Icona, type NomeIcona } from './Icona'

export function Sezione({ titolo, children }: { titolo: string; children: ReactNode }) {
  return (
    <section>
      <h2>{titolo}</h2>
      <ul className="righe">{children}</ul>
    </section>
  )
}

type Riga = {
  icona: NomeIcona
  titolo: string
  nota?: string
  a: string
  /** Quante cose aspettano lì. */
  quante?: number
}

export function Riga({ icona, titolo, nota, a, quante }: Riga) {
  const interna = a.startsWith('/')
  const contenuto = (
    <>
      <Icona nome={icona} lato={22} />
      <span className="riga-testo">
        <strong>{titolo}</strong>
        {nota && <small>{nota}</small>}
      </span>
      {!!quante && <span className="etichetta tono-avviso">{quante} da fare</span>}
      <Icona nome={interna ? 'avanti' : 'esterno'} lato={18} />
    </>
  )
  return (
    <li>
      {interna ? (
        <Link className="riga" to={a}>
          {contenuto}
        </Link>
      ) : (
        <a className="riga" href={a} target="_blank" rel="noreferrer">
          {contenuto}
        </a>
      )}
    </li>
  )
}
