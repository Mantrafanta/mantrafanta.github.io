import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { Icona } from './Icona'

type Tono = 'ok' | 'avviso' | 'errore' | 'info'

export function Avviso(p: { titolo: string; tono?: Tono; regola?: string; children?: ReactNode }) {
  return (
    <div className={`avviso tono-${p.tono ?? 'avviso'}`}>
      <Icona nome={p.tono === 'ok' ? 'fatto' : p.tono === 'info' ? 'info' : 'avviso'} lato={22} />
      <div>
        <strong>{p.titolo}</strong>
        {p.children && <div className="avviso-testo">{p.children}</div>}
        {p.regola && (
          <small>
            Regolamento, {p.regola.includes(' ') ? 'punti' : 'punto'} <Punti regola={p.regola} />
          </small>
        )}
      </div>
    </div>
  )
}

/** Ogni punto citato, per esempio "7 e 17", apre il regolamento a quel punto. */
export function Punti({ regola }: { regola: string }) {
  return regola.split(/(\d+(?:\.\d+)*)/).map((parte, i) =>
    i % 2 ? (
      <Link key={i} to={`/altro/regolamento?punto=${parte}`}>
        {parte}
      </Link>
    ) : (
      parte
    ),
  )
}
