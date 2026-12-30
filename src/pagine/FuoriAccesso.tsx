import type { ReactNode } from 'react'
import { Marchio } from '../componenti/Marchio'
import { Campo } from '../componenti/Pagina'

/** Cornice delle schermate che si vedono prima di entrare. */
export function FuoriAccesso({ titolo, children }: { titolo: string; children?: ReactNode }) {
  return (
    <main className="fuori">
      <title>{`${titolo} · Mantrafanta`}</title>
      <Campo />
      <Marchio />
      <h1>{titolo}</h1>
      {children}
    </main>
  )
}
