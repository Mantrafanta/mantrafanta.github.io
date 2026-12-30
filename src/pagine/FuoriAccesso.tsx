import type { ReactNode } from 'react'

/** Cornice delle schermate che si vedono prima di entrare. */
export function FuoriAccesso({ titolo, children }: { titolo: string; children?: ReactNode }) {
  return (
    <main className="fuori">
      <title>{`${titolo} · Mantrafanta`}</title>
      <p className="marchio-fuori">Mantrafanta</p>
      <h1>{titolo}</h1>
      {children}
    </main>
  )
}
