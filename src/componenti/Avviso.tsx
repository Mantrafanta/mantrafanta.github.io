import type { ReactNode } from 'react'
import { Icona } from './Icona'

type Tono = 'ok' | 'avviso' | 'errore' | 'info'

export function Avviso(p: { titolo: string; tono?: Tono; children?: ReactNode }) {
  return (
    <div className={`avviso tono-${p.tono ?? 'avviso'}`}>
      <Icona nome={p.tono === 'ok' ? 'fatto' : 'avviso'} lato={22} />
      <div>
        <strong>{p.titolo}</strong>
        {p.children && <div className="avviso-testo">{p.children}</div>}
      </div>
    </div>
  )
}
