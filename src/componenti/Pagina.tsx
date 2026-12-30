import type { ReactNode } from 'react'

export function Pagina({ titolo, children }: { titolo: string; children: ReactNode }) {
  return (
    <>
      <title>{`${titolo} · Mantrafanta`}</title>
      <h1>{titolo}</h1>
      {children}
    </>
  )
}

export function InArrivo({ children }: { children: ReactNode }) {
  return (
    <div className="scheda">
      <span className="etichetta">In arrivo</span>
      <p>{children}</p>
    </div>
  )
}
